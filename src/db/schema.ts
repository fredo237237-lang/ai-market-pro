import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull().default(''),
  phone: text('phone').notNull().default(''),
  country: text('country').notNull().default('CM'),
  role: text('role').notNull().default('customer'), // customer | admin
  emailVerified: boolean('email_verified').notNull().default(false),
  referralCode: text('referral_code').notNull().unique(),
  referredByUserId: integer('referred_by_user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const categories = pgTable('categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  categoryId: integer('category_id')
    .references(() => categories.id)
    .notNull(),
  slug: text('slug').notNull().unique(),
  title: text('title').notNull(),
  shortDescription: text('short_description').notNull(),
  description: text('description').notNull(),
  productType: text('product_type').notNull().default('digital'), // digital | service | bundle
  priceXaf: integer('price_xaf').notNull(),
  compareAtPriceXaf: integer('compare_at_price_xaf'),
  priceEurCents: integer('price_eur_cents').notNull().default(0),
  imageUrl: text('image_url').notNull(),
  fileKey: text('file_key').notNull().default(''),
  fileName: text('file_name').notNull().default(''),
  fileSizeLabel: text('file_size_label').notNull().default(''),
  minSubscriptionTier: text('min_subscription_tier').notNull().default('none'), // none | BASIC | PREMIUM | BUSINESS
  isFeatured: boolean('is_featured').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  salesCount: integer('sales_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(), // BASIC | PREMIUM | BUSINESS
  name: text('name').notNull(),
  tagline: text('tagline').notNull(),
  monthlyPriceXaf: integer('monthly_price_xaf').notNull(),
  annualPriceXaf: integer('annual_price_xaf').notNull(),
  monthlyPriceEurCents: integer('monthly_price_eur_cents').notNull().default(0),
  annualPriceEurCents: integer('annual_price_eur_cents').notNull().default(0),
  featuresJson: text('features_json').notNull().default('[]'),
  isActive: boolean('is_active').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const subscriptions = pgTable('subscriptions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  planCode: text('plan_code').notNull(),
  billingCycle: text('billing_cycle').notNull().default('monthly'), // monthly | annual
  status: text('status').notNull().default('active'), // pending | active | cancelled | expired
  currentPeriodStart: timestamp('current_period_start').defaultNow().notNull(),
  currentPeriodEnd: timestamp('current_period_end').notNull(),
  autoRenew: boolean('auto_renew').notNull().default(true),
  lastTransactionRef: text('last_transaction_ref').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const promoCodes = pgTable('promo_codes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  discountType: text('discount_type').notNull().default('percent'), // percent | fixed_xaf
  discountValue: integer('discount_value').notNull(),
  minOrderXaf: integer('min_order_xaf').notNull().default(0),
  maxUses: integer('max_uses').notNull().default(100),
  usedCount: integer('used_count').notNull().default(0),
  expiresAt: timestamp('expires_at'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id)
    .notNull(),
  status: text('status').notNull().default('pending'), // pending | paid | failed | refunded | cancelled
  currency: text('currency').notNull().default('XAF'),
  subtotalXaf: integer('subtotal_xaf').notNull(),
  discountXaf: integer('discount_xaf').notNull().default(0),
  totalXaf: integer('total_xaf').notNull(),
  promoCodeUsed: text('promo_code_used').notNull().default(''),
  paymentProvider: text('payment_provider').notNull().default('flutterwave'),
  paymentMethod: text('payment_method').notNull().default('mtn_momo'), // mtn_momo | orange_money | visa | mastercard
  paymentReference: text('payment_reference').notNull().unique(),
  customerPhone: text('customer_phone').notNull().default(''),
  customerEmail: text('customer_email').notNull().default(''),
  customerName: text('customer_name').notNull().default(''),
  subscriptionPlanCode: text('subscription_plan_code').notNull().default(''),
  subscriptionBillingCycle: text('subscription_billing_cycle').notNull().default(''),
  paidAt: timestamp('paid_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const orderItems = pgTable('order_items', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  productId: integer('product_id').references(() => products.id),
  titleSnapshot: text('title_snapshot').notNull(),
  unitPriceXaf: integer('unit_price_xaf').notNull(),
  quantity: integer('quantity').notNull().default(1),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  transactionRef: text('transaction_ref').notNull().unique(),
  provider: text('provider').notNull(),
  providerTxId: text('provider_tx_id').notNull().default(''),
  method: text('method').notNull(),
  amountXaf: integer('amount_xaf').notNull(),
  currency: text('currency').notNull().default('XAF'),
  status: text('status').notNull().default('pending'), // pending | confirmed | failed | refunded
  commissionXaf: integer('commission_xaf').notNull().default(0),
  netAmountXaf: integer('net_amount_xaf').notNull().default(0),
  rawPayloadJson: text('raw_payload_json').notNull().default('{}'),
  verifiedAt: timestamp('verified_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const webhookLogs = pgTable('webhook_logs', {
  id: serial('id').primaryKey(),
  provider: text('provider').notNull(),
  eventType: text('event_type').notNull(),
  transactionRef: text('transaction_ref').notNull().default(''),
  signatureValid: boolean('signature_valid').notNull().default(false),
  processed: boolean('processed').notNull().default(false),
  errorMessage: text('error_message').notNull().default(''),
  payloadJson: text('payload_json').notNull().default('{}'),
  receivedAt: timestamp('received_at').defaultNow().notNull(),
});

export const refunds = pgTable('refunds', {
  id: serial('id').primaryKey(),
  orderId: integer('order_id')
    .references(() => orders.id)
    .notNull(),
  paymentId: integer('payment_id').references(() => payments.id),
  amountXaf: integer('amount_xaf').notNull(),
  reason: text('reason').notNull(),
  status: text('status').notNull().default('requested'), // requested | approved | processed | rejected
  processedByUserId: integer('processed_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  processedAt: timestamp('processed_at'),
});

export const downloads = pgTable(
  'downloads',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    productId: integer('product_id')
      .references(() => products.id)
      .notNull(),
    orderId: integer('order_id').references(() => orders.id),
    downloadCount: integer('download_count').notNull().default(0),
    lastDownloadedAt: timestamp('last_downloaded_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('downloads_user_product_idx').on(table.userId, table.productId)],
);

export const referrals = pgTable('referrals', {
  id: serial('id').primaryKey(),
  referrerUserId: integer('referrer_user_id')
    .references(() => users.id)
    .notNull(),
  referredUserId: integer('referred_user_id')
    .references(() => users.id)
    .notNull()
    .unique(),
  status: text('status').notNull().default('signed_up'), // signed_up | qualified | rewarded
  rewardAmountXaf: integer('reward_amount_xaf').notNull().default(0),
  qualifyingOrderId: integer('qualifying_order_id').references(() => orders.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  rewardedAt: timestamp('rewarded_at'),
});

export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    productId: integer('product_id')
      .references(() => products.id)
      .notNull(),
    userId: integer('user_id')
      .references(() => users.id)
      .notNull(),
    orderId: integer('order_id')
      .references(() => orders.id)
      .notNull(),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull(),
    isVerifiedPurchase: boolean('is_verified_purchase').notNull().default(true),
    isVisible: boolean('is_visible').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('reviews_product_user_idx').on(table.productId, table.userId)],
);

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  consentAccepted: boolean('consent_accepted').notNull().default(true),
  consentText: text('consent_text').notNull().default(''),
  source: text('source').notNull().default('footer'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const siteSettings = pgTable('site_settings', {
  id: serial('id').primaryKey(),
  key: text('key').notNull().unique(),
  valueJson: text('value_json').notNull().default('{}'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const payoutTransfers = pgTable('payout_transfers', {
  id: serial('id').primaryKey(),
  reference: text('reference').notNull().unique(),
  amountXaf: integer('amount_xaf').notNull(),
  destinationType: text('destination_type').notNull(), // mtn_momo | orange_money | bank
  destinationLabel: text('destination_label').notNull(),
  provider: text('provider').notNull(),
  status: text('status').notNull().default('recorded'), // recorded | processing | settled | failed
  notes: text('notes').notNull().default(''),
  createdByUserId: integer('created_by_user_id')
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const siteVisits = pgTable('site_visits', {
  id: serial('id').primaryKey(),
  visitorHash: text('visitor_hash').notNull(),
  path: text('path').notNull().default('/'),
  referrer: text('referrer').notNull().default(''),
  visitedAt: timestamp('visited_at').defaultNow().notNull(),
});

// Relations
export const categoriesRelations = relations(categories, ({ many }) => ({
  products: many(products),
}));

export const productsRelations = relations(products, ({ one, many }) => ({
  category: one(categories, {
    fields: [products.categoryId],
    references: [categories.id],
  }),
  reviews: many(reviews),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  user: one(users, {
    fields: [orders.userId],
    references: [users.id],
  }),
  items: many(orderItems),
  payments: many(payments),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, {
    fields: [orderItems.orderId],
    references: [orders.id],
  }),
  product: one(products, {
    fields: [orderItems.productId],
    references: [products.id],
  }),
}));
