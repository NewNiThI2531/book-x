import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from '../_lib/db.js';
import { requireUserAuth } from '../_lib/auth.js';
import {
  sanitizeDateString,
  sanitizeNonNegativeNumber,
  sanitizeText,
  sanitizeUrl,
} from '../_lib/validation.js';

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

  if (req.method !== 'GET' && req.method !== 'PUT' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const requiredPerm =
    req.method === 'GET' ? 'viewEquipment' : req.method === 'DELETE' ? 'deleteData' : 'editData';
  if (!(await requireUserAuth(req, res, requiredPerm))) return;

  const id = Array.isArray(req.query.id) ? req.query.id[0] : req.query.id;
  if (!id) {
    return res.status(400).json({ error: 'Missing equipment ID' });
  }

  try {
    await ensureSchema();
    const sql = getSql();

    if (req.method === 'GET') {
      const rows = await sql`SELECT * FROM equipment WHERE id = ${id} LIMIT 1`;
      if (rows.length === 0) {
        return res.status(404).json({ error: 'ไม่พบอุปกรณ์ที่ต้องการ' });
      }
      return res.status(200).json({ item: mapEquipmentRow(rows[0]) });
    }

    if (req.method === 'PUT') {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const name = sanitizeText(body.name, 200);
      if (!name) {
        return res.status(400).json({ error: 'กรุณาระบุชื่ออุปกรณ์' });
      }

      const imageCheck = sanitizeUrl(body.imageUrl, { allowDataImage: true });
      if (!imageCheck.valid) {
        return res.status(400).json({ error: imageCheck.error });
      }

      const brand = sanitizeText(body.brand, 120);
      const category = sanitizeText(body.category ?? 'อื่นๆ', 80) || 'อื่นๆ';
      const ownerType = sanitizeText(body.ownerType ?? 'ของตัวเอง', 60) || 'ของตัวเอง';
      const status = sanitizeText(body.status ?? 'ใช้งานอยู่', 60) || 'ใช้งานอยู่';
      const serialNumber = sanitizeText(body.serialNumber, 120);
      const purchaseDate = sanitizeDateString(body.purchaseDate);
      const warrantyExpiry = sanitizeDateString(body.warrantyExpiry);
      const price = sanitizeNonNegativeNumber(body.price);
      const location = sanitizeText(body.location, 200);
      const tags = Array.isArray(body.tags)
        ? body.tags.slice(0, 30).map((t) => sanitizeText(t, 60)).filter(Boolean)
        : [];
      const imageUrl = imageCheck.url;
      const notes = sanitizeText(body.notes, 5000);

      const rows = await sql`
        UPDATE equipment
        SET
          name = ${name},
          brand = ${brand},
          category = ${category},
          owner_type = ${ownerType},
          status = ${status},
          serial_number = ${serialNumber},
          purchase_date = ${purchaseDate},
          warranty_expiry = ${warrantyExpiry},
          price = ${price},
          location = ${location},
          tags = ${JSON.stringify(tags)}::jsonb,
          image_url = ${imageUrl},
          notes = ${notes},
          updated_at = NOW()
        WHERE id = ${id}
        RETURNING *
      `;

      if (rows.length === 0) {
        return res.status(404).json({ error: 'ไม่พบอุปกรณ์ที่ต้องการแก้ไข' });
      }
      return res.status(200).json({ item: mapEquipmentRow(rows[0]) });
    }

    if (req.method === 'DELETE') {
      const rows = await sql`DELETE FROM equipment WHERE id = ${id} RETURNING id`;
      if (rows.length === 0) {
        return res.status(404).json({ error: 'ไม่พบอุปกรณ์ที่ต้องการลบ' });
      }
      return res.status(200).json({ ok: true, id });
    }

    return res.status(405).json({ error: 'Method Not Allowed' });
  } catch (err) {
    console.error('Equipment [id] API error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการจัดการข้อมูลอุปกรณ์' });
  }
}
