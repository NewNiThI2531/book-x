import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../_lib/auth.js';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!requireAuth(req, res)) return;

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

  const paramsToSign = `folder=${folder}&timestamp=${timestamp}`;
  const signature = crypto
    .createHash('sha1')
    .update(`${paramsToSign}${apiSecret}`)
    .digest('hex');

  return res.status(200).json({
    signature,
    timestamp,
    folder,
    cloudName,
    apiKey,
  });
}
