import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from './_lib/db.js';
import { requireAuth } from './_lib/auth.js';

interface AlertLine {
  title: string;
  detail: string;
  urgent?: boolean;
}

function getBangkokToday(): Date {
  // Current date in Asia/Bangkok (UTC+7)
  const now = new Date();
  const bangkokMs = now.getTime() + 7 * 60 * 60 * 1000;
  const bkk = new Date(bangkokMs);
  return new Date(Date.UTC(bkk.getUTCFullYear(), bkk.getUTCMonth(), bkk.getUTCDate()));
}

function daysUntilBangkok(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(isoDate).trim());
  if (!m) return null;
  const targetUtc = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  const todayUtc = getBangkokToday();
  return Math.round((targetUtc.getTime() - todayUtc.getTime()) / (1000 * 60 * 60 * 24));
}

function formatBaht(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `฿${safe.toLocaleString('th-TH', { maximumFractionDigits: 2 })}`;
}

function formatDayLabel(days: number): string {
  if (days < 0) return `เลยกำหนด ${Math.abs(days)} วัน`;
  if (days === 0) return 'วันนี้';
  return `อีก ${days} วัน`;
}

function buildFlexMessage(params: {
  billAlerts: AlertLine[];
  subAlerts: AlertLine[];
  equipmentAlerts: AlertLine[];
  isTest: boolean;
  appUrl: string;
}) {
  const { billAlerts, subAlerts, equipmentAlerts, isTest, appUrl } = params;
  const totalCount = billAlerts.length + subAlerts.length + equipmentAlerts.length;

  const bodyContents: Record<string, unknown>[] = [];

  const pushSection = (heading: string, color: string, items: AlertLine[]) => {
    if (items.length === 0) return;
    if (bodyContents.length > 0) {
      bodyContents.push({ type: 'separator', margin: 'md', color: '#2C2C2E' });
    }
    bodyContents.push({
      type: 'text',
      text: heading,
      weight: 'bold',
      size: 'xs',
      color,
      margin: bodyContents.length === 0 ? 'none' : 'md',
    });
    for (const item of items.slice(0, 6)) {
      bodyContents.push({
        type: 'box',
        layout: 'baseline',
        spacing: 'sm',
        margin: 'sm',
        contents: [
          {
            type: 'text',
            text: item.title,
            size: 'xs',
            color: '#F5F5F7',
            flex: 3,
            wrap: true,
          },
          {
            type: 'text',
            text: item.detail,
            size: 'xs',
            color: item.urgent ? '#FBBF24' : '#98989D',
            align: 'end',
            flex: 2,
            wrap: true,
          },
        ],
      });
    }
    if (items.length > 6) {
      bodyContents.push({
        type: 'text',
        text: `และอีก ${items.length - 6} รายการ...`,
        size: 'xxs',
        color: '#8E8E93',
        margin: 'xs',
      });
    }
  };

  pushSection('บิล / บัตรเครดิตใกล้ครบกำหนด', '#34D399', billAlerts);
  pushSection('Subscription ใกล้ตัดรอบ (7 วัน)', '#A78BFA', subAlerts);
  pushSection('อุปกรณ์ต้องติดตาม / ประกันใกล้หมด', '#38BDF8', equipmentAlerts);

  if (totalCount === 0) {
    bodyContents.push({
      type: 'text',
      text: 'ทดสอบการแจ้งเตือนสำเร็จ! วันนี้ยังไม่มีรายการใกล้ครบกำหนดหรือต้องติดตามเพิ่มเติม',
      size: 'xs',
      color: '#D1D1D6',
      wrap: true,
    });
  }

  const altText =
    totalCount > 0
      ? `BookX แจ้งเตือน: มี ${totalCount} รายการใกล้ครบกำหนด`
      : 'BookX: ทดสอบการแจ้งเตือน LINE สำเร็จ';

  return {
    type: 'flex',
    altText,
    contents: {
      type: 'bubble',
      size: 'mega',
      styles: {
        header: { backgroundColor: '#16171C' },
        body: { backgroundColor: '#1C1C1E' },
        footer: { backgroundColor: '#16171C' },
      },
      header: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        contents: [
          {
            type: 'text',
            text: isTest ? 'BookX · ทดสอบแจ้งเตือน' : 'BookX · สรุปแจ้งเตือนประจำวัน',
            weight: 'bold',
            size: 'md',
            color: '#F5F5F7',
          },
          {
            type: 'text',
            text:
              totalCount > 0
                ? `พบ ${totalCount} รายการที่ควรตรวจสอบวันนี้`
                : 'ระบบเชื่อมต่อ LINE Notify Bot ปกติ',
            size: 'xs',
            color: '#98989D',
            margin: 'xs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        contents: bodyContents,
      },
      footer: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '12px',
        contents: [
          {
            type: 'button',
            style: 'primary',
            color: '#1E3A8A',
            height: 'sm',
            action: {
              type: 'uri',
              label: 'เปิด BookX',
              uri: appUrl,
            },
          },
        ],
      },
    },
  };
}

async function collectAlerts(): Promise<{
  billAlerts: AlertLine[];
  subAlerts: AlertLine[];
  equipmentAlerts: AlertLine[];
}> {
  await ensureSchema();
  const sql = getSql();

  const [billsRows, subRows, eqRows] = await Promise.all([
    sql`SELECT title, due_date, total_amount, status, splits FROM bills WHERE status = 'รอจ่าย'`,
    sql`SELECT name, billing_cycle, price, next_billing_date, status FROM subscriptions WHERE status = 'ต่ออายุอยู่'`,
    sql`SELECT name, status, warranty_expiry FROM equipment`,
  ]);

  const billAlerts: AlertLine[] = [];
  for (const row of billsRows) {
    const days = daysUntilBangkok(row.due_date ? String(row.due_date) : null);
    if (days !== null && days <= 5) {
      const splits = Array.isArray(row.splits) ? row.splits : [];
      const pendingOthers = splits.reduce((sum: number, s: Record<string, unknown>) => {
        if (String(s?.person ?? '') !== 'ตัวเอง' && !Boolean(s?.settled)) {
          return sum + (Number(s?.amount) || 0);
        }
        return sum;
      }, 0);
      const pendingNote = pendingOthers > 0 ? ` · ค้างโอน ${formatBaht(pendingOthers)}` : '';
      billAlerts.push({
        title: String(row.title ?? 'บิล'),
        detail: `${formatDayLabel(days)} (${formatBaht(Number(row.total_amount ?? 0))}${pendingNote})`,
        urgent: days <= 2,
      });
    }
  }

  const subAlerts: AlertLine[] = [];
  for (const row of subRows) {
    if (String(row.billing_cycle ?? '') === 'รายครั้ง') continue;
    const days = daysUntilBangkok(
      row.next_billing_date ? String(row.next_billing_date) : null
    );
    if (days !== null && days >= 0 && days <= 7) {
      subAlerts.push({
        title: String(row.name ?? 'Subscription'),
        detail: `${formatDayLabel(days)} · ${formatBaht(Number(row.price ?? 0))}`,
        urgent: days <= 2,
      });
    }
  }

  const equipmentAlerts: AlertLine[] = [];
  for (const row of eqRows) {
    const status = String(row.status ?? '');
    const days = daysUntilBangkok(
      row.warranty_expiry ? String(row.warranty_expiry) : null
    );
    if (status === 'ส่งซ่อม') {
      equipmentAlerts.push({
        title: String(row.name ?? 'อุปกรณ์'),
        detail: 'อยู่ระหว่างส่งซ่อม',
        urgent: true,
      });
    } else if (days !== null && days >= 0 && days <= 30) {
      equipmentAlerts.push({
        title: String(row.name ?? 'อุปกรณ์'),
        detail: `ประกันเหลือ ${days} วัน`,
        urgent: days <= 7,
      });
    }
  }

  return { billAlerts, subAlerts, equipmentAlerts };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN?.trim();
  const targetId = process.env.LINE_TARGET_ID?.trim();
  if (!token || !targetId) {
    return res.status(503).json({
      error: 'ยังไม่ได้ตั้งค่า LINE_CHANNEL_ACCESS_TOKEN หรือ LINE_TARGET_ID บนเซิร์ฟเวอร์',
    });
  }

  // Auth check: GET = Vercel Cron (CRON_SECRET), POST = Authenticated user session
  let isTest = false;
  if (req.method === 'GET') {
    const cronSecret = process.env.CRON_SECRET?.trim();
    if (cronSecret) {
      const authHeader = req.headers.authorization || '';
      if (authHeader !== `Bearer ${cronSecret}`) {
        return res.status(401).json({ error: 'Unauthorized Cron Request' });
      }
    }
  } else {
    if (!requireAuth(req, res)) return;
    const body = (req.body ?? {}) as { mode?: string };
    isTest = body.mode === 'test';
  }

  try {
    const alerts = isDatabaseConfigured()
      ? await collectAlerts()
      : { billAlerts: [], subAlerts: [], equipmentAlerts: [] };

    const totalCount =
      alerts.billAlerts.length + alerts.subAlerts.length + alerts.equipmentAlerts.length;

    // On scheduled daily Cron (not test), skip sending if there are 0 alerts to save free LINE quota
    if (!isTest && totalCount === 0) {
      return res.status(200).json({
        ok: true,
        sent: false,
        totalCount: 0,
        message: 'ไม่มีรายการใกล้ครบกำหนดในวันนี้ (ไม่ส่งข้อความเพื่อประหยัดโควตา LINE)',
      });
    }

    const host = req.headers.host ? `https://${req.headers.host}` : 'https://book-x-omega.vercel.app';
    const flexMsg = buildFlexMessage({
      ...alerts,
      isTest,
      appUrl: host.includes('localhost') ? 'https://book-x-omega.vercel.app' : host,
    });

    const lineRes = await fetch('https://api.line.me/v2/bot/message/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: targetId,
        messages: [flexMsg],
      }),
    });

    if (!lineRes.ok) {
      const errText = await lineRes.text().catch(() => '');
      console.error('LINE API push failed:', lineRes.status, errText);
      return res.status(502).json({
        error: `ส่งข้อความผ่าน LINE API ไม่สำเร็จ (${lineRes.status})`,
      });
    }

    return res.status(200).json({
      ok: true,
      sent: true,
      totalCount,
      counts: {
        bills: alerts.billAlerts.length,
        subscriptions: alerts.subAlerts.length,
        equipment: alerts.equipmentAlerts.length,
      },
    });
  } catch (err) {
    console.error('Notify handler error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการส่งแจ้งเตือน LINE' });
  }
}
