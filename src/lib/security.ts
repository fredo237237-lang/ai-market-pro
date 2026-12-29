import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';

const FALLBACK_SIGNING_SECRET = crypto.randomBytes(32).toString('hex');

export function getDownloadSigningSecret(): string {
  const configured = process.env['DOWNLOAD_SIGNING_SECRET'];
  return configured && configured.length >= 16 ? configured : FALLBACK_SIGNING_SECRET;
}

export function createDownloadToken(payload: {
  userId: number;
  productId: number;
  exp: number;
}): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getDownloadSigningSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${signature}`;
}

export function verifyDownloadToken(token: string): {
  userId: number;
  productId: number;
  exp: number;
} | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, signature] = parts;
  const expected = crypto
    .createHmac('sha256', getDownloadSigningSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (
      typeof parsed.userId !== 'number' ||
      typeof parsed.productId !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function generateReferralCode(seed: string): string {
  const hash = crypto.createHash('sha256').update(`${seed}-${Date.now()}-${Math.random()}`).digest('hex');
  return `DMP${hash.slice(0, 6).toUpperCase()}`;
}

export function generateOrderNumber(): string {
  const datePart = new Date().toISOString().slice(2, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `DMP-${datePart}-${randPart}`;
}

export function generatePaymentReference(): string {
  const randPart = crypto.randomBytes(8).toString('hex').toUpperCase();
  return `TX-${Date.now()}-${randPart}`;
}

export function hashVisitorIdentifier(ip: string, userAgent: string): string {
  const day = new Date().toISOString().slice(0, 10);
  return crypto.createHash('sha256').update(`${ip}|${userAgent}|${day}`).digest('hex').slice(0, 24);
}

export function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sanitizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed;
    }
    return '';
  } catch {
    return '';
  }
}

// Simple in-memory sliding-window rate limiter per IP + bucket
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  bucket: string;
}) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.bucket}:${ip}`;
    const now = Date.now();
    const existing = rateBuckets.get(key);

    if (!existing || now > existing.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    existing.count += 1;
    if (existing.count > options.max) {
      const retryAfter = Math.ceil((existing.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      res.status(429).json({
        error: 'Trop de requêtes. Veuillez patienter quelques instants avant de réessayer.',
      });
      return;
    }

    next();
  };
}
