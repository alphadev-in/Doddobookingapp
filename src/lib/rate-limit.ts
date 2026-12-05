// Server-side per-IP rate limiting persisted in Firestore with an `expiresAt` TTL field.
import crypto from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { adminDb } from './firebase-admin';
import { BookingError } from './booking';

export function getClientIp(request: Request): string {
  const xff = request.headers.get('x-forwarded-for');
  if (xff) return xff.split(',')[0].trim();
  const realIp = request.headers.get('x-real-ip');
  if (realIp) return realIp.trim();
  return 'unknown';
}

/**
 * Enforce a sliding/fixed window rate limit per IP + scope in Firestore.
 * Documents include `expiresAt` (Firestore Timestamp) for automatic TTL cleanup.
 */
export async function enforceRateLimit(
  request: Request,
  scope: string,
  maxRequests: number,
  windowMs: number
): Promise<void> {
  const ip = getClientIp(request);
  const hash = crypto.createHash('sha256').update(`${scope}:${ip}`).digest('hex').slice(0, 32);
  const db = adminDb();
  const ref = db.collection('rate_limits').doc(hash);
  const now = Date.now();

  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const data = snap.data() as { count: number; resetAt: number } | undefined;

    if (!data || data.resetAt <= now) {
      tx.set(ref, {
        count: 1,
        resetAt: now + windowMs,
        expiresAt: Timestamp.fromMillis(now + windowMs + 60_000),
      });
      return;
    }

    if (data.count >= maxRequests) {
      throw new BookingError('VALIDATION', 'Too many requests. Please wait a moment and try again.', 429);
    }

    tx.update(ref, {
      count: data.count + 1,
      expiresAt: Timestamp.fromMillis(now + windowMs + 60_000),
    });
  });
}
