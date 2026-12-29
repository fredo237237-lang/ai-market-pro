export interface Category {
  id: number;
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}

export interface Product {
  id: number;
  categoryId: number;
  slug: string;
  title: string;
  shortDescription: string;
  description: string;
  productType: 'digital' | 'service' | 'bundle' | string;
  priceXaf: number;
  compareAtPriceXaf: number | null;
  priceEurCents: number;
  imageUrl: string;
  fileKey?: string;
  fileName: string;
  fileSizeLabel: string;
  minSubscriptionTier: string;
  isFeatured: boolean;
  isActive?: boolean;
  salesCount: number;
  categoryName: string;
  categorySlug?: string;
}

export interface SubscriptionPlan {
  id: number;
  code: 'BASIC' | 'PREMIUM' | 'BUSINESS' | string;
  name: string;
  tagline: string;
  monthlyPriceXaf: number;
  annualPriceXaf: number;
  monthlyPriceEurCents: number;
  annualPriceEurCents: number;
  features: string[];
  featuresJson?: string;
  isActive: boolean;
}

export interface CartItem {
  product: Product;
  quantity: number;
}

export interface UserProfile {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  country: string;
  role: 'customer' | 'admin' | string;
  emailVerified: boolean;
  referralCode: string;
  referredByUserId?: number | null;
  createdAt?: string;
}

export interface PaymentGatewayConfig {
  provider: 'flutterwave' | 'cinetpay';
  mode: 'live' | 'sandbox';
  configured: boolean;
  flutterwaveConfigured: boolean;
  cinetpayConfigured: boolean;
  methods: Array<{
    id: 'mtn_momo' | 'orange_money' | 'visa' | 'mastercard';
    label: string;
    regionNote: string;
  }>;
  commissionRatePercent: number;
}

export interface ReviewItem {
  id: number;
  rating: number;
  comment: string;
  isVerifiedPurchase: boolean;
  createdAt: string;
  authorName: string;
}

export type CurrencyCode = 'XAF' | 'EUR';
export type AppView = 'home' | 'catalog' | 'subscriptions' | 'referral' | 'account' | 'admin';
