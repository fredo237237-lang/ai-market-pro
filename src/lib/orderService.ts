import { eq, and, sql } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  downloads,
  orderItems,
  orders,
  payments,
  products,
  promoCodes,
  referrals,
  siteSettings,
  subscriptions,
  users,
} from '../db/schema.ts';
import { estimateCommissionXaf } from './payments.ts';

export interface ConfirmOrderOptions {
  orderId: number;
  provider: string;
  providerTxId: string;
  amountXaf: number;
  currency: string;
  rawPayload: unknown;
}

export async function confirmOrderAtomically(opts: ConfirmOrderOptions): Promise<{
  alreadyPaid: boolean;
  orderNumber: string;
}> {
  const orderRows = await db.select().from(orders).where(eq(orders.id, opts.orderId)).limit(1);
  if (orderRows.length === 0) {
    throw new Error('Commande introuvable.');
  }
  const order = orderRows[0];

  // Idempotency: guard against duplicate confirmations / double webhooks
  if (order.status === 'paid') {
    return { alreadyPaid: true, orderNumber: order.orderNumber };
  }

  // Server-side amount integrity check
  if (Math.round(opts.amountXaf) < order.totalXaf) {
    throw new Error('Montant vérifié inférieur au total de la commande.');
  }

  const commissionXaf = estimateCommissionXaf(order.totalXaf, order.paymentMethod);
  const netAmountXaf = Math.max(0, order.totalXaf - commissionXaf);
  const now = new Date();

  await db
    .update(orders)
    .set({
      status: 'paid',
      paidAt: now,
      updatedAt: now,
    })
    .where(and(eq(orders.id, order.id), sql`${orders.status} <> 'paid'`));

  await db
    .insert(payments)
    .values({
      orderId: order.id,
      transactionRef: order.paymentReference,
      provider: opts.provider,
      providerTxId: opts.providerTxId,
      method: order.paymentMethod,
      amountXaf: order.totalXaf,
      currency: opts.currency || order.currency,
      status: 'confirmed',
      commissionXaf,
      netAmountXaf,
      rawPayloadJson: JSON.stringify(opts.rawPayload ?? {}),
      verifiedAt: now,
    })
    .onConflictDoUpdate({
      target: payments.transactionRef,
      set: {
        providerTxId: opts.providerTxId,
        status: 'confirmed',
        commissionXaf,
        netAmountXaf,
        rawPayloadJson: JSON.stringify(opts.rawPayload ?? {}),
        verifiedAt: now,
      },
    });

  // Increment promo usage if applicable
  if (order.promoCodeUsed) {
    await db
      .update(promoCodes)
      .set({ usedCount: sql`${promoCodes.usedCount} + 1` })
      .where(eq(promoCodes.code, order.promoCodeUsed));
  }

  // Handle subscription activation if this order is for a subscription plan
  if (order.subscriptionPlanCode) {
    const isAnnual = order.subscriptionBillingCycle === 'annual';
    const endDate = new Date(now);
    endDate.setDate(endDate.getDate() + (isAnnual ? 365 : 30));

    // Expire previous active subscriptions for this user
    await db
      .update(subscriptions)
      .set({ status: 'expired', autoRenew: false, updatedAt: now })
      .where(and(eq(subscriptions.userId, order.userId), eq(subscriptions.status, 'active')));

    await db.insert(subscriptions).values({
      userId: order.userId,
      planCode: order.subscriptionPlanCode,
      billingCycle: isAnnual ? 'annual' : 'monthly',
      status: 'active',
      currentPeriodStart: now,
      currentPeriodEnd: endDate,
      autoRenew: true,
      lastTransactionRef: order.paymentReference,
    });
  } else {
    // Unlock purchased digital products for download
    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    for (const item of items) {
      if (!item.productId) continue;
      await db
        .insert(downloads)
        .values({
          userId: order.userId,
          productId: item.productId,
          orderId: order.id,
          downloadCount: 0,
        })
        .onConflictDoNothing();

      await db
        .update(products)
        .set({
          salesCount: sql`${products.salesCount} + ${item.quantity}`,
          updatedAt: now,
        })
        .where(eq(products.id, item.productId));
    }
  }

  // Anti-pyramid referral reward: only trigger once on a real paid order >= minimum threshold
  if (order.totalXaf > 0) {
    const buyerRows = await db.select().from(users).where(eq(users.id, order.userId)).limit(1);
    const buyer = buyerRows[0];
    if (buyer?.referredByUserId) {
      const refRows = await db
        .select()
        .from(referrals)
        .where(and(eq(referrals.referredUserId, buyer.id), eq(referrals.status, 'signed_up')))
        .limit(1);

      if (refRows.length > 0) {
        const settingRows = await db
          .select()
          .from(siteSettings)
          .where(eq(siteSettings.key, 'referral_rules'))
          .limit(1);
        let commissionPercent = 10;
        let minOrderXaf = 5000;
        if (settingRows.length > 0) {
          try {
            const parsed = JSON.parse(settingRows[0].valueJson) as {
              commissionPercent?: number;
              minOrderXaf?: number;
            };
            commissionPercent = Number(parsed.commissionPercent ?? 10);
            minOrderXaf = Number(parsed.minOrderXaf ?? 5000);
          } catch {
            // keep defaults
          }
        }

        if (order.totalXaf >= minOrderXaf && commissionPercent > 0 && commissionPercent <= 30) {
          const rewardAmountXaf = Math.round((order.totalXaf * commissionPercent) / 100);
          await db
            .update(referrals)
            .set({
              status: 'rewarded',
              rewardAmountXaf,
              qualifyingOrderId: order.id,
              rewardedAt: now,
            })
            .where(eq(referrals.id, refRows[0].id));
        }
      }
    }
  }

  return { alreadyPaid: false, orderNumber: order.orderNumber };
}

export async function markOrderFailed(
  orderId: number,
  provider: string,
  reason: string,
  rawPayload: unknown,
): Promise<void> {
  const orderRows = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  if (orderRows.length === 0) return;
  const order = orderRows[0];
  if (order.status === 'paid') return; // Never downgrade a paid order

  const now = new Date();
  await db
    .update(orders)
    .set({ status: 'failed', updatedAt: now })
    .where(eq(orders.id, order.id));

  await db
    .insert(payments)
    .values({
      orderId: order.id,
      transactionRef: order.paymentReference,
      provider,
      providerTxId: '',
      method: order.paymentMethod,
      amountXaf: order.totalXaf,
      currency: order.currency,
      status: 'failed',
      commissionXaf: 0,
      netAmountXaf: 0,
      rawPayloadJson: JSON.stringify({ reason, payload: rawPayload }),
      verifiedAt: now,
    })
    .onConflictDoUpdate({
      target: payments.transactionRef,
      set: {
        status: 'failed',
        rawPayloadJson: JSON.stringify({ reason, payload: rawPayload }),
        verifiedAt: now,
      },
    });
}
