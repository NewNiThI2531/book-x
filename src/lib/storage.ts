import * as OTPAuth from 'otpauth';
import QRCode from 'qrcode';
import {
  createDemoBills,
  createDemoEquipment,
  createDemoSubscriptions,
} from '../constants';
import type {
  Bill,
  BillInput,
  Equipment,
  EquipmentInput,
  MfaSetupPayload,
  Subscription,
  SubscriptionInput,
} from '../types';
import { hashPasswordClient, verifyPasswordClient } from './crypto';

const KEYS = {
  AUTH_HASH: 'bookx_demo_auth_hash',
  TOTP_SECRET: 'bookx_demo_totp_secret',
  TOTP_PENDING_SECRET: 'bookx_demo_totp_pending',
  BACKUP_CODES: 'bookx_demo_backup_codes',
  SESSION: 'bookx_demo_session',
  MFA_PENDING: 'bookx_demo_mfa_pending',
  EQUIPMENT: 'bookx_demo_equipment_v1',
  SUBSCRIPTIONS: 'bookx_demo_subscriptions_v1',
  BILLS: 'bookx_demo_bills_v3',
} as const;

const BACKUP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function randomBackupCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += BACKUP_ALPHABET[bytes[i] % BACKUP_ALPHABET.length];
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export function demoHasPassword(): boolean {
  return Boolean(localStorage.getItem(KEYS.AUTH_HASH));
}

export function demoHasMfa(): boolean {
  return Boolean(localStorage.getItem(KEYS.TOTP_SECRET));
}

export function demoIsAuthenticated(): boolean {
  return sessionStorage.getItem(KEYS.SESSION) === '1' && demoHasPassword() && demoHasMfa();
}

export function demoIsMfaPending(): boolean {
  return sessionStorage.getItem(KEYS.MFA_PENDING) === '1' && !demoIsAuthenticated();
}

export async function demoSetupPassword(password: string): Promise<{ needsMfaSetup: boolean }> {
  if (password.length < 8) {
    throw new Error('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
  }
  const hash = await hashPasswordClient(password);
  localStorage.setItem(KEYS.AUTH_HASH, hash);
  sessionStorage.setItem(KEYS.MFA_PENDING, '1');
  sessionStorage.removeItem(KEYS.SESSION);
  return { needsMfaSetup: !demoHasMfa() };
}

export async function demoLogin(password: string): Promise<{ needsMfaSetup: boolean }> {
  const stored = localStorage.getItem(KEYS.AUTH_HASH);
  if (!stored) {
    throw new Error('ยังไม่ได้ตั้งค่ารหัสผ่านเริ่มต้น');
  }
  const ok = await verifyPasswordClient(password, stored);
  if (!ok) {
    throw new Error('รหัสผ่านไม่ถูกต้อง');
  }
  sessionStorage.setItem(KEYS.MFA_PENDING, '1');
  sessionStorage.removeItem(KEYS.SESSION);
  return { needsMfaSetup: !demoHasMfa() };
}

export async function demoRequestMfaSetup(currentPassword?: string): Promise<MfaSetupPayload> {
  if (demoHasMfa()) {
    if (!demoIsAuthenticated()) {
      throw new Error('MFA เปิดใช้งานอยู่แล้ว กรุณายืนยันรหัส OTP');
    }
    const stored = localStorage.getItem(KEYS.AUTH_HASH);
    if (!currentPassword || !stored || !(await verifyPasswordClient(currentPassword, stored))) {
      throw new Error('รหัสผ่านปัจจุบันไม่ถูกต้อง');
    }
  }

  const secret = new OTPAuth.Secret({ size: 20 });
  const totp = new OTPAuth.TOTP({
    issuer: 'BookX (Demo)',
    label: 'BookX Ledger',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret,
  });
  const otpauthUri = totp.toString();
  const qrDataUrl = await QRCode.toDataURL(otpauthUri, {
    width: 220,
    margin: 2,
    color: { dark: '#121212', light: '#F5F5F7' },
  });

  sessionStorage.setItem(KEYS.TOTP_PENDING_SECRET, secret.base32);
  return {
    secret: secret.base32,
    otpauthUri,
    qrDataUrl,
  };
}

function verifyDemoTotp(secretBase32: string, rawCode: string): boolean {
  const cleaned = rawCode.replace(/\s|-/g, '');
  if (!/^\d{6}$/.test(cleaned)) return false;
  const totp = new OTPAuth.TOTP({
    issuer: 'BookX (Demo)',
    label: 'BookX Ledger',
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(secretBase32),
  });
  return totp.validate({ token: cleaned, window: 1 }) !== null;
}

export async function demoVerifyMfaSetup(code: string): Promise<{ backupCodes: string[] }> {
  const pendingSecret = sessionStorage.getItem(KEYS.TOTP_PENDING_SECRET);
  if (!pendingSecret) {
    throw new Error('เซสชันการตั้งค่า MFA หมดอายุ กรุณาสร้าง QR Code ใหม่');
  }
  if (!verifyDemoTotp(pendingSecret, code)) {
    throw new Error('รหัส OTP 6 หลักไม่ถูกต้อง กรุณาลองใหม่');
  }

  const plainCodes: string[] = [];
  const hashedCodes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const c = randomBackupCode();
    plainCodes.push(c);
    hashedCodes.push(await hashPasswordClient(c.replace(/-/g, '').toUpperCase()));
  }

  localStorage.setItem(KEYS.TOTP_SECRET, pendingSecret);
  localStorage.setItem(KEYS.BACKUP_CODES, JSON.stringify(hashedCodes));
  sessionStorage.removeItem(KEYS.TOTP_PENDING_SECRET);
  sessionStorage.removeItem(KEYS.MFA_PENDING);
  sessionStorage.setItem(KEYS.SESSION, '1');

  return { backupCodes: plainCodes };
}

export async function demoVerifyMfaChallenge(
  code: string,
  useBackupCode = false
): Promise<{ remainingBackupCodes?: number }> {
  const secret = localStorage.getItem(KEYS.TOTP_SECRET);
  if (!secret) {
    throw new Error('ยังไม่ได้ตั้งค่า MFA TOTP');
  }

  if (useBackupCode) {
    const normalized = code.replace(/[\s-]/g, '').toUpperCase();
    const raw = localStorage.getItem(KEYS.BACKUP_CODES);
    const hashes: string[] = raw ? JSON.parse(raw) : [];
    for (let i = 0; i < hashes.length; i++) {
      if (await verifyPasswordClient(normalized, hashes[i])) {
        const remaining = [...hashes.slice(0, i), ...hashes.slice(i + 1)];
        localStorage.setItem(KEYS.BACKUP_CODES, JSON.stringify(remaining));
        sessionStorage.removeItem(KEYS.MFA_PENDING);
        sessionStorage.setItem(KEYS.SESSION, '1');
        return { remainingBackupCodes: remaining.length };
      }
    }
    throw new Error('รหัสกู้คืน (Backup Code) ไม่ถูกต้องหรือถูกใช้ไปแล้ว');
  }

  if (!verifyDemoTotp(secret, code)) {
    throw new Error('รหัส OTP 6 หลักไม่ถูกต้อง');
  }

  sessionStorage.removeItem(KEYS.MFA_PENDING);
  sessionStorage.setItem(KEYS.SESSION, '1');
  return {};
}

export function demoLogout(): void {
  sessionStorage.removeItem(KEYS.SESSION);
  sessionStorage.removeItem(KEYS.MFA_PENDING);
  sessionStorage.removeItem(KEYS.TOTP_PENDING_SECRET);
}

export async function demoChangePassword(oldPassword: string, newPassword: string): Promise<void> {
  if (newPassword.length < 8) {
    throw new Error('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร');
  }
  const stored = localStorage.getItem(KEYS.AUTH_HASH);
  if (!stored) {
    throw new Error('ไม่พบข้อมูลรหัสผ่าน');
  }
  const ok = await verifyPasswordClient(oldPassword, stored);
  if (!ok) {
    throw new Error('รหัสผ่านเดิมไม่ถูกต้อง');
  }
  const freshHash = await hashPasswordClient(newPassword);
  localStorage.setItem(KEYS.AUTH_HASH, freshHash);
}

// --- Equipment Demo CRUD ---
export function demoListEquipment(): Equipment[] {
  const raw = localStorage.getItem(KEYS.EQUIPMENT);
  if (!raw) {
    const seed = createDemoEquipment();
    localStorage.setItem(KEYS.EQUIPMENT, JSON.stringify(seed));
    return seed;
  }
  try {
    const parsed = JSON.parse(raw) as Equipment[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function demoCreateEquipment(input: EquipmentInput): Equipment {
  const list = demoListEquipment();
  const now = new Date().toISOString();
  const item: Equipment = { ...input, id: crypto.randomUUID(), createdAt: now, updatedAt: now };
  localStorage.setItem(KEYS.EQUIPMENT, JSON.stringify([item, ...list]));
  return item;
}

export function demoUpdateEquipment(id: string, input: EquipmentInput): Equipment {
  const list = demoListEquipment();
  const now = new Date().toISOString();
  let updated: Equipment | null = null;
  const next = list.map((item) => {
    if (item.id !== id) return item;
    updated = { ...item, ...input, id: item.id, updatedAt: now };
    return updated;
  });
  if (!updated) throw new Error('ไม่พบอุปกรณ์ที่ต้องการแก้ไข');
  localStorage.setItem(KEYS.EQUIPMENT, JSON.stringify(next));
  return updated;
}

export function demoDeleteEquipment(id: string): void {
  const list = demoListEquipment();
  localStorage.setItem(KEYS.EQUIPMENT, JSON.stringify(list.filter((item) => item.id !== id)));
}

// --- Subscriptions Demo CRUD ---
export function demoListSubscriptions(): Subscription[] {
  const raw = localStorage.getItem(KEYS.SUBSCRIPTIONS);
  if (!raw) {
    const seed = createDemoSubscriptions();
    localStorage.setItem(KEYS.SUBSCRIPTIONS, JSON.stringify(seed));
    return seed;
  }
  try {
    const parsed = JSON.parse(raw) as Subscription[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function demoCreateSubscription(input: SubscriptionInput): Subscription {
  const list = demoListSubscriptions();
  const now = new Date().toISOString();
  const item: Subscription = {
    ...input,
    nextBillingDate: input.billingCycle === 'รายครั้ง' ? '' : input.nextBillingDate,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
  localStorage.setItem(KEYS.SUBSCRIPTIONS, JSON.stringify([item, ...list]));
  return item;
}

export function demoUpdateSubscription(id: string, input: SubscriptionInput): Subscription {
  const list = demoListSubscriptions();
  const now = new Date().toISOString();
  let updated: Subscription | null = null;
  const next = list.map((item) => {
    if (item.id !== id) return item;
    updated = {
      ...item,
      ...input,
      nextBillingDate: input.billingCycle === 'รายครั้ง' ? '' : input.nextBillingDate,
      id: item.id,
      updatedAt: now,
    };
    return updated;
  });
  if (!updated) throw new Error('ไม่พบรายการ Subscription ที่ต้องการแก้ไข');
  localStorage.setItem(KEYS.SUBSCRIPTIONS, JSON.stringify(next));
  return updated;
}

export function demoDeleteSubscription(id: string): void {
  const list = demoListSubscriptions();
  localStorage.setItem(KEYS.SUBSCRIPTIONS, JSON.stringify(list.filter((item) => item.id !== id)));
}

// --- Bills Demo CRUD ---
export function demoListBills(): Bill[] {
  const raw = localStorage.getItem(KEYS.BILLS);
  if (!raw) {
    const seed = createDemoBills();
    localStorage.setItem(KEYS.BILLS, JSON.stringify(seed));
    return seed;
  }
  try {
    const parsed = JSON.parse(raw) as Bill[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function demoCreateBill(input: BillInput): Bill {
  const list = demoListBills();
  const now = new Date().toISOString();
  const splitsSum = input.splits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
  const item: Bill = {
    ...input,
    totalAmount: input.totalAmount > 0 ? input.totalAmount : splitsSum,
    id: crypto.randomUUID(),
    createdAt: now,
    updatedAt: now,
  };
  localStorage.setItem(KEYS.BILLS, JSON.stringify([item, ...list]));
  return item;
}

export function demoUpdateBill(id: string, input: BillInput): Bill {
  const list = demoListBills();
  const now = new Date().toISOString();
  const splitsSum = input.splits.reduce((s, sp) => s + (Number(sp.amount) || 0), 0);
  let updated: Bill | null = null;
  const next = list.map((item) => {
    if (item.id !== id) return item;
    updated = {
      ...item,
      ...input,
      totalAmount: input.totalAmount > 0 ? input.totalAmount : splitsSum,
      id: item.id,
      updatedAt: now,
    };
    return updated;
  });
  if (!updated) throw new Error('ไม่พบรายการบิลที่ต้องการแก้ไข');
  localStorage.setItem(KEYS.BILLS, JSON.stringify(next));
  return updated;
}

export function demoDeleteBill(id: string): void {
  const list = demoListBills();
  localStorage.setItem(KEYS.BILLS, JSON.stringify(list.filter((item) => item.id !== id)));
}
