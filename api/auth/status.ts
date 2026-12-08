import type { VercelRequest, VercelResponse } from '@vercel/node';
import { isDatabaseConfigured } from '../_lib/db.js';
import {
  getOrSeedAuthRecord,
  isAuthGateEnabled,
  isMfaPending,
  isRequestAuthenticated,
} from '../_lib/auth.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  if (!isDatabaseConfigured()) {
    return res.status(200).json({
      mode: 'demo',
      authenticated: true,
      needsPasswordSetup: false,
      needsMfaSetup: false,
      mfaPending: false,
      cloudinaryConfigured: false,
    });
  }

  try {
    const cloudinaryConfigured = Boolean(
      process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
    );

    if (!isAuthGateEnabled()) {
      return res.status(200).json({
        mode: 'postgres',
        authenticated: true,
        needsPasswordSetup: false,
        needsMfaSetup: false,
        mfaPending: false,
        cloudinaryConfigured,
      });
    }

    const record = await getOrSeedAuthRecord();
    const authenticated = isRequestAuthenticated(req);
    const mfaPending = !authenticated && isMfaPending(req);

    return res.status(200).json({
      mode: 'postgres',
      authenticated,
      needsPasswordSetup: !record,
      needsMfaSetup: record ? !record.totpEnabled : true,
      mfaPending,
      cloudinaryConfigured,
    });
  } catch (err) {
    console.error('Auth status error:', err);
    return res.status(500).json({ error: 'ไม่สามารถตรวจสอบสถานะระบบได้' });
  }
}
