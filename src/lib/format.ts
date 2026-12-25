import type { Equipment, Subscription } from '../types';

export function roundSatang(amount: number): number {
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100) / 100;
}

export function formatBaht(amount: number, showDecimals = false): string {
  const safe = Number.isFinite(amount) ? roundSatang(amount) : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const hasCents = Math.abs(abs - Math.round(abs)) > 1e-6;
  return `${sign}฿${abs.toLocaleString('th-TH', {
    minimumFractionDigits: showDecimals || hasCents ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}

export function localDateStamp(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function formatThaiDate(isoDate: string): string {
  if (!isoDate) return '—';
  const parsed = parseLocalDate(isoDate);
  if (!parsed) return isoDate;
  return parsed.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
  });
}

export function formatShortDayMonth(isoDate: string): string {
  if (!isoDate) return '—';
  const parsed = parseLocalDate(isoDate);
  if (!parsed) return isoDate;
  return parsed.toLocaleDateString('th-TH', {
    day: 'numeric',
    month: 'short',
  });
}

export interface CardCyclePreset {
  key: string;
  label: string;
  defaultTitle: string;
  statementDay: number;
  dueDay: number;
  dueMonthOffset: 0 | 1;
  /** Optional: compute due date as exact N days after statementDate instead of fixed day */
  dueDaysAfterStatement?: number;
  ruleSummary: string;
}

export const CREDIT_CARD_PRESETS: CardCyclePreset[] = [
  {
    key: 'KTC (Krungthai Card)',
    label: 'KTC',
    defaultTitle: 'KTC Credit Card',
    statementDay: 17,
    dueDay: 1,
    dueMonthOffset: 1,
    dueDaysAfterStatement: 15,
    ruleSummary: 'ตัดรอบ 17 ทุกเดือน · จ่ายไม่เกิน 15 วันหลังตัดรอบ',
  },
  {
    key: 'Kasikornbank',
    label: 'Kasikornbank',
    defaultTitle: 'Kasikornbank Credit Card',
    statementDay: 10,
    dueDay: 25,
    dueMonthOffset: 0,
    ruleSummary: 'ตัดรอบ 10 ทุกเดือน · จ่ายไม่เกิน 25 เดือนนั้นๆ',
  },
  {
    key: 'TMBThanachart Bank (TTB)',
    label: 'TTB',
    defaultTitle: 'TMBThanachart Bank (TTB) Credit Card',
    statementDay: 20,
    dueDay: 8,
    dueMonthOffset: 1,
    ruleSummary: 'ตัดรอบ 20 ทุกเดือน · จ่ายไม่เกิน 8 เดือนถัดไป',
  },
  {
    key: 'Shopee SPayLater',
    label: 'SPayLater',
    defaultTitle: 'Shopee SPayLater',
    statementDay: 25,
    dueDay: 5,
    dueMonthOffset: 1,
    ruleSummary: 'ตัดรอบ 25 ทุกเดือน · จ่ายไม่เกิน 5 เดือนถัดไป',
  },
  {
    key: 'SEasyCash',
    label: 'SEasyCash',
    defaultTitle: 'SEasyCash',
    statementDay: 21,
    dueDay: 1,
    dueMonthOffset: 1,
    ruleSummary: 'ตัดรอบ 21 ทุกเดือน · จ่ายไม่เกิน 1 เดือนถัดไป',
  },
];

function toIsoDate(year: number, monthIndex0: number, day: number): string {
  const maxDay = new Date(year, monthIndex0 + 1, 0).getDate();
  const safeDay = Math.min(day, maxDay);
  const d = new Date(year, monthIndex0, safeDay);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/**
 * Compute cycleStartDate, statementDate, and dueDate from a card preset and YYYY-MM billing month.
 * Example: KTC + 2026-12 -> cycleStart: 2026-11-18, statement: 2026-12-17, due: 2027-01-01
 */
export function computeCardCycle(
  preset: CardCyclePreset,
  billingMonth: string
): { cycleStartDate: string; statementDate: string; dueDate: string } {
  const match = /^(\d{4})-(\d{2})$/.exec(billingMonth.trim());
  const now = new Date();
  const year = match ? Number(match[1]) : now.getFullYear();
  const monthIdx = match ? Number(match[2]) - 1 : now.getMonth();

  const prevMaxDay = new Date(year, monthIdx, 0).getDate();
  const prevStatement = new Date(year, monthIdx - 1, Math.min(preset.statementDay, prevMaxDay));
  prevStatement.setDate(prevStatement.getDate() + 1);
  const cycleStartDate = `${prevStatement.getFullYear()}-${String(prevStatement.getMonth() + 1).padStart(2, '0')}-${String(prevStatement.getDate()).padStart(2, '0')}`;

  const statementDate = toIsoDate(year, monthIdx, preset.statementDay);
  let dueDate: string;
  if (typeof preset.dueDaysAfterStatement === 'number') {
    const currMaxDay = new Date(year, monthIdx + 1, 0).getDate();
    const st = new Date(year, monthIdx, Math.min(preset.statementDay, currMaxDay));
    st.setDate(st.getDate() + preset.dueDaysAfterStatement);
    dueDate = `${st.getFullYear()}-${String(st.getMonth() + 1).padStart(2, '0')}-${String(st.getDate()).padStart(2, '0')}`;
  } else {
    dueDate = toIsoDate(year, monthIdx + preset.dueMonthOffset, preset.dueDay);
  }

  return { cycleStartDate, statementDate, dueDate };
}

export function currentYearMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function addMonths(yearMonth: string, offset: number): string {
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) return yearMonth;
  const d = new Date(Number(match[1]), Number(match[2]) - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function nextYearMonth(yearMonth: string): string {
  return addMonths(yearMonth, 1);
}

export const POST_CUTOFF_TAG = '[หลังตัดรอบ]';
const POST_CUTOFF_TAG_RE = /\[หลังตัดรอบ(?::(\d{4}-\d{2}))?\]/g;

/**
 * Extract the origin month (YYYY-MM) from a post-cutoff tag `[หลังตัดรอบ:YYYY-MM]`.
 * Legacy `[หลังตัดรอบ]` without a month returns `'legacy'`.
 */
export function getPostCutoffOriginMonth(notes: string | undefined | null): string | null {
  if (!notes) return null;
  const m = /\[หลังตัดรอบ(?::(\d{4}-\d{2}))?\]/.exec(notes);
  if (!m) return null;
  return m[1] ?? 'legacy';
}

export function hasPostCutoffTag(notes: string | undefined | null): boolean {
  return getPostCutoffOriginMonth(notes) !== null;
}

export function stripPostCutoffTag(notes: string | undefined | null): string {
  if (!notes) return '';
  return notes.replace(POST_CUTOFF_TAG_RE, '').replace(/\s{2,}/g, ' ').trim();
}

export function setPostCutoffOriginTag(
  notes: string | undefined | null,
  originMonth: string | null
): string {
  const clean = stripPostCutoffTag(notes);
  if (!originMonth) return clean;
  const tag = `[หลังตัดรอบ:${originMonth}]`;
  return clean ? `${tag} ${clean}` : tag;
}

/**
 * Effective statement month (YYYY-MM) for a bill:
 * If `statementDate` is set (e.g. 2027-01-17 for KTC 18 Dec - 17 Jan), that statement date's
 * YYYY-MM is the true statement cycle month — even if the bill was originally created in Dec.
 */
export function getEffectiveBillingMonth(bill: {
  billingMonth: string;
  statementDate?: string;
}): string {
  const st = bill.statementDate?.trim() ?? '';
  if (/^\d{4}-\d{2}-\d{2}/.test(st)) {
    return st.slice(0, 7);
  }
  return bill.billingMonth;
}

/**
 * Determine whether a bill should be treated as "post-cutoff (carried to next cycle)"
 * when viewing `selectedMonth`.
 */
export function isBillAfterCutoff(
  bill: {
    billingMonth: string;
    statementDate?: string;
    notes?: string;
  },
  selectedMonth: string
): boolean {
  if (selectedMonth === 'ทั้งหมด') return false;
  const effectiveMonth = getEffectiveBillingMonth(bill);

  // Saved under selectedMonth, but its statementDate falls in a later month (e.g. 18 Dec - 17 Jan)
  if (bill.billingMonth === selectedMonth && effectiveMonth > selectedMonth) {
    return true;
  }

  const origin = getPostCutoffOriginMonth(bill.notes);
  if (!origin) return false;
  if (origin === 'legacy') {
    return effectiveMonth === selectedMonth;
  }
  return origin === selectedMonth && effectiveMonth !== selectedMonth;
}

/**
 * Whether a bill belongs in the `selectedMonth` view (either in-cycle for `selectedMonth`
 * OR deferred post-cutoff from `selectedMonth` into the next month).
 */
export function isBillVisibleInMonth(
  bill: {
    billingMonth: string;
    statementDate?: string;
    notes?: string;
  },
  selectedMonth: string
): boolean {
  if (selectedMonth === 'ทั้งหมด') return true;
  const effectiveMonth = getEffectiveBillingMonth(bill);
  if (effectiveMonth === selectedMonth) return true;
  return isBillAfterCutoff(bill, selectedMonth);
}

export function formatThaiMonth(yearMonth: string): string {
  if (!yearMonth) return 'ไม่ระบุเดือน';
  const match = /^(\d{4})-(\d{2})$/.exec(yearMonth.trim());
  if (!match) return yearMonth;
  const d = new Date(Number(match[1]), Number(match[2]) - 1, 1);
  return d.toLocaleDateString('th-TH', { month: 'long', year: 'numeric' });
}

export function parseLocalDate(isoDate: string): Date | null {
  if (!isoDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!match) {
    const d = new Date(isoDate);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

export function daysUntil(isoDate: string): number | null {
  const target = parseLocalDate(isoDate);
  if (!target) return null;
  const now = new Date();
  const targetUtc = Date.UTC(target.getFullYear(), target.getMonth(), target.getDate());
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetUtc - todayUtc) / (1000 * 60 * 60 * 24));
}

export interface WarrantySummary {
  label: string;
  tone: 'neutral' | 'ok' | 'warning' | 'expired';
  daysLeft: number | null;
}

export function getWarrantySummary(warrantyExpiry: string): WarrantySummary {
  if (!warrantyExpiry) {
    return { label: 'ไม่มีข้อมูลประกัน', tone: 'neutral', daysLeft: null };
  }
  const days = daysUntil(warrantyExpiry);
  if (days === null) {
    return { label: 'ไม่มีข้อมูลประกัน', tone: 'neutral', daysLeft: null };
  }
  if (days < 0) {
    return { label: 'หมดประกันแล้ว', tone: 'expired', daysLeft: days };
  }
  if (days === 0) {
    return { label: 'หมดประกันวันนี้', tone: 'warning', daysLeft: 0 };
  }
  if (days <= 30) {
    return { label: `เหลือ ${days} วัน`, tone: 'warning', daysLeft: days };
  }
  return { label: `ถึง ${formatThaiDate(warrantyExpiry)}`, tone: 'ok', daysLeft: days };
}

export function equipmentNeedsAttention(item: Equipment): boolean {
  if (item.status === 'ส่งซ่อม') return true;
  if (!item.warrantyExpiry) return false;
  const days = daysUntil(item.warrantyExpiry);
  return days !== null && days >= 0 && days <= 30;
}

export function subscriptionDueSoon(sub: Subscription): boolean {
  if (sub.status !== 'ต่ออายุอยู่' || sub.billingCycle === 'รายครั้ง' || !sub.nextBillingDate) {
    return false;
  }
  const days = daysUntil(sub.nextBillingDate);
  return days !== null && days >= 0 && days <= 7;
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) return '';
  return `https://${trimmed}`;
}

export function sanitizeSafeHref(raw: string | undefined | null): string | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;
  try {
    const normalized = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(normalized);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(roundSatang(value)) : '';
  }
  const raw = String(value);
  // Neutralize CSV / Excel formula injection (=, +, -, @, tab, CR)
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsv(filename: string, headers: string[], rows: unknown[][]): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
