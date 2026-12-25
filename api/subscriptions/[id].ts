import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../_lib/db.js';
import { requireUserAuth } from '../_lib/auth.js';
import {
  sanitizeDateString,
  sanitizeNonNegativeNumber,
  sanitizeText,
  sanitizeUrl,
} from '../_lib/validation.js';

function mapSubscriptionRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    billingCycle: String(row.billing_cycle ?? 'รายเดือน'),
    price: Number(row.price ?? 0),
    nextBillingDate: row.next_billing_date ? String(row.next_billing_date) : '',
    paymentArrangement: String(row.payment_arrangement ?? 'จ่ายเอง'),
    status: String(row.status ?? 'ต่ออายุอยู่'),
    paymentMethod: String(row.payment_method ?? ''),
    accountEmail: String(row.account_email ?? ''),
    manageUrl: String(row.manage_url ?? ''),
    notes: String(row.notes ?? ''),
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const requiredPerm =
    req.method === 'GET'
      ? 'viewSubscriptions'
      : req.method === 'DELETE'
        ? 'deleteData'
        : 'editData';
  if (!(await requireUserAuth(req, res, requiredPerm))) return;

  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!id) {
    return res.status(400).json({ error: 'Missing subscription ID' });
  }

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const rows = await sql`SELECT * FROM subscriptions WHERE id = ${id} LIMIT 1`;
      if (rows.length === 0) {
        return res.status(404).json({ error: 'ไม่พบรายการ Subscription' });
      }
      return res.status(200).json({ item: mapSubscriptionRow(rows[0]) });
    }

    if (req.method === 'PUT') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = sanitizeText(body.name, 200);
      if (!name) {
        return res.status(400).json({ error: 'กรุณาระบุชื่อบริการ' });
      }

      const urlCheck = sanitizeUrl(body.manageUrl);
      if (!urlCheck.valid) {
        return res.status(400).json({ error: urlCheck.error });
      }

      const billingCycle = sanitizeText(body.billingCycle ?? 'รายเดือน', 40) || 'รายเดือน';
      const price = sanitizeNonNegativeNumber(body.price);
      const nextBillingDate =
        billingCycle === 'รายครั้ง' ? null : sanitizeDateString(body.nextBillingDate);
      const paymentArrangement = sanitizeText(body.paymentArrangement ?? 'จ่ายเอง', 60) || 'จ่ายเอง';
      const status = sanitizeText(body.status ?? 'ต่ออายุอยู่', 40) || 'ต่ออายุอยู่';
      const paymentMethod = sanitizeText(body.paymentMethod, 120);
      const accountEmail = sanitizeText(body.accountEmail, 200);
      const manageUrl = urlCheck.url;
      const notes = sanitizeText(body.notes, 5000);

      const rows = await sql`
        UPDATE subscriptions
        SET
          name = ${name},
          billing_cycle = ${billingCycle},
          price = ${price},
          next_billing_date = ${nextBillingDate},
          payment_arrangement = ${paymentArrangement},
          status = ${status},
          payment_method = ${paymentMethod},
          account_email = ${accountEmail},
          manage_url = ${manageUrl},
          notes = ${notes},
          updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;

      if (rows.length === 0) {
        return res.status(404).json({ error: 'ไม่พบรายการ Subscription ที่ต้องการแก้ไข' });
      }
      return res.status(200).json({ item: mapSubscriptionRow(rows[0]) });
    }

    if (req.method === 'DELETE') {
      const rows = await sql`DELETE FROM subscriptions WHERE id = ${id} RETURNING id`;
      if (rows.length === 0) {
        return res.status(404).json({ error: 'ไม่พบรายการ Subscription ที่ต้องการลบ' });
      }
      return res.status(200).json({ ok: true, id });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('Subscriptions [id] API error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการจัดการข้อมูล Subscription' });
  }
}
