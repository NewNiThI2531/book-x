import type { VercelRequest, VercelResponse } from '@vercel/node';
import { clearAllAuthCookies } from '../_lib/auth.js';

export default function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  clearAllAuthCookies(req, res);
  return res.status(200).json({ ok: true });
}
