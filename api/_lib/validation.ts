import type { VercelRequest } from '@vercel/node';
import { ensureSchema, getSql } from './db.js';

export const MAX_PASSWORD_LENGTH = 128;

export function sanitizeText(value: unknown, maxLength: number): string {
  return String(value ?? '').trim().slice(0, maxLength);
}

export function sanitizeNonNegativeNumber(value: unknown, max = 1_000_000_000): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n * 100) / 100, max);
}

export function sanitizeDateString(value: unknown): string | null {
  if (!value) return null;
  const s = String(value).trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  return s;
}

export function sanitizeYearMonth(value: unknown): string {
  const s = String(value ?? '').trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  return s.slice(0, 10);
}

/**
 * Validates and sanitizes user-provided URLs to prevent javascript: / data:text/html XSS.
 * Returns { valid: true, url } or { valid: false, error }.
 */
export function sanitizeUrl(
  raw: unknown,
  options: { allowDataImage?: boolean; maxLength?: number } = {}
): { valid: boolean; url: string; error?: string } {
  const maxLength = options.maxLength ?? 2048;
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { valid: true, url: '' };

  if (options.allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=\s]+$/.test(trimmed)) {
    if (trimmed.length > 5_000_000) {
      return { valid: false, url: '', error: 'รูปภาพมีขนาดใหญ่เกินไป' };
    }
    return { valid: true, url: trimmed };
  }

  if (trimmed.length > maxLength) {
    return { valid: false, url: '', error: 'URL ยาวเกินกำหนด' };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, url: '', error: 'URL ต้องขึ้นต้นด้วย https:// หรือ http:// เท่านั้น' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, url: '', error: 'รูปแบบ URL ไม่ถูกต้อง' };
  }
}

export function getClientIp(req: VercelRequest): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim().slice(0, 64);
  }
  const realIp = req.headers['x-real-ip'];
  if (typeof realIp === 'string' && realIp.trim()) {
    return realIp.trim().slice(0, 64);
  }
  return 'unknown';
}

/**
 * Atomic Postgres-backed rate limiter for login & MFA brute-force protection.
 * Fails open only if DB is unreachable so legitimate users aren't locked out by transient errors.
 */
export async function checkRateLimit(
  key: string,
  maxAttempts: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      SELECT attempts, EXTRACT(EPOCH FROM (reset_at - NOW()))::int AS remaining
      FROM auth_rate_limits
      WHERE key = ${key}
      LIMIT 1
    `;
    if (rows.length > 0) {
      const remaining = Number(rows[0].remaining ?? 0);
      const attempts = Number(rows[0].attempts ?? 0);
      if (remaining > 0 && attempts >= maxAttempts) {
        return { allowed: false, retryAfterSeconds: Math.max(remaining, 1) };
      }
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch {
    return { allowed: true, retryAfterSeconds: 0 };
  }
}

export async function recordFailedAttempt(
  key: string,
  windowSeconds: number
): Promise<number> {
  try {
    await ensureSchema();
    const sql = getSql();
    const rows = await sql`
      INSERT INTO auth_rate_limits (key, attempts, reset_at)
      VALUES (${key}, 1, NOW() + (${windowSeconds} * INTERVAL '1 second'))
      ON CONFLICT (key) DO UPDATE SET
        attempts = CASE
          WHEN auth_rate_limits.reset_at <= NOW() THEN 1
          ELSE auth_rate_limits.attempts + 1
        END,
        reset_at = CASE
          WHEN auth_rate_limits.reset_at <= NOW() THEN NOW() + (${windowSeconds} * INTERVAL '1 second')
          ELSE auth_rate_limits.reset_at
        END
      RETURNING attempts
    `;
    return Number(rows[0]?.attempts ?? 1);
  } catch {
    return 1;
  }
}

export async function clearRateLimit(key: string): Promise<void> {
  try {
    await ensureSchema();
    const sql = getSql();
    await sql`DELETE FROM auth_rate_limits WHERE key = ${key}`;
  } catch {
    // ignore cleanup failure
  }
}
