import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../_lib/db.js';
import { requireUserAuth } from '../_lib/auth.js';

function mapEquipmentRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    brand: String(row.brand ?? ''),
    category: String(row.category ?? 'อื่นๆ'),
    ownerType: String(row.owner_type ?? 'ของตัวเอง'),
    status: String(row.status ?? 'ใช้งานอยู่'),
    serialNumber: String(row.serial_number ?? ''),
    purchaseDate: row.purchase_date ? String(row.purchase_date) : '',
    warrantyExpiry: row.warranty_expiry ? String(row.warranty_expiry) : '',
    price: Number(row.price ?? 0),
    location: String(row.location ?? ''),
    tags: Array.isArray(row.tags) ? row.tags.map(String) : [],
    imageUrl: String(row.image_url ?? ''),
    notes: String(row.notes ?? ''),
    createdAt: row.created_at ? String(row.created_at) : new Date().toISOString(),
    updatedAt: row.updated_at ? String(row.updated_at) : new Date().toISOString(),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!isDatabaseConfigured()) {
    return res.status(503).json({ error: 'Database not configured (Demo Mode)' });
  }

  const requiredPerm = req.method === 'GET' ? 'viewEquipment' : 'createData';
  if (!(await requireUserAuth(req, res, requiredPerm))) return;

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const rows = await sql`
        SELECT * FROM equipment
        ORDER BY updated_at DESC, created_at DESC
      `;
      return res.status(200).json({ items: rows.map(mapEquipmentRow) });
    }

    if (req.method === 'POST') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = String(body.name ?? '').trim();
      if (!name) {
        return res.status(400).json({ error: 'กรุณาระบุชื่ออุปกรณ์' });
      }

      const id = crypto.randomUUID();
      const brand = String(body.brand ?? '').trim();
      const category = String(body.category ?? 'อื่นๆ').trim();
      const ownerType = String(body.ownerType ?? 'ของตัวเอง').trim();
      const status = String(body.status ?? 'ใช้งานอยู่').trim();
      const serialNumber = String(body.serialNumber ?? '').trim();
      const purchaseDate = body.purchaseDate ? String(body.purchaseDate).trim() : null;
      const warrantyExpiry = body.warrantyExpiry ? String(body.warrantyExpiry).trim() : null;
      const price = Number.isFinite(Number(body.price)) ? Number(body.price) : 0;
      const location = String(body.location ?? '').trim();
      const tags = Array.isArray(body.tags)
        ? body.tags.map((t) => String(t).trim()).filter(Boolean)
        : [];
      const imageUrl = String(body.imageUrl ?? '').trim();
      const notes = String(body.notes ?? '').trim();

      const rows = await sql`
        INSERT INTO equipment (
          id, name, brand, category, owner_type, status, serial_number,
          purchase_date, warranty_expiry, price, location, tags, image_url, notes
        )
        VALUES (
          ${id}, ${name}, ${brand}, ${category}, ${ownerType}, ${status}, ${serialNumber},
          ${purchaseDate}, ${warrantyExpiry}, ${price}, ${location}, ${JSON.stringify(tags)}::jsonb, ${imageUrl}, ${notes}
        )
        RETURNING *
      `;

      return res.status(201).json({ item: mapEquipmentRow(rows[0]) });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('Equipment API error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการจัดการข้อมูลอุปกรณ์' });
  }
}
