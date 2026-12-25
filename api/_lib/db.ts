import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

let cachedSql: NeonQueryFunction<false, false> | null = null;
let schemaReady = false;
let schemaPromise: Promise<void> | null = null;

export function isDatabaseConfigured(): boolean {
  return Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0);
}

export function getSql(): NeonQueryFunction<false, false> {
  if (!isDatabaseConfigured()) {
    throw new Error('DATABASE_URL is not configured');
  }
  if (!cachedSql) {
    cachedSql = neon(process.env.DATABASE_URL!);
  }
  return cachedSql;
}

export async function ensureSchema(): Promise<void> {
  if (schemaReady) return;
  if (schemaPromise) return schemaPromise;

  schemaPromise = (async () => {
    const sql = getSql();

    // Create all core tables in parallel to minimize cold-start round-trips
    await Promise.all([
      sql`
        CREATE TABLE IF NOT EXISTS app_auth (
          id TEXT PRIMARY KEY DEFAULT 'primary',
          password_hash TEXT NOT NULL,
          totp_secret_enc TEXT,
          totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          backup_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `,
      sql`
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'user',
          password_hash TEXT NOT NULL,
          is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
          totp_secret_enc TEXT,
          totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
          backup_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
          permissions JSONB NOT NULL DEFAULT '{}'::jsonb,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `,
      sql`
        CREATE TABLE IF NOT EXISTS equipment (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          brand TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL,
          owner_type TEXT NOT NULL,
          status TEXT NOT NULL,
          serial_number TEXT NOT NULL DEFAULT '',
          purchase_date TEXT,
          warranty_expiry TEXT,
          price DOUBLE PRECISION NOT NULL DEFAULT 0,
          location TEXT NOT NULL DEFAULT '',
          tags JSONB NOT NULL DEFAULT '[]'::jsonb,
          image_url TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `,
      sql`
        CREATE TABLE IF NOT EXISTS subscriptions (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          billing_cycle TEXT NOT NULL,
          price DOUBLE PRECISION NOT NULL DEFAULT 0,
          next_billing_date TEXT,
          payment_arrangement TEXT NOT NULL,
          status TEXT NOT NULL,
          payment_method TEXT NOT NULL DEFAULT '',
          account_email TEXT NOT NULL DEFAULT '',
          manage_url TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `,
      sql`
        CREATE TABLE IF NOT EXISTS bills (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          provider TEXT NOT NULL DEFAULT '',
          billing_month TEXT NOT NULL,
          cycle_start_date TEXT,
          statement_date TEXT,
          due_date TEXT,
          total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
          status TEXT NOT NULL,
          splits JSONB NOT NULL DEFAULT '[]'::jsonb,
          notes TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `,
      sql`
        CREATE TABLE IF NOT EXISTS auth_rate_limits (
          key TEXT PRIMARY KEY,
          attempts INT NOT NULL DEFAULT 0,
          reset_at TIMESTAMPTZ NOT NULL
        )
      `,
    ]);

    // Safe column/index migrations in parallel
    await Promise.all([
      sql`ALTER TABLE app_auth ADD COLUMN IF NOT EXISTS totp_secret_enc TEXT`,
      sql`ALTER TABLE app_auth ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT FALSE`,
      sql`ALTER TABLE app_auth ADD COLUMN IF NOT EXISTS backup_codes JSONB NOT NULL DEFAULT '[]'::jsonb`,
      sql`CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username))`,
      sql`ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INT NOT NULL DEFAULT 1`,
      sql`ALTER TABLE bills ADD COLUMN IF NOT EXISTS cycle_start_date TEXT`,
      sql`ALTER TABLE bills ADD COLUMN IF NOT EXISTS statement_date TEXT`,
    ]);

    schemaReady = true;
  })().catch((err) => {
    schemaPromise = null;
    throw err;
  });

  return schemaPromise;
}
