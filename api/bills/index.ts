import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../_lib/db.js';
import { requireUserAuth } from '../_lib/auth.js';
import {
  sanitizeDateString,
  sanitizeNonNegativeNumber,
  sanitizeText,
  sanitizeYearMonth,
} from '../_lib/validation.js';

interface RawSplit {
  id?: unknown;
  person?: unknown;
  amount?: unknown;
  note?: unknown;
  settled?: unknown;
}

function sanitizeSplits(input: unknown) {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 100).map((entry: RawSplit) => ({
    id: entry?.id ? String(entry.id).slice(0, 64) : crypto.randomUUID(),
    person: sanitizeText(entry?.person ?? 'ตัวเอง', 40) || 'ตัวเอง',
    amount: sanitizeNonNegativeNumber(entry?.amount),
    note: sanitizeText(entry?.note, 300),
    settled: Boolean(entry?.settled),
  }));
}

function mapBillRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    title: String(row.title ?? ''),
    provider: String(row.provider ?? ''),
    billingMonth: String(row.billing_month ?? ''),
    cycleStartDate: row.cycle_start_date ? String(row.cycle_start_date) : '',
    statementDate: row.statement_date ? String(row.statement_date) : '',
    dueDate: row.due_date ? String(row.due_date) : '',
    totalAmount: Number(row.total_amount ?? 0),
    status: String(row.status ?? 'รอจ่าย'),
    splits: sanitizeSplits(row.splits),
    notes: String(row.notes ?? ''),
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  const requiredPerm = req.method === 'GET' ? 'viewBills' : 'createData';
  if (!(await requireUserAuth(req, res, requiredPerm))) return;

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT * FROM bills
        ORDER BY billing_month DESC, due_date ASC NULLS LAST, updated_at DESC
      `;
      return res.status(200).json({ items: rows.map(mapBillRow) });
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const title = sanitizeText(body.title, 200);
      if (!title) {
        return res.status(400).json({ error: 'กรุณาระบุชื่อบิล / รายการ' });
      }

      const id = crypto.randomUUID();
      const provider = sanitizeText(body.provider, 120);
      const billingMonth = sanitizeYearMonth(body.billingMonth);
      const cycleStartDate = sanitizeDateString(body.cycleStartDate);
      const statementDate = sanitizeDateString(body.statementDate);
      const dueDate = sanitizeDateString(body.dueDate);
      const splits = sanitizeSplits(body.splits);
      const splitsSum = Math.round(splits.reduce((acc, s) => acc + s.amount, 0) * 100) / 100;
      const rawTotal = sanitizeNonNegativeNumber(body.totalAmount);
      const totalAmount = rawTotal > 0 ? rawTotal : splitsSum;
      const status = sanitizeText(body.status ?? 'รอจ่าย', 40) || 'รอจ่าย';
      const notes = sanitizeText(body.notes, 5000);

      const rows = await sql`
        INSERT INTO bills (
          id, title, provider, billing_month, cycle_start_date, statement_date, due_date,
          total_amount, status, splits, notes
        )
        VALUES (
          ${id}, ${title}, ${provider}, ${billingMonth}, ${cycleStartDate}, ${statementDate},
          ${dueDate}, ${totalAmount}, ${status}, ${JSON.stringify(splits)}::jsonb, ${notes}
        )
        RETURNING *
      `;

      return res.status(201).json({ item: mapBillRow(rows[0]) });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('Bills API error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการจัดการข้อมูลบิล' });
  }
}
