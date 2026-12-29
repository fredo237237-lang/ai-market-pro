import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import helmet from 'helmet';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { and, desc, eq, gte, ilike, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';

import { db } from './src/db/index.ts';
import {
  categories,
  downloads,
  newsletterSubscribers,
  orderItems,
  orders,
  payments,
  payoutTransfers,
  products,
  promoCodes,
  referrals,
  refunds,
  reviews,
  siteSettings,
  siteVisits,
  subscriptionPlans,
  subscriptions,
  users,
  webhookLogs,
} from './src/db/schema.ts';
import { runSeed } from './src/db/seed.ts';
import { optionalAuth, requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  createDownloadToken,
  createRateLimiter,
  generateOrderNumber,
  generatePaymentReference,
  hashVisitorIdentifier,
  sanitizeUrl,
  verifyDownloadToken,
} from './src/lib/security.ts';
import {
  getGatewayStatus,
  getPaymentMode,
  getPaymentProvider,
  initializePaymentSession,
  isCinetPayConfigured,
  isFlutterwaveConfigured,
  verifyCinetPayTransaction,
  verifyCinetPayWebhookSignature,
  verifyFlutterwaveTransaction,
  verifyFlutterwaveWebhookSignature,
  type PaymentMethod,
} from './src/lib/payments.ts';
import { confirmOrderAtomically, markOrderFailed } from './src/lib/orderService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PRIVATE_STORAGE_DIR = path.resolve(process.env['PRIVATE_STORAGE_DIR'] || './storage/private');

if (!fs.existsSync(PRIVATE_STORAGE_DIR)) {
  fs.mkdirSync(PRIVATE_STORAGE_DIR, { recursive: true });
}

const app = express();
app.set('trust proxy', true);

// Security headers (configured so Vite/Firebase Auth popup work seamlessly)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false,
  }),
);

// Preserve raw body for webhook signature verification
app.use(
  express.json({
    limit: '8mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: string }).rawBody = buf.toString('utf8');
    },
  }),
);
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Rate limiters
const generalApiLimiter = createRateLimiter({ windowMs: 60_000, max: 180, bucket: 'api' });
const checkoutLimiter = createRateLimiter({ windowMs: 60_000, max: 20, bucket: 'checkout' });
const newsletterLimiter = createRateLimiter({ windowMs: 60_000, max: 10, bucket: 'newsletter' });
const webhookLimiter = createRateLimiter({ windowMs: 60_000, max: 60, bucket: 'webhook' });

app.use('/api', generalApiLimiter);

const TIER_RANK: Record<string, number> = {
  none: 0,
  BASIC: 1,
  PREMIUM: 2,
  BUSINESS: 3,
};

async function getUserActiveTier(userId: number): Promise<string> {
  const now = new Date();
  const rows = await db
    .select()
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, userId), eq(subscriptions.status, 'active')))
    .orderBy(desc(subscriptions.currentPeriodEnd))
    .limit(1);

  if (rows.length === 0) return 'BASIC';
  const sub = rows[0];
  if (sub.currentPeriodEnd < now) {
    await db
      .update(subscriptions)
      .set({ status: 'expired', autoRenew: false, updatedAt: now })
      .where(eq(subscriptions.id, sub.id));
    return 'BASIC';
  }
  return sub.planCode;
}

function getAppBaseUrl(req: Request): string {
  const configured = process.env['APP_URL']?.trim();
  if (configured && configured.startsWith('http')) {
    return configured.replace(/\/$/, '');
  }
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
  const host = req.headers['x-forwarded-host'] || req.headers.host || 'localhost:3000';
  return `${proto}://${host}`;
}

async function computePromoDiscount(codeInput: string, subtotalXaf: number): Promise<{
  valid: boolean;
  code: string;
  discountXaf: number;
  message: string;
}> {
  const code = codeInput.trim().toUpperCase();
  if (!code) {
    return { valid: false, code: '', discountXaf: 0, message: 'Code promotionnel vide.' };
  }
  const rows = await db.select().from(promoCodes).where(eq(promoCodes.code, code)).limit(1);
  if (rows.length === 0) {
    return { valid: false, code, discountXaf: 0, message: 'Code promotionnel introuvable.' };
  }
  const promo = rows[0];
  if (!promo.isActive) {
    return { valid: false, code, discountXaf: 0, message: 'Ce code promotionnel est désactivé.' };
  }
  if (promo.expiresAt && promo.expiresAt < new Date()) {
    return { valid: false, code, discountXaf: 0, message: 'Ce code promotionnel a expiré.' };
  }
  if (promo.usedCount >= promo.maxUses) {
    return { valid: false, code, discountXaf: 0, message: 'Ce code promotionnel a atteint sa limite.' };
  }
  if (subtotalXaf < promo.minOrderXaf) {
    return {
      valid: false,
      code,
      discountXaf: 0,
      message: `Montant minimum requis : ${promo.minOrderXaf.toLocaleString('fr-FR')} FCFA.`,
    };
  }
  const discountXaf =
    promo.discountType === 'percent'
      ? Math.round((subtotalXaf * promo.discountValue) / 100)
      : promo.discountValue;
  return {
    valid: true,
    code,
    discountXaf: Math.min(subtotalXaf, Math.max(0, discountXaf)),
    message:
      promo.discountType === 'percent'
        ? `Réduction de ${promo.discountValue}% appliquée.`
        : `Réduction de ${promo.discountValue.toLocaleString('fr-FR')} FCFA appliquée.`,
  };
}

// ==============================================================================
// PUBLIC CATALOG & MARKETING ROUTES
// ==============================================================================

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/config/payments', (_req, res) => {
  res.json(getGatewayStatus());
});

app.get('/api/catalog', async (req, res) => {
  try {
    const categorySlug = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const q = typeof req.query['q'] === 'string' ? req.query['q'].trim() : '';

    const allCats = await db.select().from(categories).orderBy(categories.sortOrder, categories.name);
    const allPlans = await db
      .select()
      .from(subscriptionPlans)
      .where(eq(subscriptionPlans.isActive, true))
      .orderBy(subscriptionPlans.monthlyPriceXaf);

    const conditions = [eq(products.isActive, true)];
    if (categorySlug && categorySlug !== 'all') {
      const targetCat = allCats.find((c) => c.slug === categorySlug);
      if (targetCat) {
        conditions.push(eq(products.categoryId, targetCat.id));
      }
    }
    if (q) {
      const pattern = `%${q}%`;
      conditions.push(or(ilike(products.title, pattern), ilike(products.shortDescription, pattern))!);
    }

    const productRows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        slug: products.slug,
        title: products.title,
        shortDescription: products.shortDescription,
        description: products.description,
        productType: products.productType,
        priceXaf: products.priceXaf,
        compareAtPriceXaf: products.compareAtPriceXaf,
        priceEurCents: products.priceEurCents,
        imageUrl: products.imageUrl,
        fileName: products.fileName,
        fileSizeLabel: products.fileSizeLabel,
        minSubscriptionTier: products.minSubscriptionTier,
        isFeatured: products.isFeatured,
        salesCount: products.salesCount,
        categoryName: categories.name,
        categorySlug: categories.slug,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(and(...conditions))
      .orderBy(desc(products.isFeatured), desc(products.salesCount), products.id);

    const settingsRows = await db.select().from(siteSettings);
    const bannerRow = settingsRows.find((s) => s.key === 'site_banner');
    const referralRow = settingsRows.find((s) => s.key === 'referral_rules');

    res.json({
      categories: allCats,
      products: productRows,
      plans: allPlans.map((p) => ({
        ...p,
        features: (() => {
          try {
            return JSON.parse(p.featuresJson) as string[];
          } catch {
            return [];
          }
        })(),
      })),
      banner: bannerRow ? JSON.parse(bannerRow.valueJson) : { enabled: false, text: '' },
      referralRules: referralRow
        ? JSON.parse(referralRow.valueJson)
        : { commissionPercent: 10, minOrderXaf: 5000 },
    });
  } catch (error) {
    console.error('Catalog error:', error);
    res.status(500).json({ error: 'Impossible de charger le catalogue.' });
  }
});

app.get('/api/products/:slug', async (req, res) => {
  try {
    const slug = String(req.params['slug']);
    const rows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        slug: products.slug,
        title: products.title,
        shortDescription: products.shortDescription,
        description: products.description,
        productType: products.productType,
        priceXaf: products.priceXaf,
        compareAtPriceXaf: products.compareAtPriceXaf,
        priceEurCents: products.priceEurCents,
        imageUrl: products.imageUrl,
        fileName: products.fileName,
        fileSizeLabel: products.fileSizeLabel,
        minSubscriptionTier: products.minSubscriptionTier,
        isFeatured: products.isFeatured,
        salesCount: products.salesCount,
        categoryName: categories.name,
        categorySlug: categories.slug,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(and(eq(products.slug, slug), eq(products.isActive, true)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }

    const product = rows[0];
    const verifiedReviews = await db
      .select({
        id: reviews.id,
        rating: reviews.rating,
        comment: reviews.comment,
        isVerifiedPurchase: reviews.isVerifiedPurchase,
        createdAt: reviews.createdAt,
        authorName: users.fullName,
      })
      .from(reviews)
      .innerJoin(users, eq(reviews.userId, users.id))
      .where(and(eq(reviews.productId, product.id), eq(reviews.isVisible, true)))
      .orderBy(desc(reviews.createdAt));

    const avgRating =
      verifiedReviews.length > 0
        ? Number(
            (
              verifiedReviews.reduce((acc, r) => acc + r.rating, 0) / verifiedReviews.length
            ).toFixed(1),
          )
        : null;

    res.json({ product, reviews: verifiedReviews, averageRating: avgRating });
  } catch (error) {
    console.error('Product detail error:', error);
    res.status(500).json({ error: 'Erreur lors du chargement du produit.' });
  }
});

app.post('/api/visits', async (req, res) => {
  try {
    const schema = z.object({ path: z.string().max(200).default('/') });
    const parsed = schema.safeParse(req.body ?? {});
    const visitPath = parsed.success ? parsed.data.path : '/';
    const visitorHash = hashVisitorIdentifier(
      req.ip || 'unknown',
      String(req.headers['user-agent'] || ''),
    );
    const referrer = String(req.headers['referer'] || '').slice(0, 200);

    await db.insert(siteVisits).values({ visitorHash, path: visitPath, referrer });
    res.json({ ok: true });
  } catch {
    res.json({ ok: false });
  }
});

app.post('/api/newsletter', newsletterLimiter, async (req, res) => {
  const schema = z.object({
    email: z.string().email('Adresse email invalide.').max(180),
    consentAccepted: z.literal(true, {
      message: 'Veuillez accepter de recevoir nos communications.',
    }),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données invalides.' });
    return;
  }

  try {
    const email = parsed.data.email.trim().toLowerCase();
    await db
      .insert(newsletterSubscribers)
      .values({
        email,
        consentAccepted: true,
        consentText: 'Consentement explicite recueilli pour les offres et actualités DIGITAL MARKET PRO.',
        source: 'storefront',
      })
      .onConflictDoNothing({ target: newsletterSubscribers.email });

    res.json({ ok: true, message: 'Merci ! Votre inscription à la newsletter est enregistrée.' });
  } catch (error) {
    console.error('Newsletter error:', error);
    res.status(500).json({ error: 'Impossible d\'enregistrer votre inscription.' });
  }
});

app.post('/api/promo/validate', async (req, res) => {
  const schema = z.object({
    code: z.string().min(1).max(40),
    subtotalXaf: z.number().int().min(0),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ valid: false, message: 'Code promotionnel invalide.' });
    return;
  }
  try {
    const result = await computePromoDiscount(parsed.data.code, parsed.data.subtotalXaf);
    res.json(result);
  } catch (error) {
    console.error('Promo validation error:', error);
    res.status(500).json({ valid: false, message: 'Erreur lors de la vérification du code.' });
  }
});

// ==============================================================================
// PROTECTED CUSTOMER ROUTES
// ==============================================================================

app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const activeTier = await getUserActiveTier(user.id);
    const subRows = await db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, user.id))
      .orderBy(desc(subscriptions.createdAt))
      .limit(5);

    const referralRows = await db
      .select({
        id: referrals.id,
        status: referrals.status,
        rewardAmountXaf: referrals.rewardAmountXaf,
        createdAt: referrals.createdAt,
        rewardedAt: referrals.rewardedAt,
      })
      .from(referrals)
      .where(eq(referrals.referrerUserId, user.id))
      .orderBy(desc(referrals.createdAt));

    const totalEarnedXaf = referralRows
      .filter((r) => r.status === 'rewarded')
      .reduce((sum, r) => sum + r.rewardAmountXaf, 0);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        country: user.country,
        role: user.role,
        emailVerified: user.emailVerified,
        referralCode: user.referralCode,
        referredByUserId: user.referredByUserId,
        createdAt: user.createdAt,
      },
      activeTier,
      subscriptions: subRows,
      referrals: {
        code: user.referralCode,
        count: referralRows.length,
        rewardedCount: referralRows.filter((r) => r.status === 'rewarded').length,
        totalEarnedXaf,
        history: referralRows,
      },
    });
  } catch (error) {
    console.error('Get /api/me error:', error);
    res.status(500).json({ error: 'Impossible de charger votre profil.' });
  }
});

app.patch('/api/me', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    fullName: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(40).default(''),
    country: z.string().trim().max(80).default('CM'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Veuillez renseigner un nom valide.' });
    return;
  }

  try {
    const [updated] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone,
        country: parsed.data.country,
        updatedAt: new Date(),
      })
      .where(eq(users.id, req.dbUser!.id))
      .returning();

    res.json({
      user: {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        phone: updated.phone,
        country: updated.country,
        role: updated.role,
        emailVerified: updated.emailVerified,
        referralCode: updated.referralCode,
      },
    });
  } catch (error) {
    console.error('Update profile error:', error);
    res.status(500).json({ error: 'Impossible de mettre à jour le profil.' });
  }
});

app.post('/api/referrals/apply', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({ code: z.string().trim().min(3).max(30) });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Code de parrainage invalide.' });
    return;
  }
  try {
    const me = req.dbUser!;
    if (me.referredByUserId) {
      res.status(400).json({ error: 'Un code de parrainage a déjà été appliqué sur ce compte.' });
      return;
    }
    const code = parsed.data.code.toUpperCase();
    if (code === me.referralCode) {
      res.status(400).json({ error: 'Vous ne pouvez pas utiliser votre propre code de parrainage.' });
      return;
    }
    const referrerRows = await db
      .select()
      .from(users)
      .where(eq(users.referralCode, code))
      .limit(1);
    if (referrerRows.length === 0) {
      res.status(404).json({ error: 'Code de parrainage introuvable.' });
      return;
    }
    const referrer = referrerRows[0];

    await db
      .update(users)
      .set({ referredByUserId: referrer.id, updatedAt: new Date() })
      .where(eq(users.id, me.id));

    await db
      .insert(referrals)
      .values({
        referrerUserId: referrer.id,
        referredUserId: me.id,
        status: 'signed_up',
        rewardAmountXaf: 0,
      })
      .onConflictDoNothing({ target: referrals.referredUserId });

    res.json({ ok: true, message: 'Code de parrainage enregistré avec succès.' });
  } catch (error) {
    console.error('Apply referral error:', error);
    res.status(500).json({ error: 'Impossible d\'appliquer le code de parrainage.' });
  }
});

app.get('/api/orders', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, req.dbUser!.id))
      .orderBy(desc(orders.createdAt));

    const enriched = await Promise.all(
      userOrders.map(async (order) => {
        const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
        const paymentRows = await db
          .select({
            id: payments.id,
            provider: payments.provider,
            providerTxId: payments.providerTxId,
            method: payments.method,
            status: payments.status,
            amountXaf: payments.amountXaf,
            verifiedAt: payments.verifiedAt,
          })
          .from(payments)
          .where(eq(payments.orderId, order.id))
          .limit(1);
        return { ...order, items, payment: paymentRows[0] ?? null };
      }),
    );

    res.json({ orders: enriched });
  } catch (error) {
    console.error('List orders error:', error);
    res.status(500).json({ error: 'Impossible de charger vos commandes.' });
  }
});

app.post('/api/orders', requireAuth, checkoutLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    items: z
      .array(
        z.object({
          productId: z.number().int().positive(),
          quantity: z.number().int().min(1).max(20).default(1),
        }),
      )
      .min(1)
      .max(20),
    paymentMethod: z.enum(['mtn_momo', 'orange_money', 'visa', 'mastercard']),
    customerPhone: z.string().trim().max(40).default(''),
    customerName: z.string().trim().max(120).default(''),
    promoCode: z.string().trim().max(40).default(''),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Panier ou informations de paiement invalides.' });
    return;
  }

  try {
    const user = req.dbUser!;
    let subtotalXaf = 0;
    const verifiedItems: Array<{
      productId: number;
      titleSnapshot: string;
      unitPriceXaf: number;
      quantity: number;
    }> = [];

    for (const reqItem of parsed.data.items) {
      const prodRows = await db
        .select()
        .from(products)
        .where(and(eq(products.id, reqItem.productId), eq(products.isActive, true)))
        .limit(1);
      if (prodRows.length === 0) {
        res.status(400).json({ error: 'Un des produits sélectionnés n\'est plus disponible.' });
        return;
      }
      const p = prodRows[0];
      subtotalXaf += p.priceXaf * reqItem.quantity;
      verifiedItems.push({
        productId: p.id,
        titleSnapshot: p.title,
        unitPriceXaf: p.priceXaf,
        quantity: reqItem.quantity,
      });
    }

    let discountXaf = 0;
    let promoCodeUsed = '';
    if (parsed.data.promoCode) {
      const promoResult = await computePromoDiscount(parsed.data.promoCode, subtotalXaf);
      if (!promoResult.valid) {
        res.status(400).json({ error: promoResult.message });
        return;
      }
      discountXaf = promoResult.discountXaf;
      promoCodeUsed = promoResult.code;
    }

    const totalXaf = Math.max(0, subtotalXaf - discountXaf);
    const orderNumber = generateOrderNumber();
    const paymentReference = generatePaymentReference();
    const provider = getPaymentProvider();

    const [createdOrder] = await db
      .insert(orders)
      .values({
        orderNumber,
        userId: user.id,
        status: totalXaf === 0 ? 'paid' : 'pending',
        currency: 'XAF',
        subtotalXaf,
        discountXaf,
        totalXaf,
        promoCodeUsed,
        paymentProvider: totalXaf === 0 ? 'free_access' : provider,
        paymentMethod: parsed.data.paymentMethod,
        paymentReference,
        customerPhone: parsed.data.customerPhone || user.phone,
        customerEmail: user.email,
        customerName: parsed.data.customerName || user.fullName || user.email,
        paidAt: totalXaf === 0 ? new Date() : null,
      })
      .returning();

    for (const item of verifiedItems) {
      await db.insert(orderItems).values({
        orderId: createdOrder.id,
        productId: item.productId,
        titleSnapshot: item.titleSnapshot,
        unitPriceXaf: item.unitPriceXaf,
        quantity: item.quantity,
      });
      if (totalXaf === 0) {
        await db
          .insert(downloads)
          .values({
            userId: user.id,
            productId: item.productId,
            orderId: createdOrder.id,
            downloadCount: 0,
          })
          .onConflictDoNothing();
      }
    }

    if (totalXaf === 0) {
      res.status(201).json({
        order: createdOrder,
        payment: {
          mode: 'free',
          message: 'Ressource gratuite ajoutée immédiatement à votre espace de téléchargement.',
        },
      });
      return;
    }

    const baseUrl = getAppBaseUrl(req);
    const init = await initializePaymentSession({
      txRef: paymentReference,
      amountXaf: totalXaf,
      currency: 'XAF',
      method: parsed.data.paymentMethod as PaymentMethod,
      customerEmail: user.email,
      customerName: createdOrder.customerName,
      customerPhone: createdOrder.customerPhone,
      description: `Commande ${orderNumber} — DIGITAL MARKET PRO`,
      redirectUrl: `${baseUrl}/?order=${encodeURIComponent(orderNumber)}`,
      notifyUrl: `${baseUrl}/api/webhooks/${provider}`,
    });

    await db
      .insert(payments)
      .values({
        orderId: createdOrder.id,
        transactionRef: paymentReference,
        provider: init.provider,
        method: parsed.data.paymentMethod,
        amountXaf: totalXaf,
        currency: 'XAF',
        status: 'pending',
      })
      .onConflictDoNothing({ target: payments.transactionRef });

    res.status(201).json({ order: createdOrder, payment: init });
  } catch (error) {
    console.error('Create order error:', error);
    const msg = error instanceof Error ? error.message : 'Erreur lors de la création de la commande.';
    res.status(500).json({ error: msg });
  }
});

app.post('/api/subscriptions/checkout', requireAuth, checkoutLimiter, async (req: AuthRequest, res) => {
  const schema = z.object({
    planCode: z.enum(['BASIC', 'PREMIUM', 'BUSINESS']),
    billingCycle: z.enum(['monthly', 'annual']),
    paymentMethod: z.enum(['mtn_momo', 'orange_money', 'visa', 'mastercard']).default('mtn_momo'),
    customerPhone: z.string().trim().max(40).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Formule ou cycle de facturation invalide.' });
    return;
  }

  try {
    const user = req.dbUser!;
    const planRows = await db
      .select()
      .from(subscriptionPlans)
      .where(and(eq(subscriptionPlans.code, parsed.data.planCode), eq(subscriptionPlans.isActive, true)))
      .limit(1);

    if (planRows.length === 0) {
      res.status(404).json({ error: 'Formule d\'abonnement introuvable.' });
      return;
    }

    const plan = planRows[0];
    const totalXaf =
      parsed.data.billingCycle === 'annual' ? plan.annualPriceXaf : plan.monthlyPriceXaf;

    if (totalXaf === 0) {
      const now = new Date();
      const endDate = new Date(now);
      endDate.setFullYear(endDate.getFullYear() + 1);
      await db
        .update(subscriptions)
        .set({ status: 'expired', autoRenew: false, updatedAt: now })
        .where(and(eq(subscriptions.userId, user.id), eq(subscriptions.status, 'active')));
      await db.insert(subscriptions).values({
        userId: user.id,
        planCode: plan.code,
        billingCycle: parsed.data.billingCycle,
        status: 'active',
        currentPeriodStart: now,
        currentPeriodEnd: endDate,
        autoRenew: false,
      });
      res.json({
        activated: true,
        message: 'Votre formule BASIC gratuite est active.',
      });
      return;
    }

    const orderNumber = generateOrderNumber();
    const paymentReference = generatePaymentReference();
    const provider = getPaymentProvider();

    const [createdOrder] = await db
      .insert(orders)
      .values({
        orderNumber,
        userId: user.id,
        status: 'pending',
        currency: 'XAF',
        subtotalXaf: totalXaf,
        discountXaf: 0,
        totalXaf,
        paymentProvider: provider,
        paymentMethod: parsed.data.paymentMethod,
        paymentReference,
        customerPhone: parsed.data.customerPhone || user.phone,
        customerEmail: user.email,
        customerName: user.fullName || user.email,
        subscriptionPlanCode: plan.code,
        subscriptionBillingCycle: parsed.data.billingCycle,
      })
      .returning();

    await db.insert(orderItems).values({
      orderId: createdOrder.id,
      productId: null,
      titleSnapshot: `Abonnement ${plan.name} (${parsed.data.billingCycle === 'annual' ? 'Annuel' : 'Mensuel'})`,
      unitPriceXaf: totalXaf,
      quantity: 1,
    });

    const baseUrl = getAppBaseUrl(req);
    const init = await initializePaymentSession({
      txRef: paymentReference,
      amountXaf: totalXaf,
      currency: 'XAF',
      method: parsed.data.paymentMethod as PaymentMethod,
      customerEmail: user.email,
      customerName: createdOrder.customerName,
      customerPhone: createdOrder.customerPhone,
      description: `Abonnement ${plan.name} — DIGITAL MARKET PRO`,
      redirectUrl: `${baseUrl}/?order=${encodeURIComponent(orderNumber)}`,
      notifyUrl: `${baseUrl}/api/webhooks/${provider}`,
    });

    await db.insert(payments).values({
      orderId: createdOrder.id,
      transactionRef: paymentReference,
      provider: init.provider,
      method: parsed.data.paymentMethod,
      amountXaf: totalXaf,
      currency: 'XAF',
      status: 'pending',
    });

    res.status(201).json({ order: createdOrder, payment: init });
  } catch (error) {
    console.error('Subscription checkout error:', error);
    res.status(500).json({ error: 'Impossible d\'initier l\'abonnement.' });
  }
});

app.post('/api/subscriptions/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    await db
      .update(subscriptions)
      .set({ autoRenew: false, status: 'cancelled', updatedAt: new Date() })
      .where(and(eq(subscriptions.userId, req.dbUser!.id), eq(subscriptions.status, 'active')));
    res.json({ ok: true, message: 'Votre abonnement a été annulé.' });
  } catch (error) {
    console.error('Cancel subscription error:', error);
    res.status(500).json({ error: 'Impossible d\'annuler l\'abonnement.' });
  }
});

// Server-side verification endpoint (never trusts client status!)
app.post('/api/orders/:orderNumber/verify', requireAuth, async (req: AuthRequest, res) => {
  try {
    const orderNumber = String(req.params['orderNumber']);
    const rows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.orderNumber, orderNumber), eq(orders.userId, req.dbUser!.id)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }

    const order = rows[0];
    if (order.status === 'paid') {
      res.json({ status: 'paid', verified: true, message: 'Paiement déjà confirmé.' });
      return;
    }

    if (order.paymentProvider === 'flutterwave' && isFlutterwaveConfigured()) {
      const result = await verifyFlutterwaveTransaction(order.paymentReference);
      if (result.verified) {
        await confirmOrderAtomically({
          orderId: order.id,
          provider: 'flutterwave',
          providerTxId: result.providerTxId,
          amountXaf: result.amountXaf,
          currency: result.currency,
          rawPayload: result.rawPayload,
        });
        res.json({ status: 'paid', verified: true, message: 'Paiement vérifié et confirmé par Flutterwave.' });
        return;
      }
      if (result.status === 'failed') {
        await markOrderFailed(order.id, 'flutterwave', 'Paiement refusé', result.rawPayload);
      }
      res.json({ status: result.status, verified: false, message: 'Transaction en attente ou non confirmée.' });
      return;
    }

    if (order.paymentProvider === 'cinetpay' && isCinetPayConfigured()) {
      const result = await verifyCinetPayTransaction(order.paymentReference);
      if (result.verified) {
        await confirmOrderAtomically({
          orderId: order.id,
          provider: 'cinetpay',
          providerTxId: result.providerTxId,
          amountXaf: result.amountXaf,
          currency: result.currency,
          rawPayload: result.rawPayload,
        });
        res.json({ status: 'paid', verified: true, message: 'Paiement vérifié et confirmé par CinetPay.' });
        return;
      }
      if (result.status === 'failed') {
        await markOrderFailed(order.id, 'cinetpay', 'Paiement refusé', result.rawPayload);
      }
      res.json({ status: result.status, verified: false, message: 'Transaction en attente ou non confirmée.' });
      return;
    }

    res.json({
      status: order.status,
      verified: false,
      requiresGatewayConfig: true,
      message:
        'Les clés API Flutterwave ou CinetPay ne sont pas encore configurées. Utilisez la vérification en mode test uniquement pour valider le flux technique.',
    });
  } catch (error) {
    console.error('Verify order error:', error);
    res.status(500).json({ error: 'Erreur lors de la vérification serveur.' });
  }
});

// Sandbox end-to-end verification route (strictly disabled when real gateway keys are configured or mode=live)
app.post('/api/orders/:orderNumber/sandbox-confirm', requireAuth, async (req: AuthRequest, res) => {
  const provider = getPaymentProvider();
  const realConfigured =
    provider === 'cinetpay' ? isCinetPayConfigured() : isFlutterwaveConfigured();

  if (getPaymentMode() === 'live' || realConfigured) {
    res.status(403).json({
      error: 'Le mode test est désactivé lorsque la passerelle réelle est configurée.',
    });
    return;
  }

  try {
    const orderNumber = String(req.params['orderNumber']);
    const rows = await db
      .select()
      .from(orders)
      .where(and(eq(orders.orderNumber, orderNumber), eq(orders.userId, req.dbUser!.id)))
      .limit(1);

    if (rows.length === 0) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }

    const order = rows[0];
    const outcome = req.body?.outcome === 'failed' ? 'failed' : 'paid';

    await db.insert(webhookLogs).values({
      provider: 'sandbox_test',
      eventType: outcome === 'paid' ? 'sandbox.charge.completed' : 'sandbox.charge.failed',
      transactionRef: order.paymentReference,
      signatureValid: true,
      processed: true,
      payloadJson: JSON.stringify({
        note: 'Simulation locale de webhook signé (aucun argent réel encaissé)',
        orderNumber: order.orderNumber,
        amountXaf: order.totalXaf,
        outcome,
      }),
    });

    if (outcome === 'failed') {
      await markOrderFailed(order.id, 'sandbox_test', 'Échec simulé en mode test', {
        orderNumber: order.orderNumber,
      });
      res.json({ status: 'failed', message: 'Échec de paiement simulé et journalisé.' });
      return;
    }

    await confirmOrderAtomically({
      orderId: order.id,
      provider: 'sandbox_test',
      providerTxId: `SBX-${Date.now()}`,
      amountXaf: order.totalXaf,
      currency: order.currency,
      rawPayload: { sandbox: true, verifiedAt: new Date().toISOString() },
    });

    res.json({
      status: 'paid',
      sandbox: true,
      message:
        'Flux de test validé côté serveur (aucun paiement réel débité). Vos fichiers/abonnements sont débloqués pour le test.',
    });
  } catch (error) {
    console.error('Sandbox confirm error:', error);
    res.status(500).json({ error: 'Erreur lors du test de confirmation.' });
  }
});

// ==============================================================================
// PROTECTED DOWNLOADS (Signed short-lived URLs + path confinement)
// ==============================================================================

app.get('/api/downloads', requireAuth, async (req: AuthRequest, res) => {
  try {
    const user = req.dbUser!;
    const activeTier = await getUserActiveTier(user.id);
    const activeRank = TIER_RANK[activeTier] ?? 1;

    const purchasedRows = await db
      .select({
        productId: products.id,
        slug: products.slug,
        title: products.title,
        fileName: products.fileName,
        fileSizeLabel: products.fileSizeLabel,
        imageUrl: products.imageUrl,
        productType: products.productType,
        downloadCount: downloads.downloadCount,
        lastDownloadedAt: downloads.lastDownloadedAt,
      })
      .from(downloads)
      .innerJoin(products, eq(downloads.productId, products.id))
      .where(eq(downloads.userId, user.id));

    const allActiveProducts = await db
      .select({
        productId: products.id,
        slug: products.slug,
        title: products.title,
        fileName: products.fileName,
        fileSizeLabel: products.fileSizeLabel,
        imageUrl: products.imageUrl,
        productType: products.productType,
        minSubscriptionTier: products.minSubscriptionTier,
      })
      .from(products)
      .where(eq(products.isActive, true));

    const purchasedIds = new Set(purchasedRows.map((p) => p.productId));
    const subscriptionIncluded = allActiveProducts
      .filter((p) => {
        if (purchasedIds.has(p.productId)) return false;
        const reqRank = TIER_RANK[p.minSubscriptionTier] ?? 99;
        return p.minSubscriptionTier !== 'none' && activeRank >= reqRank;
      })
      .map((p) => ({
        ...p,
        accessSource: `Abonnement ${activeTier}`,
        downloadCount: 0,
        lastDownloadedAt: null,
      }));

    const items = [
      ...purchasedRows.map((p) => ({ ...p, accessSource: 'Achat vérifié' })),
      ...subscriptionIncluded,
    ];

    res.json({ activeTier, items });
  } catch (error) {
    console.error('List downloads error:', error);
    res.status(500).json({ error: 'Impossible de charger vos téléchargements.' });
  }
});

app.post('/api/downloads/:productId/token', requireAuth, async (req: AuthRequest, res) => {
  try {
    const productId = Number(req.params['productId']);
    if (!Number.isInteger(productId) || productId <= 0) {
      res.status(400).json({ error: 'Produit invalide.' });
      return;
    }

    const user = req.dbUser!;
    const prodRows = await db.select().from(products).where(eq(products.id, productId)).limit(1);
    if (prodRows.length === 0) {
      res.status(404).json({ error: 'Fichier introuvable.' });
      return;
    }
    const product = prodRows[0];

    const ownedRows = await db
      .select()
      .from(downloads)
      .where(and(eq(downloads.userId, user.id), eq(downloads.productId, productId)))
      .limit(1);

    const activeTier = await getUserActiveTier(user.id);
    const hasSubAccess =
      product.minSubscriptionTier !== 'none' &&
      (TIER_RANK[activeTier] ?? 0) >= (TIER_RANK[product.minSubscriptionTier] ?? 99);

    if (ownedRows.length === 0 && !hasSubAccess && user.role !== 'admin') {
      res.status(403).json({
        error: 'Achat ou abonnement éligible requis pour télécharger ce fichier.',
      });
      return;
    }

    const token = createDownloadToken({
      userId: user.id,
      productId: product.id,
      exp: Date.now() + 5 * 60 * 1000, // 5-minute signed link
    });

    res.json({
      downloadUrl: `/api/downloads/file?token=${encodeURIComponent(token)}`,
      expiresInSeconds: 300,
    });
  } catch (error) {
    console.error('Download token error:', error);
    res.status(500).json({ error: 'Impossible de générer le lien de téléchargement.' });
  }
});

app.get('/api/downloads/file', async (req, res) => {
  const token = typeof req.query['token'] === 'string' ? req.query['token'] : '';
  const payload = verifyDownloadToken(token);
  if (!payload) {
    res.status(403).json({ error: 'Lien de téléchargement invalide ou expiré.' });
    return;
  }

  try {
    const prodRows = await db
      .select()
      .from(products)
      .where(eq(products.id, payload.productId))
      .limit(1);
    if (prodRows.length === 0 || !prodRows[0].fileKey) {
      res.status(404).json({ error: 'Fichier introuvable sur le serveur.' });
      return;
    }
    const product = prodRows[0];

    // Strict path confinement check
    const safeFileName = path.basename(product.fileKey);
    const resolvedPath = path.resolve(PRIVATE_STORAGE_DIR, safeFileName);
    if (!resolvedPath.startsWith(PRIVATE_STORAGE_DIR + path.sep)) {
      res.status(403).json({ error: 'Chemin de fichier refusé.' });
      return;
    }

    if (!fs.existsSync(resolvedPath)) {
      res.status(404).json({ error: 'Le fichier demandé est momentanément indisponible.' });
      return;
    }

    // Track download count
    await db
      .insert(downloads)
      .values({
        userId: payload.userId,
        productId: payload.productId,
        downloadCount: 1,
        lastDownloadedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [downloads.userId, downloads.productId],
        set: {
          downloadCount: sql`${downloads.downloadCount} + 1`,
          lastDownloadedAt: new Date(),
        },
      });

    const downloadDisplayName = (product.fileName || safeFileName).replace(/["\r\n]/g, '');
    res.download(resolvedPath, downloadDisplayName);
  } catch (error) {
    console.error('Download file stream error:', error);
    res.status(500).json({ error: 'Erreur lors du téléchargement sécurisé.' });
  }
});

// Verified purchase reviews only
app.post('/api/reviews', requireAuth, async (req: AuthRequest, res) => {
  const schema = z.object({
    productId: z.number().int().positive(),
    rating: z.number().int().min(1).max(5),
    comment: z.string().trim().min(5).max(800),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Veuillez saisir une note (1-5) et un avis d\'au moins 5 caractères.' });
    return;
  }

  try {
    const user = req.dbUser!;
    const purchaseRows = await db
      .select({ orderId: orders.id })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .where(
        and(
          eq(orders.userId, user.id),
          eq(orders.status, 'paid'),
          eq(orderItems.productId, parsed.data.productId),
        ),
      )
      .limit(1);

    if (purchaseRows.length === 0) {
      res.status(403).json({
        error: 'Seuls les clients ayant acheté et réglé ce produit peuvent publier un avis vérifié.',
      });
      return;
    }

    const [created] = await db
      .insert(reviews)
      .values({
        productId: parsed.data.productId,
        userId: user.id,
        orderId: purchaseRows[0].orderId,
        rating: parsed.data.rating,
        comment: parsed.data.comment,
        isVerifiedPurchase: true,
        isVisible: true,
      })
      .onConflictDoUpdate({
        target: [reviews.productId, reviews.userId],
        set: { rating: parsed.data.rating, comment: parsed.data.comment },
      })
      .returning();

    res.status(201).json({ review: created });
  } catch (error) {
    console.error('Review submission error:', error);
    res.status(500).json({ error: 'Impossible de publier votre avis.' });
  }
});

// ==============================================================================
// SECURE PAYMENT WEBHOOKS (signature verification + server re-query + idempotency)
// ==============================================================================

app.post('/api/webhooks/flutterwave', webhookLimiter, async (req, res) => {
  const sigHeader = req.headers['verif-hash'];
  const signatureValid = verifyFlutterwaveWebhookSignature(
    typeof sigHeader === 'string' ? sigHeader : undefined,
  );
  const body = req.body as {
    event?: string;
    data?: { tx_ref?: string; status?: string; amount?: number; id?: string | number };
  };
  const txRef = String(body?.data?.tx_ref || '');

  const [logRow] = await db
    .insert(webhookLogs)
    .values({
      provider: 'flutterwave',
      eventType: String(body?.event || 'unknown'),
      transactionRef: txRef,
      signatureValid,
      processed: false,
      payloadJson: JSON.stringify(body ?? {}),
    })
    .returning();

  if (!signatureValid) {
    res.status(401).json({ error: 'Signature webhook invalide.' });
    return;
  }

  try {
    if (txRef) {
      const orderRows = await db
        .select()
        .from(orders)
        .where(eq(orders.paymentReference, txRef))
        .limit(1);

      if (orderRows.length > 0) {
        const verified = await verifyFlutterwaveTransaction(txRef);
        if (verified.verified) {
          await confirmOrderAtomically({
            orderId: orderRows[0].id,
            provider: 'flutterwave',
            providerTxId: verified.providerTxId,
            amountXaf: verified.amountXaf,
            currency: verified.currency,
            rawPayload: verified.rawPayload,
          });
        } else if (verified.status === 'failed') {
          await markOrderFailed(orderRows[0].id, 'flutterwave', 'Refusé par le prestataire', verified.rawPayload);
        }
      }
    }

    await db
      .update(webhookLogs)
      .set({ processed: true })
      .where(eq(webhookLogs.id, logRow.id));
    res.json({ received: true });
  } catch (error) {
    console.error('Flutterwave webhook processing error:', error);
    await db
      .update(webhookLogs)
      .set({ errorMessage: error instanceof Error ? error.message : 'Erreur traitement' })
      .where(eq(webhookLogs.id, logRow.id));
    res.status(500).json({ error: 'Webhook processing error' });
  }
});

app.post('/api/webhooks/cinetpay', webhookLimiter, async (req, res) => {
  const rawBody = (req as Request & { rawBody?: string }).rawBody || JSON.stringify(req.body ?? {});
  const tokenHeader = req.headers['x-token'];
  const signatureValid = verifyCinetPayWebhookSignature(
    typeof tokenHeader === 'string' ? tokenHeader : undefined,
    rawBody,
  );
  const body = req.body as { cpm_trans_id?: string; cpm_site_id?: string };
  const txRef = String(body?.cpm_trans_id || '');

  const [logRow] = await db
    .insert(webhookLogs)
    .values({
      provider: 'cinetpay',
      eventType: 'cinetpay.notify',
      transactionRef: txRef,
      signatureValid,
      processed: false,
      payloadJson: rawBody,
    })
    .returning();

  if (!signatureValid) {
    res.status(401).json({ error: 'Signature CinetPay invalide.' });
    return;
  }

  try {
    if (txRef) {
      const orderRows = await db
        .select()
        .from(orders)
        .where(eq(orders.paymentReference, txRef))
        .limit(1);
      if (orderRows.length > 0) {
        const verified = await verifyCinetPayTransaction(txRef);
        if (verified.verified) {
          await confirmOrderAtomically({
            orderId: orderRows[0].id,
            provider: 'cinetpay',
            providerTxId: verified.providerTxId,
            amountXaf: verified.amountXaf,
            currency: verified.currency,
            rawPayload: verified.rawPayload,
          });
        } else if (verified.status === 'failed') {
          await markOrderFailed(orderRows[0].id, 'cinetpay', 'Refusé par CinetPay', verified.rawPayload);
        }
      }
    }
    await db
      .update(webhookLogs)
      .set({ processed: true })
      .where(eq(webhookLogs.id, logRow.id));
    res.json({ received: true });
  } catch (error) {
    console.error('CinetPay webhook processing error:', error);
    await db
      .update(webhookLogs)
      .set({ errorMessage: error instanceof Error ? error.message : 'Erreur traitement' })
      .where(eq(webhookLogs.id, logRow.id));
    res.status(500).json({ error: 'Webhook processing error' });
  }
});

// ==============================================================================
// PROTECTED ADMIN DASHBOARD ROUTES
// ==============================================================================

app.get('/api/admin/overview', requireAdmin, async (_req, res) => {
  try {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfMonth = new Date(startOfToday.getFullYear(), startOfToday.getMonth(), 1);

    const [visitCountRow] = await db
      .select({ count: sql<number>`count(distinct ${siteVisits.visitorHash})::int` })
      .from(siteVisits);
    const [clientCountRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);
    const [orderCountRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(orders);

    const [totalRevenueRow] = await db
      .select({ total: sql<number>`coalesce(sum(${orders.totalXaf}), 0)::int` })
      .from(orders)
      .where(eq(orders.status, 'paid'));
    const [dayRevenueRow] = await db
      .select({ total: sql<number>`coalesce(sum(${orders.totalXaf}), 0)::int` })
      .from(orders)
      .where(and(eq(orders.status, 'paid'), gte(orders.paidAt, startOfToday)));
    const [monthRevenueRow] = await db
      .select({ total: sql<number>`coalesce(sum(${orders.totalXaf}), 0)::int` })
      .from(orders)
      .where(and(eq(orders.status, 'paid'), gte(orders.paidAt, startOfMonth)));

    const [commissionsRow] = await db
      .select({ total: sql<number>`coalesce(sum(${payments.commissionXaf}), 0)::int` })
      .from(payments)
      .where(eq(payments.status, 'confirmed'));
    const [failedPaymentsRow] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(payments)
      .where(eq(payments.status, 'failed'));
    const [refundsRow] = await db
      .select({ total: sql<number>`coalesce(sum(${refunds.amountXaf}), 0)::int` })
      .from(refunds)
      .where(eq(refunds.status, 'processed'));
    const [transfersRow] = await db
      .select({ total: sql<number>`coalesce(sum(${payoutTransfers.amountXaf}), 0)::int` })
      .from(payoutTransfers);

    const topProducts = await db
      .select({
        id: products.id,
        title: products.title,
        priceXaf: products.priceXaf,
        salesCount: products.salesCount,
        categoryName: categories.name,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(desc(products.salesCount), products.id)
      .limit(6);

    const paidOrdersRecent = await db
      .select({
        totalXaf: orders.totalXaf,
        paidAt: orders.paidAt,
      })
      .from(orders)
      .where(eq(orders.status, 'paid'))
      .orderBy(desc(orders.paidAt))
      .limit(200);

    // Aggregate daily series over last 7 days (real data only)
    const dailyMap = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      dailyMap.set(d.toISOString().slice(0, 10), 0);
    }
    for (const row of paidOrdersRecent) {
      if (!row.paidAt) continue;
      const key = row.paidAt.toISOString().slice(0, 10);
      if (dailyMap.has(key)) {
        dailyMap.set(key, (dailyMap.get(key) || 0) + row.totalXaf);
      }
    }
    const revenueSeries = Array.from(dailyMap.entries()).map(([date, amountXaf]) => ({
      date: date.slice(5),
      amountXaf,
    }));

    res.json({
      stats: {
        visitors: visitCountRow?.count ?? 0,
        clients: clientCountRow?.count ?? 0,
        orders: orderCountRow?.count ?? 0,
        totalRevenueXaf: totalRevenueRow?.total ?? 0,
        dayRevenueXaf: dayRevenueRow?.total ?? 0,
        monthRevenueXaf: monthRevenueRow?.total ?? 0,
        commissionsXaf: commissionsRow?.total ?? 0,
        netRevenueXaf: Math.max(
          0,
          (totalRevenueRow?.total ?? 0) - (commissionsRow?.total ?? 0) - (refundsRow?.total ?? 0),
        ),
        failedPaymentsCount: failedPaymentsRow?.count ?? 0,
        refundedTotalXaf: refundsRow?.total ?? 0,
        transfersTotalXaf: transfersRow?.total ?? 0,
      },
      topProducts,
      revenueSeries,
      gateway: getGatewayStatus(),
    });
  } catch (error) {
    console.error('Admin overview error:', error);
    res.status(500).json({ error: 'Impossible de charger les indicateurs administrateur.' });
  }
});

app.get('/api/admin/products', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: products.id,
        categoryId: products.categoryId,
        slug: products.slug,
        title: products.title,
        shortDescription: products.shortDescription,
        description: products.description,
        productType: products.productType,
        priceXaf: products.priceXaf,
        compareAtPriceXaf: products.compareAtPriceXaf,
        priceEurCents: products.priceEurCents,
        imageUrl: products.imageUrl,
        fileKey: products.fileKey,
        fileName: products.fileName,
        fileSizeLabel: products.fileSizeLabel,
        minSubscriptionTier: products.minSubscriptionTier,
        isFeatured: products.isFeatured,
        isActive: products.isActive,
        salesCount: products.salesCount,
        categoryName: categories.name,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .orderBy(desc(products.id));
    res.json({ products: rows });
  } catch (error) {
    console.error('Admin list products error:', error);
    res.status(500).json({ error: 'Erreur lors du chargement des produits.' });
  }
});

const productUpsertSchema = z.object({
  categoryId: z.number().int().positive(),
  title: z.string().trim().min(2).max(160),
  slug: z.string().trim().min(2).max(160).optional(),
  shortDescription: z.string().trim().min(4).max(300),
  description: z.string().trim().min(4).max(4000),
  productType: z.enum(['digital', 'service', 'bundle']).default('digital'),
  priceXaf: z.number().int().min(0),
  compareAtPriceXaf: z.number().int().min(0).nullable().optional(),
  priceEurCents: z.number().int().min(0).default(0),
  imageUrl: z.string().trim().min(1).max(500),
  fileKey: z.string().trim().max(240).default(''),
  fileName: z.string().trim().max(240).default(''),
  fileSizeLabel: z.string().trim().max(80).default(''),
  minSubscriptionTier: z.enum(['none', 'BASIC', 'PREMIUM', 'BUSINESS']).default('none'),
  isFeatured: z.boolean().default(false),
  isActive: z.boolean().default(true),
});

app.post('/api/admin/products', requireAdmin, async (req, res) => {
  const parsed = productUpsertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Données produit invalides.' });
    return;
  }
  try {
    const safeImage = sanitizeUrl(parsed.data.imageUrl);
    if (!safeImage) {
      res.status(400).json({ error: 'URL d\'image invalide.' });
      return;
    }
    const slug = (
      parsed.data.slug ||
      parsed.data.title
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') +
        '-' +
        Date.now().toString().slice(-4)
    ).slice(0, 140);

    const [created] = await db
      .insert(products)
      .values({
        ...parsed.data,
        slug,
        imageUrl: safeImage,
        fileKey: parsed.data.fileKey ? path.basename(parsed.data.fileKey) : '',
      })
      .returning();

    res.status(201).json({ product: created });
  } catch (error) {
    console.error('Create product error:', error);
    res.status(500).json({ error: 'Impossible de créer le produit.' });
  }
});

app.patch('/api/admin/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID produit invalide.' });
    return;
  }
  const parsed = productUpsertSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Données de modification invalides.' });
    return;
  }
  try {
    const updates: Record<string, unknown> = { ...parsed.data, updatedAt: new Date() };
    if (typeof parsed.data.imageUrl === 'string') {
      const safeImage = sanitizeUrl(parsed.data.imageUrl);
      if (!safeImage) {
        res.status(400).json({ error: 'URL d\'image invalide.' });
        return;
      }
      updates['imageUrl'] = safeImage;
    }
    if (typeof parsed.data.fileKey === 'string') {
      updates['fileKey'] = parsed.data.fileKey ? path.basename(parsed.data.fileKey) : '';
    }
    const [updated] = await db.update(products).set(updates).where(eq(products.id, id)).returning();
    if (!updated) {
      res.status(404).json({ error: 'Produit introuvable.' });
      return;
    }
    res.json({ product: updated });
  } catch (error) {
    console.error('Update product error:', error);
    res.status(500).json({ error: 'Impossible de modifier le produit.' });
  }
});

app.delete('/api/admin/products/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID produit invalide.' });
    return;
  }
  try {
    // Soft-archive if linked to existing orders to keep financial ledger intact
    await db
      .update(products)
      .set({ isActive: false, updatedAt: new Date() })
      .where(eq(products.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Delete product error:', error);
    res.status(500).json({ error: 'Impossible de désactiver ce produit.' });
  }
});

app.post('/api/admin/upload', requireAdmin, async (req, res) => {
  const schema = z.object({
    fileName: z.string().trim().min(1).max(160),
    contentBase64: z.string().min(1).max(5_000_000),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Fichier invalide ou trop volumineux (max ~3.5 Mo via formulaire).' });
    return;
  }
  try {
    const cleanName = path
      .basename(parsed.data.fileName)
      .replace(/[^a-zA-Z0-9._-]/g, '_');
    const storageKey = `${Date.now()}-${cleanName}`;
    const resolved = path.resolve(PRIVATE_STORAGE_DIR, storageKey);
    if (!resolved.startsWith(PRIVATE_STORAGE_DIR + path.sep)) {
      res.status(403).json({ error: 'Nom de fichier non autorisé.' });
      return;
    }
    const buffer = Buffer.from(parsed.data.contentBase64, 'base64');
    fs.writeFileSync(resolved, buffer);
    const sizeKb = Math.max(1, Math.round(buffer.length / 1024));
    res.status(201).json({
      fileKey: storageKey,
      fileName: cleanName,
      fileSizeLabel: `${sizeKb} Ko`,
    });
  } catch (error) {
    console.error('Upload error:', error);
    res.status(500).json({ error: 'Échec de l\'envoi du fichier.' });
  }
});

app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(orders)
      .orderBy(desc(orders.createdAt))
      .limit(150);
    res.json({ orders: rows });
  } catch (error) {
    console.error('Admin orders error:', error);
    res.status(500).json({ error: 'Erreur chargement commandes.' });
  }
});

app.get('/api/admin/payments', requireAdmin, async (_req, res) => {
  try {
    const paymentRows = await db.select().from(payments).orderBy(desc(payments.createdAt)).limit(150);
    const webhookRows = await db
      .select()
      .from(webhookLogs)
      .orderBy(desc(webhookLogs.receivedAt))
      .limit(80);
    res.json({ payments: paymentRows, webhooks: webhookRows });
  } catch (error) {
    console.error('Admin payments error:', error);
    res.status(500).json({ error: 'Erreur chargement paiements.' });
  }
});

app.get('/api/admin/refunds', requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(refunds).orderBy(desc(refunds.createdAt));
    res.json({ refunds: rows });
  } catch (error) {
    console.error('Admin refunds error:', error);
    res.status(500).json({ error: 'Erreur chargement remboursements.' });
  }
});

app.post('/api/admin/refunds', requireAdmin, async (req: AuthRequest, res) => {
  const schema = z.object({
    orderId: z.number().int().positive(),
    amountXaf: z.number().int().positive(),
    reason: z.string().trim().min(3).max(400),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informations de remboursement invalides.' });
    return;
  }
  try {
    const orderRows = await db.select().from(orders).where(eq(orders.id, parsed.data.orderId)).limit(1);
    if (orderRows.length === 0) {
      res.status(404).json({ error: 'Commande introuvable.' });
      return;
    }
    const order = orderRows[0];
    const [created] = await db
      .insert(refunds)
      .values({
        orderId: order.id,
        amountXaf: Math.min(parsed.data.amountXaf, order.totalXaf),
        reason: parsed.data.reason,
        status: 'processed',
        processedByUserId: req.dbUser!.id,
        processedAt: new Date(),
      })
      .returning();

    await db
      .update(orders)
      .set({ status: 'refunded', updatedAt: new Date() })
      .where(eq(orders.id, order.id));
    await db
      .update(payments)
      .set({ status: 'refunded' })
      .where(eq(payments.orderId, order.id));

    res.status(201).json({ refund: created });
  } catch (error) {
    console.error('Create refund error:', error);
    res.status(500).json({ error: 'Impossible d\'enregistrer le remboursement.' });
  }
});

app.get('/api/admin/users', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        phone: users.phone,
        country: users.country,
        role: users.role,
        emailVerified: users.emailVerified,
        referralCode: users.referralCode,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));
    res.json({ users: rows });
  } catch (error) {
    console.error('Admin users error:', error);
    res.status(500).json({ error: 'Erreur chargement utilisateurs.' });
  }
});

app.patch('/api/admin/users/:id/role', requireAdmin, async (req: AuthRequest, res) => {
  const id = Number(req.params['id']);
  const schema = z.object({ role: z.enum(['customer', 'admin']) });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Paramètres invalides.' });
    return;
  }
  try {
    const [updated] = await db
      .update(users)
      .set({ role: parsed.data.role, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning({ id: users.id, email: users.email, role: users.role });
    res.json({ user: updated });
  } catch (error) {
    console.error('Role update error:', error);
    res.status(500).json({ error: 'Impossible de modifier le rôle.' });
  }
});

app.get('/api/admin/subscriptions', requireAdmin, async (_req, res) => {
  try {
    const plans = await db.select().from(subscriptionPlans).orderBy(subscriptionPlans.monthlyPriceXaf);
    const activeSubs = await db
      .select({
        id: subscriptions.id,
        planCode: subscriptions.planCode,
        billingCycle: subscriptions.billingCycle,
        status: subscriptions.status,
        currentPeriodEnd: subscriptions.currentPeriodEnd,
        autoRenew: subscriptions.autoRenew,
        userEmail: users.email,
      })
      .from(subscriptions)
      .innerJoin(users, eq(subscriptions.userId, users.id))
      .orderBy(desc(subscriptions.createdAt));
    res.json({ plans, subscriptions: activeSubs });
  } catch (error) {
    console.error('Admin subscriptions error:', error);
    res.status(500).json({ error: 'Erreur chargement abonnements.' });
  }
});

app.patch('/api/admin/plans/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params['id']);
  const schema = z.object({
    name: z.string().trim().min(2).max(60).optional(),
    tagline: z.string().trim().min(2).max(200).optional(),
    monthlyPriceXaf: z.number().int().min(0).optional(),
    annualPriceXaf: z.number().int().min(0).optional(),
    monthlyPriceEurCents: z.number().int().min(0).optional(),
    annualPriceEurCents: z.number().int().min(0).optional(),
    features: z.array(z.string().trim().min(1)).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!Number.isInteger(id) || id <= 0 || !parsed.success) {
    res.status(400).json({ error: 'Données de tarif invalides.' });
    return;
  }
  try {
    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    if (parsed.data.name !== undefined) updateData['name'] = parsed.data.name;
    if (parsed.data.tagline !== undefined) updateData['tagline'] = parsed.data.tagline;
    if (parsed.data.monthlyPriceXaf !== undefined)
      updateData['monthlyPriceXaf'] = parsed.data.monthlyPriceXaf;
    if (parsed.data.annualPriceXaf !== undefined)
      updateData['annualPriceXaf'] = parsed.data.annualPriceXaf;
    if (parsed.data.monthlyPriceEurCents !== undefined)
      updateData['monthlyPriceEurCents'] = parsed.data.monthlyPriceEurCents;
    if (parsed.data.annualPriceEurCents !== undefined)
      updateData['annualPriceEurCents'] = parsed.data.annualPriceEurCents;
    if (parsed.data.features !== undefined)
      updateData['featuresJson'] = JSON.stringify(parsed.data.features);

    const [updated] = await db
      .update(subscriptionPlans)
      .set(updateData)
      .where(eq(subscriptionPlans.id, id))
      .returning();
    res.json({ plan: updated });
  } catch (error) {
    console.error('Update plan error:', error);
    res.status(500).json({ error: 'Impossible de mettre à jour le tarif.' });
  }
});

app.get('/api/admin/promos', requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(promoCodes).orderBy(desc(promoCodes.createdAt));
    res.json({ promos: rows });
  } catch (error) {
    console.error('Admin promos error:', error);
    res.status(500).json({ error: 'Erreur chargement codes promo.' });
  }
});

app.post('/api/admin/promos', requireAdmin, async (req, res) => {
  const schema = z.object({
    code: z.string().trim().min(3).max(30),
    discountType: z.enum(['percent', 'fixed_xaf']),
    discountValue: z.number().int().positive(),
    minOrderXaf: z.number().int().min(0).default(0),
    maxUses: z.number().int().min(1).default(100),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Données de code promo invalides.' });
    return;
  }
  try {
    const [created] = await db
      .insert(promoCodes)
      .values({
        code: parsed.data.code.toUpperCase(),
        discountType: parsed.data.discountType,
        discountValue:
          parsed.data.discountType === 'percent'
            ? Math.min(80, parsed.data.discountValue)
            : parsed.data.discountValue,
        minOrderXaf: parsed.data.minOrderXaf,
        maxUses: parsed.data.maxUses,
        isActive: true,
      })
      .returning();
    res.status(201).json({ promo: created });
  } catch (error) {
    console.error('Create promo error:', error);
    res.status(500).json({ error: 'Ce code promo existe déjà ou est invalide.' });
  }
});

app.delete('/api/admin/promos/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params['id']);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: 'ID invalide.' });
    return;
  }
  try {
    await db.update(promoCodes).set({ isActive: false }).where(eq(promoCodes.id, id));
    res.json({ ok: true });
  } catch (error) {
    console.error('Disable promo error:', error);
    res.status(500).json({ error: 'Erreur désactivation code promo.' });
  }
});

app.get('/api/admin/settings', requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(siteSettings);
    const map: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        map[r.key] = JSON.parse(r.valueJson);
      } catch {
        map[r.key] = {};
      }
    }
    res.json({ settings: map });
  } catch (error) {
    console.error('Admin settings error:', error);
    res.status(500).json({ error: 'Erreur chargement paramètres.' });
  }
});

app.patch('/api/admin/settings', requireAdmin, async (req, res) => {
  const schema = z.object({
    key: z.enum(['referral_rules', 'merchant_config', 'site_banner']),
    value: z.record(z.string(), z.unknown()),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Paramètre invalide.' });
    return;
  }
  try {
    await db
      .insert(siteSettings)
      .values({
        key: parsed.data.key,
        valueJson: JSON.stringify(parsed.data.value),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { valueJson: JSON.stringify(parsed.data.value), updatedAt: new Date() },
      });
    res.json({ ok: true });
  } catch (error) {
    console.error('Update settings error:', error);
    res.status(500).json({ error: 'Impossible de sauvegarder les paramètres.' });
  }
});

app.get('/api/admin/payouts', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(payoutTransfers)
      .orderBy(desc(payoutTransfers.createdAt));
    res.json({ payouts: rows });
  } catch (error) {
    console.error('Admin payouts error:', error);
    res.status(500).json({ error: 'Erreur chargement transferts.' });
  }
});

// Records real settlement transfers initiated in the merchant's Flutterwave/CinetPay dashboard (no fake wallet!)
app.post('/api/admin/payouts', requireAdmin, async (req: AuthRequest, res) => {
  const schema = z.object({
    reference: z.string().trim().min(3).max(80),
    amountXaf: z.number().int().positive(),
    destinationType: z.enum(['mtn_momo', 'orange_money', 'bank']),
    destinationLabel: z.string().trim().min(3).max(160),
    provider: z.enum(['flutterwave', 'cinetpay', 'manual_bank']),
    notes: z.string().trim().max(400).default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Informations de règlement invalides.' });
    return;
  }
  try {
    const [created] = await db
      .insert(payoutTransfers)
      .values({
        ...parsed.data,
        status: 'recorded',
        createdByUserId: req.dbUser!.id,
      })
      .returning();
    res.status(201).json({ payout: created });
  } catch (error) {
    console.error('Create payout record error:', error);
    res.status(500).json({ error: 'Cette référence de transfert existe déjà.' });
  }
});

app.get('/api/admin/referrals', requireAdmin, async (_req, res) => {
  try {
    const rows = await db.select().from(referrals).orderBy(desc(referrals.createdAt));
    res.json({ referrals: rows });
  } catch (error) {
    console.error('Admin referrals error:', error);
    res.status(500).json({ error: 'Erreur chargement parrainages.' });
  }
});

app.get('/api/admin/newsletter', requireAdmin, async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(newsletterSubscribers)
      .orderBy(desc(newsletterSubscribers.createdAt));
    res.json({ subscribers: rows });
  } catch (error) {
    console.error('Admin newsletter error:', error);
    res.status(500).json({ error: 'Erreur chargement newsletter.' });
  }
});

app.get('/api/admin/backup', requireAdmin, async (_req, res) => {
  try {
    const [catRows, prodRows, planRows, orderRows, paymentRows, promoRows, settingRows] =
      await Promise.all([
        db.select().from(categories),
        db.select().from(products),
        db.select().from(subscriptionPlans),
        db.select().from(orders),
        db.select().from(payments),
        db.select().from(promoCodes),
        db.select().from(siteSettings),
      ]);
    const snapshot = {
      exportedAt: new Date().toISOString(),
      app: 'DIGITAL MARKET PRO',
      categories: catRows,
      products: prodRows,
      subscriptionPlans: planRows,
      orders: orderRows,
      payments: paymentRows,
      promoCodes: promoRows,
      siteSettings: settingRows,
    };
    res.setHeader('Content-Disposition', 'attachment; filename="dmp-backup.json"');
    res.setHeader('Content-Type', 'application/json');
    res.send(JSON.stringify(snapshot, null, 2));
  } catch (error) {
    console.error('Backup error:', error);
    res.status(500).json({ error: 'Impossible de générer la sauvegarde.' });
  }
});

// ==============================================================================
// VITE DEV / PRODUCTION STATIC MOUNTING
// ==============================================================================

async function startServer() {
  // Seed initial catalog non-blockingly so server starts fast and stays resilient
  try {
    await runSeed();
  } catch (err) {
    console.error('Initial seed warning (will retry when DB responds):', err);
  }

  const isProduction = process.env['NODE_ENV'] === 'production';

  if (!isProduction) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`DIGITAL MARKET PRO server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server start error:', err);
  process.exit(1);
});
