import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireUserAuth } from '../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const user = await requireUserAuth(req, res);
  if (!user) return;
  if (!user.permissions.createData && !user.permissions.editData) {
    return res.status(403).json({ error: 'คุณไม่มีสิทธิ์อัปโหลดรูปภาพ (Forbidden)' });
  }

  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

  if (!cloudName || !apiKey || !apiSecret) {
    return res.status(503).json({
      error: 'Cloudinary ยังไม่ได้ตั้งค่าบนเซิร์ฟเวอร์',
      fallback: true,
    });
  }

  const timestamp = Math.floor(Date.now() / 1000);
  const folder = 'book-x';
  const allowedFormats = 'jpg,jpeg,png,webp,heic';

  // Cloudinary requires parameters sorted alphabetically before signing
  const paramsToSign = `allowed_formats=${allowedFormats}&folder=${folder}&timestamp=${timestamp}`;
  const signature = crypto
    .createHash('sha1')
    .update(`${paramsToSign}${apiSecret}`)
    .digest('hex');

  return res.status(200).json({
    signature,
    timestamp,
    folder,
    allowedFormats,
    cloudName,
    apiKey,
  });
}
