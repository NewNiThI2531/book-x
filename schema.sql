-- BookX (book-x) PostgreSQL Schema for Neon Serverless Postgres
-- Note: The backend also auto-initializes these tables via CREATE TABLE IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS app_auth (
  id TEXT PRIMARY KEY DEFAULT 'primary',
  password_hash TEXT NOT NULL,
  totp_secret_enc TEXT,
  totp_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  backup_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
);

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
);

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
);
