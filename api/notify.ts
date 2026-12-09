import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from './_lib/db.js';
import { requireAuth } from './_lib/auth.js';

type AlertKind = 'credit_card' | 'shopee' | 'subscription';

interface NotifyItem {
  kind: AlertKind;
  name: string;
  subtitle: string;
  amount: number;
  dueDateIso: string;
  meta: Array<{ label: string; value: string; highlight?: boolean }>;
  multiSub: string;
}

const THAI_MONTHS_SHORT = [
  'ม.ค.',
  'ก.พ.',
  'มี.ค.',
  'เม.ย.',
  'พ.ค.',
  'มิ.ย.',
  'ก.ค.',
  'ส.ค.',
  'ก.ย.',
  'ต.ค.',
  'พ.ย.',
  'ธ.ค.',
];

function getBangkokToday(): Date {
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

function formatThaiFullDate(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!m) return isoDate;
  const yearBe = Number(m[1]) + 543;
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  return `${day} ${THAI_MONTHS_SHORT[monthIdx] ?? m[2]} ${yearBe}`;
}

function formatThaiShortDayMonth(isoDate: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!m) return isoDate;
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  return `${day} ${THAI_MONTHS_SHORT[monthIdx] ?? m[2]}`;
}

function classifyBillKind(provider: string, title: string): 'shopee' | 'credit_card' | null {
  const combined = `${provider} ${title}`.toLowerCase();
  if (
    combined.includes('shopee') ||
    combined.includes('spaylater') ||
    combined.includes('seasycash')
  ) {
    return 'shopee';
  }
  if (
    combined.includes('utilities') ||
    combined.includes('ค่าน้ำ') ||
    combined.includes('ค่าไฟ') ||
    combined.includes('ค่าเน็ต') ||
    combined.includes('ค่าโทรศัพท์')
  ) {
    return null;
  }
  if (
    combined.includes('ktc') ||
    combined.includes('krungthai') ||
    combined.includes('kasikorn') ||
    combined.includes('kbank') ||
    combined.includes('ttb') ||
    combined.includes('tmb') ||
    combined.includes('scb') ||
    combined.includes('siam commercial') ||
    combined.includes('bangkok bank') ||
    combined.includes('krungsri') ||
    combined.includes('ayudhya') ||
    combined.includes('uob') ||
    combined.includes('citi') ||
    combined.includes('aeon') ||
    combined.includes('first choice') ||
    combined.includes('credit') ||
    combined.includes('card') ||
    combined.includes('bank') ||
    combined.includes('บัตร')
  ) {
    return 'credit_card';
  }
  return null;
}

function buildTestEmptyFlex(appUrl: string) {
  return {
    type: 'flex',
    altText: 'BookX: ทดสอบการแจ้งเตือน LINE สำเร็จ',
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
            text: 'BOOKX · ทดสอบการแจ้งเตือน',
            weight: 'bold',
            size: 'xs',
            color: '#38BDF8',
          },
          {
            type: 'text',
            text: 'เชื่อมต่อ LINE Bot ปกติ',
            weight: 'bold',
            size: 'md',
            color: '#F5F5F7',
            margin: 'xs',
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        contents: [
          {
            type: 'text',
            text: 'พรุ่งนี้ยังไม่มีรายการ Subscription หรือบิลบัตรเครดิต / Shopee ที่ครบกำหนด',
            size: 'xs',
            color: '#D1D1D6',
            wrap: true,
          },
          {
            type: 'text',
            text: 'ระบบจะส่งแจ้งเตือนอัตโนมัติเฉพาะล่วงหน้า 1 วันตอน 08:00 น. เท่านั้น',
            size: 'xxs',
            color: '#8E8E93',
            wrap: true,
            margin: 'sm',
          },
        ],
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

function buildSingleItemFlex(item: NotifyItem, appUrl: string) {
  const accent =
    item.kind === 'subscription'
      ? '#A78BFA'
      : item.kind === 'shopee'
        ? '#FB923C'
        : '#34D399';

  const badgeText =
    item.kind === 'subscription'
      ? 'SUBSCRIPTION · ตัดรอบพรุ่งนี้'
      : item.kind === 'shopee'
        ? 'SHOPEE · จ่ายพรุ่งนี้'
        : 'บัตรเครดิต · จ่ายพรุ่งนี้';

  const ctaLabel =
    item.kind === 'subscription' ? 'เปิดหน้า Subscription' : 'เปิดหน้าบิลเพื่อกดจ่ายแล้ว';

  const metaContents = item.meta.map((m, idx) => ({
    type: 'box',
    layout: 'baseline',
    spacing: 'sm',
    margin: idx === 0 ? 'lg' : 'sm',
    contents: [
      {
        type: 'text',
        text: m.label,
        size: 'xs',
        color: '#8E8E93',
        flex: 2,
      },
      {
        type: 'text',
        text: m.value,
        size: 'xs',
        weight: 'bold',
        color: m.highlight ? '#FBBF24' : '#F5F5F7',
        align: 'end',
        flex: 3,
        wrap: true,
      },
    ],
  }));

  return {
    type: 'flex',
    altText: `BookX เตือนพรุ่งนี้: ${item.name} ${formatBaht(item.amount)}`,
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
        layout: 'horizontal',
        paddingAll: '14px',
        alignItems: 'center',
        contents: [
          {
            type: 'text',
            text: badgeText,
            weight: 'bold',
            size: 'xs',
            color: accent,
            flex: 1,
            wrap: true,
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#332B14',
            cornerRadius: 'sm',
            paddingStart: '8px',
            paddingEnd: '8px',
            paddingTop: '3px',
            paddingBottom: '3px',
            flex: 0,
            contents: [
              {
                type: 'text',
                text: 'พรุ่งนี้',
                size: 'xxs',
                weight: 'bold',
                color: '#FBBF24',
              },
            ],
          },
        ],
      },
      body: {
        type: 'box',
        layout: 'vertical',
        paddingAll: '16px',
        contents: [
          {
            type: 'text',
            text: item.subtitle,
            size: 'xs',
            color: '#98989D',
            wrap: true,
          },
          {
            type: 'text',
            text: item.name,
            weight: 'bold',
            size: 'lg',
            color: '#F5F5F7',
            margin: 'xs',
            wrap: true,
          },
          {
            type: 'box',
            layout: 'horizontal',
            alignItems: 'center',
            backgroundColor: '#121212',
            borderColor: '#2C2C2E',
            borderWidth: '1px',
            cornerRadius: 'lg',
            paddingAll: '14px',
            margin: 'md',
            contents: [
              {
                type: 'text',
                text: 'ยอดที่ต้องจ่าย',
                size: 'xs',
                color: '#8E8E93',
                flex: 1,
              },
              {
                type: 'text',
                text: formatBaht(item.amount),
                size: 'xxl',
                weight: 'bold',
                color: '#F5F5F7',
                align: 'end',
                flex: 0,
              },
            ],
          },
          ...metaContents,
        ],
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
              label: ctaLabel,
              uri: appUrl,
            },
          },
        ],
      },
    },
  };
}

function buildMultiItemsFlex(items: NotifyItem[], appUrl: string) {
  const totalAmount = items.reduce((sum, it) => sum + it.amount, 0);
  const shortDate = items[0]?.dueDateIso ? formatThaiShortDayMonth(items[0].dueDateIso) : 'พรุ่งนี้';

  const bodyContents: Record<string, unknown>[] = [];
  items.slice(0, 8).forEach((item, idx) => {
    if (idx > 0) {
      bodyContents.push({ type: 'separator', margin: 'md', color: '#2C2C2E' });
    }
    const dotColor =
      item.kind === 'subscription'
        ? '#A78BFA'
        : item.kind === 'shopee'
          ? '#FB923C'
          : '#34D399';

    bodyContents.push({
      type: 'box',
      layout: 'horizontal',
      spacing: 'sm',
      margin: idx === 0 ? 'none' : 'md',
      alignItems: 'center',
      contents: [
        {
          type: 'box',
          layout: 'vertical',
          flex: 1,
          contents: [
            {
              type: 'box',
              layout: 'horizontal',
              spacing: 'xs',
              alignItems: 'center',
              contents: [
                {
                  type: 'text',
                  text: '●',
                  size: 'xxs',
                  color: dotColor,
                  flex: 0,
                },
                {
                  type: 'text',
                  text: item.name,
                  size: 'xs',
                  weight: 'bold',
                  color: '#F5F5F7',
                  flex: 1,
                  wrap: true,
                },
              ],
            },
            {
              type: 'text',
              text: item.multiSub,
              size: 'xxs',
              color: '#8E8E93',
              margin: 'xs',
              wrap: true,
            },
          ],
        },
        {
          type: 'text',
          text: formatBaht(item.amount),
          size: 'xs',
          weight: 'bold',
          color: '#F5F5F7',
          align: 'end',
          flex: 0,
        },
      ],
    });
  });

  if (items.length > 8) {
    bodyContents.push({
      type: 'text',
      text: `และอีก ${items.length - 8} รายการ...`,
      size: 'xxs',
      color: '#8E8E93',
      margin: 'sm',
    });
  }

  bodyContents.push({ type: 'separator', margin: 'lg', color: '#2C2C2E' });
  bodyContents.push({
    type: 'box',
    layout: 'baseline',
    margin: 'md',
    contents: [
      {
        type: 'text',
        text: 'รวมยอดทั้งหมดพรุ่งนี้',
        size: 'xs',
        color: '#98989D',
        flex: 1,
      },
      {
        type: 'text',
        text: formatBaht(totalAmount),
        size: 'md',
        weight: 'bold',
        color: '#F5F5F7',
        align: 'end',
        flex: 0,
      },
    ],
  });

  return {
    type: 'flex',
    altText: `BookX เตือนพรุ่งนี้: ${items.length} รายการ รวม ${formatBaht(totalAmount)}`,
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
        layout: 'horizontal',
        paddingAll: '14px',
        alignItems: 'center',
        contents: [
          {
            type: 'box',
            layout: 'vertical',
            flex: 1,
            contents: [
              {
                type: 'text',
                text: 'BOOKX · ครบกำหนดพรุ่งนี้',
                weight: 'bold',
                size: 'xs',
                color: '#38BDF8',
              },
              {
                type: 'text',
                text: `พรุ่งนี้มี ${items.length} รายการพร้อมกัน`,
                weight: 'bold',
                size: 'sm',
                color: '#F5F5F7',
                margin: 'xs',
              },
            ],
          },
          {
            type: 'box',
            layout: 'vertical',
            backgroundColor: '#332B14',
            cornerRadius: 'sm',
            paddingStart: '8px',
            paddingEnd: '8px',
            paddingTop: '4px',
            paddingBottom: '4px',
            flex: 0,
            contents: [
              {
                type: 'text',
                text: shortDate,
                size: 'xxs',
                weight: 'bold',
                color: '#FBBF24',
              },
            ],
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
              label: `เปิด BookX เช็กทั้ง ${items.length} รายการ`,
              uri: appUrl,
            },
          },
        ],
      },
    },
  };
}

async function collectTomorrowAlerts(): Promise<NotifyItem[]> {
  await ensureSchema();
  const sql = getSql();

  const [billsRows, subRows] = await Promise.all([
    sql`SELECT title, provider, due_date, total_amount, splits FROM bills WHERE status = 'รอจ่าย'`,
    sql`SELECT name, billing_cycle, price, next_billing_date, payment_arrangement, payment_method FROM subscriptions WHERE status = 'ต่ออายุอยู่'`,
  ]);

  const items: NotifyItem[] = [];

  // 1. Credit Cards & Shopee bills due TOMORROW (days === 1)
  for (const row of billsRows) {
    const dueDateIso = row.due_date ? String(row.due_date) : '';
    const days = daysUntilBangkok(dueDateIso);
    if (days !== 1) continue;

    const provider = String(row.provider ?? '').trim();
    const title = String(row.title ?? 'บิล').trim() || 'บิล';
    const billKind = classifyBillKind(provider, title);
    if (!billKind) continue;

    const totalAmount = Number(row.total_amount ?? 0);
    const splits = Array.isArray(row.splits) ? (row.splits as Record<string, unknown>[]) : [];

    let selfAmount = 0;
    let pendingOthers = 0;
    for (const s of splits) {
      const person = String(s?.person ?? '');
      const amt = Number(s?.amount) || 0;
      if (person === 'ตัวเอง') {
        selfAmount += amt;
      } else if (!Boolean(s?.settled)) {
        pendingOthers += amt;
      }
    }

    const meta: Array<{ label: string; value: string; highlight?: boolean }> = [
      { label: 'จ่ายไม่เกินวันที่', value: `พรุ่งนี้ ${formatThaiFullDate(dueDateIso)}`, highlight: true },
    ];
    if (splits.length > 0 && selfAmount > 0) {
      meta.push({ label: 'ส่วนของตัวเอง', value: formatBaht(selfAmount) });
    }
    if (pendingOthers > 0) {
      meta.push({ label: 'รอเก็บจากคนอื่น', value: `${formatBaht(pendingOthers)} (ยังไม่โอน)`, highlight: true });
    }

    const multiSub =
      pendingOthers > 0
        ? `รอเก็บจากคนอื่น ${formatBaht(pendingOthers)}`
        : provider || (billKind === 'shopee' ? 'Shopee' : 'บัตรเครดิต');

    items.push({
      kind: billKind,
      name: title,
      subtitle: provider || (billKind === 'shopee' ? 'Shopee' : 'บัตรเครดิต'),
      amount: totalAmount,
      dueDateIso,
      meta,
      multiSub,
    });
  }

  // 2. Subscriptions renewing TOMORROW (days === 1)
  for (const row of subRows) {
    const cycle = String(row.billing_cycle ?? '');
    if (cycle === 'รายครั้ง') continue;

    const nextDateIso = row.next_billing_date ? String(row.next_billing_date) : '';
    const days = daysUntilBangkok(nextDateIso);
    if (days !== 1) continue;

    const name = String(row.name ?? 'Subscription').trim() || 'Subscription';
    const price = Number(row.price ?? 0);
    const arrangement = String(row.payment_arrangement ?? 'จ่ายเอง').trim() || 'จ่ายเอง';
    const method = String(row.payment_method ?? '').trim();

    const meta: Array<{ label: string; value: string; highlight?: boolean }> = [
      { label: 'วันตัดรอบ', value: `พรุ่งนี้ ${formatThaiFullDate(nextDateIso)}`, highlight: true },
      { label: 'รูปแบบการจ่าย', value: arrangement },
    ];
    if (method) {
      meta.push({ label: 'ช่องทางตัดเงิน', value: method });
    }

    items.push({
      kind: 'subscription',
      name,
      subtitle: `บริการ${cycle || 'รายเดือน'}ที่จะต่ออายุ`,
      amount: price,
      dueDateIso: nextDateIso,
      meta,
      multiSub: `${arrangement} · ${cycle || 'รายเดือน'}`,
    });
  }

  return items;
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
    const items = isDatabaseConfigured() ? await collectTomorrowAlerts() : [];
    const totalCount = items.length;

    // On scheduled daily Cron (or summary trigger), skip sending if nothing is due tomorrow
    if (!isTest && totalCount === 0) {
      return res.status(200).json({
        ok: true,
        sent: false,
        totalCount: 0,
        message: 'พรุ่งนี้ไม่มีรายการครบกำหนด (ไม่ส่งข้อความเพื่อประหยัดโควตา LINE)',
      });
    }

    const host = req.headers.host ? `https://${req.headers.host}` : 'https://book-x-omega.vercel.app';
    const appUrl = host.includes('localhost') ? 'https://book-x-omega.vercel.app' : host;

    const flexMsg =
      totalCount === 0
        ? buildTestEmptyFlex(appUrl)
        : totalCount === 1
          ? buildSingleItemFlex(items[0], appUrl)
          : buildMultiItemsFlex(items, appUrl);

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
      layout: totalCount === 0 ? 'test' : totalCount === 1 ? 'single' : 'multi',
      counts: {
        bills: items.filter((i) => i.kind !== 'subscription').length,
        subscriptions: items.filter((i) => i.kind === 'subscription').length,
      },
    });
  } catch (err) {
    console.error('Notify handler error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการส่งแจ้งเตือน LINE' });
  }
}
