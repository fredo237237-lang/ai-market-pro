import crypto from 'node:crypto';
import { timingSafeCompare } from './security.ts';

export type PaymentProvider = 'flutterwave' | 'cinetpay';
export type PaymentMethod = 'mtn_momo' | 'orange_money' | 'visa' | 'mastercard';

export interface PaymentGatewayStatus {
  provider: PaymentProvider;
  mode: 'live' | 'sandbox';
  configured: boolean;
  flutterwaveConfigured: boolean;
  cinetpayConfigured: boolean;
  methods: Array<{
    id: PaymentMethod;
    label: string;
    regionNote: string;
  }>;
  commissionRatePercent: number;
}

export function getPaymentProvider(): PaymentProvider {
  const raw = (process.env['PAYMENT_PROVIDER'] || 'flutterwave').trim().toLowerCase();
  return raw === 'cinetpay' ? 'cinetpay' : 'flutterwave';
}

export function getPaymentMode(): 'live' | 'sandbox' {
  const raw = (process.env['PAYMENT_MODE'] || 'sandbox').trim().toLowerCase();
  return raw === 'live' ? 'live' : 'sandbox';
}

export function isFlutterwaveConfigured(): boolean {
  return Boolean(process.env['FLUTTERWAVE_SECRET_KEY'] && process.env['FLUTTERWAVE_WEBHOOK_HASH']);
}

export function isCinetPayConfigured(): boolean {
  return Boolean(process.env['CINETPAY_API_KEY'] && process.env['CINETPAY_SITE_ID']);
}

export function getGatewayStatus(): PaymentGatewayStatus {
  const provider = getPaymentProvider();
  const mode = getPaymentMode();
  const flutterwaveConfigured = isFlutterwaveConfigured();
  const cinetpayConfigured = isCinetPayConfigured();
  const configured = provider === 'cinetpay' ? cinetpayConfigured : flutterwaveConfigured;

  return {
    provider,
    mode,
    configured,
    flutterwaveConfigured,
    cinetpayConfigured,
    commissionRatePercent: provider === 'cinetpay' ? 3.5 : 3.0,
    methods: [
      { id: 'mtn_momo', label: 'MTN Mobile Money', regionNote: 'Cameroun (XAF)' },
      { id: 'orange_money', label: 'Orange Money', regionNote: 'Cameroun (XAF)' },
      { id: 'visa', label: 'Visa', regionNote: 'International' },
      { id: 'mastercard', label: 'Mastercard', regionNote: 'International' },
    ],
  };
}

export function estimateCommissionXaf(amountXaf: number, method: string): number {
  const rate = method === 'mtn_momo' || method === 'orange_money' ? 0.025 : 0.035;
  return Math.round(amountXaf * rate);
}

export interface InitPaymentInput {
  txRef: string;
  amountXaf: number;
  currency: string;
  method: PaymentMethod;
  customerEmail: string;
  customerName: string;
  customerPhone: string;
  description: string;
  redirectUrl: string;
  notifyUrl: string;
}

export interface InitPaymentResult {
  mode: 'gateway' | 'sandbox';
  provider: PaymentProvider;
  checkoutUrl?: string;
  message: string;
  requiresSetup: boolean;
}

export async function initializePaymentSession(
  input: InitPaymentInput,
): Promise<InitPaymentResult> {
  const provider = getPaymentProvider();

  if (provider === 'flutterwave' && isFlutterwaveConfigured()) {
    const secretKey = process.env['FLUTTERWAVE_SECRET_KEY']!;
    const paymentOptions =
      input.method === 'mtn_momo' || input.method === 'orange_money'
        ? 'mobilemoneyfranco'
        : 'card';

    const response = await fetch('https://api.flutterwave.com/v3/payments', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        tx_ref: input.txRef,
        amount: input.amountXaf,
        currency: 'XAF',
        redirect_url: input.redirectUrl,
        payment_options: paymentOptions,
        customer: {
          email: input.customerEmail,
          phonenumber: input.customerPhone,
          name: input.customerName || 'Client Digital Market Pro',
        },
        customizations: {
          title: 'DIGITAL MARKET PRO',
          description: input.description,
        },
        meta: {
          method: input.method,
        },
      }),
    });

    const data = (await response.json()) as {
      status?: string;
      message?: string;
      data?: { link?: string };
    };
    if (!response.ok || data.status !== 'success' || !data.data?.link) {
      throw new Error(data.message || 'Échec d\'initialisation Flutterwave.');
    }

    return {
      mode: 'gateway',
      provider: 'flutterwave',
      checkoutUrl: data.data.link,
      message: 'Redirection vers la passerelle sécurisée Flutterwave.',
      requiresSetup: false,
    };
  }

  if (provider === 'cinetpay' && isCinetPayConfigured()) {
    const apiKey = process.env['CINETPAY_API_KEY']!;
    const siteId = process.env['CINETPAY_SITE_ID']!;
    const channels =
      input.method === 'mtn_momo' || input.method === 'orange_money'
        ? 'MOBILE_MONEY'
        : 'CREDIT_CARD';

    const response = await fetch('https://api-checkout.cinetpay.com/v2/payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        apikey: apiKey,
        site_id: siteId,
        transaction_id: input.txRef,
        amount: input.amountXaf,
        currency: 'XAF',
        description: input.description,
        notify_url: input.notifyUrl,
        return_url: input.redirectUrl,
        channels,
        lang: 'FR',
        customer_name: input.customerName || 'Client',
        customer_email: input.customerEmail,
        customer_phone_number: input.customerPhone,
      }),
    });

    const data = (await response.json()) as {
      code?: string;
      message?: string;
      data?: { payment_url?: string };
    };
    if (!response.ok || data.code !== '201' || !data.data?.payment_url) {
      throw new Error(data.message || 'Échec d\'initialisation CinetPay.');
    }

    return {
      mode: 'gateway',
      provider: 'cinetpay',
      checkoutUrl: data.data.payment_url,
      message: 'Redirection vers la passerelle sécurisée CinetPay.',
      requiresSetup: false,
    };
  }

  return {
    mode: 'sandbox',
    provider,
    requiresSetup: true,
    message:
      'Mode test local actif : configurez les clés API Flutterwave ou CinetPay dans vos variables d\'environnement pour activer les encaissements réels.',
  };
}

export interface VerifyPaymentResult {
  verified: boolean;
  providerTxId: string;
  amountXaf: number;
  currency: string;
  status: 'confirmed' | 'failed' | 'pending';
  rawPayload: unknown;
}

export async function verifyFlutterwaveTransaction(txRef: string): Promise<VerifyPaymentResult> {
  const secretKey = process.env['FLUTTERWAVE_SECRET_KEY'];
  if (!secretKey) {
    throw new Error('FLUTTERWAVE_SECRET_KEY non configuré.');
  }
  const url = `https://api.flutterwave.com/v3/transactions/verify_by_reference?tx_ref=${encodeURIComponent(txRef)}`;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${secretKey}` },
  });
  const json = (await response.json()) as {
    status?: string;
    data?: { id?: number | string; status?: string; amount?: number; currency?: string };
  };
  const d = json.data;
  const ok = response.ok && json.status === 'success' && d?.status === 'successful';
  const failed = d?.status === 'failed' || d?.status === 'cancelled';

  return {
    verified: ok,
    providerTxId: d?.id ? String(d.id) : '',
    amountXaf: Number(d?.amount ?? 0),
    currency: String(d?.currency ?? 'XAF'),
    status: ok ? 'confirmed' : failed ? 'failed' : 'pending',
    rawPayload: json,
  };
}

export async function verifyCinetPayTransaction(txRef: string): Promise<VerifyPaymentResult> {
  const apiKey = process.env['CINETPAY_API_KEY'];
  const siteId = process.env['CINETPAY_SITE_ID'];
  if (!apiKey || !siteId) {
    throw new Error('Clés CinetPay non configurées.');
  }
  const response = await fetch('https://api-checkout.cinetpay.com/v2/payment/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      apikey: apiKey,
      site_id: siteId,
      transaction_id: txRef,
    }),
  });
  const json = (await response.json()) as {
    code?: string;
    data?: { status?: string; amount?: string | number; currency?: string; operator_id?: string };
  };
  const statusStr = json.data?.status;
  const ok = json.code === '00' && statusStr === 'ACCEPTED';
  const failed = statusStr === 'REFUSED' || statusStr === 'CANCELLED';

  return {
    verified: ok,
    providerTxId: json.data?.operator_id ? String(json.data.operator_id) : '',
    amountXaf: Number(json.data?.amount ?? 0),
    currency: String(json.data?.currency ?? 'XAF'),
    status: ok ? 'confirmed' : failed ? 'failed' : 'pending',
    rawPayload: json,
  };
}

export function verifyFlutterwaveWebhookSignature(headerHash: string | undefined): boolean {
  const expected = process.env['FLUTTERWAVE_WEBHOOK_HASH'];
  if (!expected || !headerHash) return false;
  return timingSafeCompare(headerHash.trim(), expected.trim());
}

export function verifyCinetPayWebhookSignature(
  receivedToken: string | undefined,
  payloadString: string,
): boolean {
  const secretKey = process.env['CINETPAY_SECRET_KEY'];
  if (!secretKey || !receivedToken) return false;
  const computed = crypto.createHmac('sha256', secretKey).update(payloadString).digest('hex');
  return timingSafeCompare(receivedToken.trim().toLowerCase(), computed.toLowerCase());
}
