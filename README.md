# BookX (`book-x`)

An all-in-one personal & family ledger for tracking **gadgets**, **subscriptions**, and **monthly bills / split credit card expenses** in Thai UI, protected by **Password + MFA TOTP (RFC 6238)**.

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, `lucide-react`
- **Backend:** Vercel Serverless Functions (`/api/*.ts`) via `@vercel/node`
- **Database:** Neon Serverless Postgres (`@neondatabase/serverless`) with auto-initialized schema (`schema.sql` + `CREATE TABLE IF NOT EXISTS`) + graceful LocalStorage Demo Mode fallback
- **Image Upload:** Cloudinary signed upload via `/api/cloudinary/sign` (`CLOUDINARY_API_SECRET` strictly server-side) with local DataURL preview fallback in Demo Mode
- **Security & MFA:** Node `crypto` (`scrypt`, `timingSafeEqual`, `HMAC-SHA256`, `AES-256-GCM`), RFC 6238 TOTP (`otpauth` + `qrcode`), and Web Crypto API (`PBKDF2` + `SHA-256`) in Demo Mode

## Security Architecture

- **Two-Factor Access Gate:** Requires Password Login + 6-digit TOTP code (30s window, ±1 step tolerance) compatible with Google Authenticator, 1Password, and Authy.
- **At-Rest Protection:** Passwords hashed with `scrypt` + 16-byte random salt (`salt:hash`); TOTP secrets encrypted with `AES-256-GCM` (derived from `AUTH_SECRET`); one-time backup recovery codes hashed with `scrypt`.
- **Signed Sessions:** Full session issued only after both Password and MFA succeed, stored in an `HttpOnly`, `Secure`, `SameSite=Lax` HMAC-SHA256 signed cookie.
- **Zero Real Personal Data:** Demo Mode uses clearly fictional placeholder items only.

## Local Development

```bash
npm install
npm run dev
```

Without `DATABASE_URL` configured, BookX runs automatically in **Demo Mode** (LocalStorage + fictional seed data + full Password & TOTP flow).

To run with Vercel Serverless Functions + Neon Postgres:

```bash
cp .env.example .env.local
# Set DATABASE_URL, AUTH_SECRET, and optional INITIAL_APP_PASSWORD / CLOUDINARY_*
vercel dev
```

## Build & Typecheck

```bash
npm run build
```
