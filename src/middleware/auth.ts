import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { generateReferralCode } from '../lib/security.ts';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string;
  country: string;
  role: string;
  emailVerified: boolean;
  referralCode: string;
  referredByUserId: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUser;
}

function getConfiguredAdminEmail(): string {
  return (process.env['ADMIN_EMAIL'] || 'fredo237237@gmail.com').trim().toLowerCase();
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = (decoded.email ?? '').trim().toLowerCase();
  const displayName = typeof decoded.name === 'string' ? decoded.name : '';
  const emailVerified = Boolean(decoded.email_verified);
  const shouldBeAdmin = email !== '' && email === getConfiguredAdminEmail() && emailVerified;

  try {
    const existingRows = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
    if (existingRows.length > 0) {
      const existing = existingRows[0];
      const nextRole = shouldBeAdmin ? 'admin' : existing.role;
      const [updated] = await db
        .update(users)
        .set({
          email: email || existing.email,
          emailVerified,
          fullName: existing.fullName || displayName,
          role: nextRole,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning();
      return updated;
    }

    const referralCode = generateReferralCode(decoded.uid);
    const [created] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email: email || `${decoded.uid}@account.local`,
        fullName: displayName,
        role: shouldBeAdmin ? 'admin' : 'customer',
        emailVerified,
        referralCode,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || `${decoded.uid}@account.local`,
          emailVerified,
          updatedAt: new Date(),
        },
      })
      .returning();

    return created;
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Impossible de synchroniser le compte utilisateur.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentification requise.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Jeton d\'authentification manquant.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.dbUser = await syncFirebaseUser(decoded);
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ error: 'Session expirée ou invalide. Veuillez vous reconnecter.' });
  }
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next();
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    next();
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    req.dbUser = await syncFirebaseUser(decoded);
  } catch {
    // Ignore invalid optional auth tokens
  }
  next();
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  await requireAuth(req, res, () => {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      res.status(403).json({ error: 'Accès réservé à l\'administrateur autorisé.' });
      return;
    }
    next();
  });
};
