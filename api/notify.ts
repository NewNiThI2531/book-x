import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { ensureSchema, getSql, isDatabaseConfigured } from './_lib/db.js';
import { requireUserAuth } from './_lib/auth.js';

interface SubAlertItem {
  name: string;
  cycle: string;
  price: number;
  arrangement: string;
  method: string;
  dueDateIso: string;
}

interface ProviderBillGroup {
  provider: string;
  kind: 'credit_card' | 'shopee';
  itemCount: number;
  totalAmount: number;
  selfAmount: number;
  pendingOthers: number;
  cycleStartDate: string;
  statementDate: string;
  dueDateIso: string;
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
    combined.includes('seasycash') ||
    combined.includes('ช้อปปี้')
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
    combined.includes('กรุงไทย') ||
    combined.includes('kasikorn') ||
    combined.includes('kbank') ||
    combined.includes('กสิกร') ||
    combined.includes('ttb') ||
    combined.includes('tmb') ||
    combined.includes('ทีทีบี') ||
    combined.includes('ทหารไทย') ||
    combined.includes('scb') ||
    combined.includes('siam commercial') ||
    combined.includes('ไทยพาณิชย์') ||
    combined.includes('bangkok bank') ||
    combined.includes('กรุงเทพ') ||
    combined.includes('krungsri') ||
    combined.includes('ayudhya') ||
    combined.includes('กรุงศรี') ||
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
            text: 'บิลบัตรเครดิต/Shopee จะรวมยอดสรุปแยกตามธนาคารให้ (ไม่ส่งแจงทีละรายการย่อย) และ Subscription จะเตือนล่วงหน้า 1 วันตอน 08:00 น.',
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

/**
 * 1 dedicated summary Flex card per Bank / Shopee provider (summing all items due tomorrow for that provider).
 */
function buildProviderBillSummaryFlex(group: ProviderBillGroup, appUrl: string) {
  const isShopee = group.kind === 'shopee';
  const accent = isShopee ? '#FB923C' : '#34D399';
  const badgeText = isShopee ? 'SHOPEE · สรุปยอดจ่ายพรุ่งนี้' : 'บัตรเครดิต · สรุปยอดจ่ายพรุ่งนี้';

  const cycleText =
    group.cycleStartDate && group.statementDate
      ? `รอบ ${formatThaiShortDayMonth(group.cycleStartDate)} – ${formatThaiShortDayMonth(group.statementDate)} · ${group.itemCount} รายการ`
      : `สรุปยอดรวมทั้งหมด ${group.itemCount} รายการ`;

  const metaRows: Array<{ label: string; value: string; highlight?: boolean }> = [
    {
      label: 'จ่ายไม่เกินวันที่',
      value: `พรุ่งนี้ ${formatThaiFullDate(group.dueDateIso)}`,
      highlight: true,
    },
    { label: 'จำนวนรายการ', value: `${group.itemCount} รายการ` },
  ];

  if (group.selfAmount > 0) {
    metaRows.push({ label: 'ส่วนของตัวเอง', value: formatBaht(group.selfAmount) });
  }
  if (group.pendingOthers > 0) {
    metaRows.push({
      label: 'รอเก็บจากคนอื่น',
      value: `${formatBaht(group.pendingOthers)} (ยังไม่โอน)`,
      highlight: true,
    });
  }

  const metaContents = metaRows.map((m, idx) => ({
    type: 'box',
    layout: 'baseline',
    spacing: 'sm',
    margin: idx === 0 ? 'lg' : 'sm',
    contents: [
      { type: 'text', text: m.label, size: 'xs', color: '#8E8E93', flex: 2 },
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
    altText: `BookX สรุปยอดพรุ่งนี้ (${group.provider}): ${formatBaht(group.totalAmount)} (${group.itemCount} รายการ)`,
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
            text: cycleText,
            size: 'xs',
            color: '#98989D',
            wrap: true,
          },
          {
            type: 'text',
            text: group.provider,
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
                text: 'ยอดรวมที่ต้องจ่าย',
                size: 'xs',
                color: '#8E8E93',
                flex: 1,
              },
              {
                type: 'text',
                text: formatBaht(group.totalAmount),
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
              label: 'เปิดหน้าบิลเพื่อเช็กยอด',
              uri: appUrl,
            },
          },
        ],
      },
    },
  };
}

/**
 * Subscriptions due tomorrow: 1 item = Hero card, 2+ items = Combined 1-message list.
 */
function buildSubscriptionsFlex(subs: SubAlertItem[], appUrl: string) {
  if (subs.length === 1) {
    const sub = subs[0];
    const metaRows: Array<{ label: string; value: string; highlight?: boolean }> = [
      { label: 'วันตัดรอบ', value: `พรุ่งนี้ ${formatThaiFullDate(sub.dueDateIso)}`, highlight: true },
      { label: 'รูปแบบการจ่าย', value: sub.arrangement },
    ];
    if (sub.method) {
      metaRows.push({ label: 'ช่องทางตัดเงิน', value: sub.method });
    }

    return {
      type: 'flex',
      altText: `BookX Subscription ตัดรอบพรุ่งนี้: ${sub.name} ${formatBaht(sub.price)}`,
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
              text: 'SUBSCRIPTION · ตัดรอบพรุ่งนี้',
              weight: 'bold',
              size: 'xs',
              color: '#A78BFA',
              flex: 1,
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
                { type: 'text', text: 'พรุ่งนี้', size: 'xxs', weight: 'bold', color: '#FBBF24' },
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
              text: `บริการ${sub.cycle || 'รายเดือน'}ที่จะต่ออายุ`,
              size: 'xs',
              color: '#98989D',
            },
            {
              type: 'text',
              text: sub.name,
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
                { type: 'text', text: 'ยอดตัดรอบ', size: 'xs', color: '#8E8E93', flex: 1 },
                {
                  type: 'text',
                  text: formatBaht(sub.price),
                  size: 'xxl',
                  weight: 'bold',
                  color: '#F5F5F7',
                  align: 'end',
                  flex: 0,
                },
              ],
            },
            ...metaRows.map((m, idx) => ({
              type: 'box',
              layout: 'baseline',
              spacing: 'sm',
              margin: idx === 0 ? 'lg' : 'sm',
              contents: [
                { type: 'text', text: m.label, size: 'xs', color: '#8E8E93', flex: 2 },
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
            })),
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
              action: { type: 'uri', label: 'เปิดหน้า Subscription', uri: appUrl },
            },
          ],
        },
      },
    };
  }

  // 2+ Subscriptions due on the same day -> 1 combined message
  const totalAmount = subs.reduce((sum, s) => sum + s.price, 0);
  const shortDate = subs[0]?.dueDateIso ? formatThaiShortDayMonth(subs[0].dueDateIso) : 'พรุ่งนี้';
  const bodyContents: Record<string, unknown>[] = [];

  subs.slice(0, 8).forEach((sub, idx) => {
    if (idx > 0) {
      bodyContents.push({ type: 'separator', margin: 'md', color: '#2C2C2E' });
    }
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
              type: 'text',
              text: sub.name,
              size: 'xs',
              weight: 'bold',
              color: '#F5F5F7',
              wrap: true,
            },
            {
              type: 'text',
              text: `${sub.arrangement} · ${sub.cycle || 'รายเดือน'}`,
              size: 'xxs',
              color: '#8E8E93',
              margin: 'xs',
            },
          ],
        },
        {
          type: 'text',
          text: formatBaht(sub.price),
          size: 'xs',
          weight: 'bold',
          color: '#F5F5F7',
          align: 'end',
          flex: 0,
        },
      ],
    });
  });

  if (subs.length > 8) {
    bodyContents.push({
      type: 'text',
      text: `และอีก ${subs.length - 8} บริการ...`,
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
      { type: 'text', text: 'รวม Subscription พรุ่งนี้', size: 'xs', color: '#98989D', flex: 1 },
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
    altText: `BookX Subscription ตัดรอบพรุ่งนี้ ${subs.length} รายการ รวม ${formatBaht(totalAmount)}`,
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
                text: 'SUBSCRIPTION · ตัดรอบพรุ่งนี้',
                weight: 'bold',
                size: 'xs',
                color: '#A78BFA',
              },
              {
                type: 'text',
                text: `พรุ่งนี้มี ${subs.length} บริการตัดรอบพร้อมกัน`,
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
              { type: 'text', text: shortDate, size: 'xxs', weight: 'bold', color: '#FBBF24' },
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
            action: { type: 'uri', label: 'เปิดหน้า Subscription', uri: appUrl },
          },
        ],
      },
    },
  };
}

async function collectTomorrowData(): Promise<{
  providerGroups: ProviderBillGroup[];
  subs: SubAlertItem[];
}> {
  await ensureSchema();
  const sql = getSql();

  const [billsRows, subRows] = await Promise.all([
    sql`SELECT title, provider, cycle_start_date, statement_date, due_date, total_amount, splits, notes FROM bills WHERE status = 'รอจ่าย'`,
    sql`SELECT name, billing_cycle, price, next_billing_date, payment_arrangement, payment_method FROM subscriptions WHERE status = 'ต่ออายุอยู่'`,
  ]);

  // Group Credit Card & Shopee bills due TOMORROW by provider
  const groupMap = new Map<string, ProviderBillGroup>();
  for (const row of billsRows) {
    const dueDateIso = row.due_date ? String(row.due_date) : '';
    const days = daysUntilBangkok(dueDateIso);
    if (days !== 1) continue;

    const provider = String(row.provider ?? '').trim();
    const title = String(row.title ?? 'บิล').trim() || 'บิล';
    const billKind = classifyBillKind(provider, title);
    if (!billKind) continue;

    const groupKey = provider || title;
    const existing = groupMap.get(groupKey) ?? {
      provider: groupKey,
      kind: billKind,
      itemCount: 0,
      totalAmount: 0,
      selfAmount: 0,
      pendingOthers: 0,
      cycleStartDate: row.cycle_start_date ? String(row.cycle_start_date) : '',
      statementDate: row.statement_date ? String(row.statement_date) : '',
      dueDateIso,
    };

    existing.itemCount += 1;
    existing.totalAmount += Number(row.total_amount ?? 0);
    if (!existing.cycleStartDate && row.cycle_start_date) {
      existing.cycleStartDate = String(row.cycle_start_date);
    }
    if (!existing.statementDate && row.statement_date) {
      existing.statementDate = String(row.statement_date);
    }

    const splits = Array.isArray(row.splits) ? (row.splits as Record<string, unknown>[]) : [];
    for (const s of splits) {
      const person = String(s?.person ?? '');
      const amt = Number(s?.amount) || 0;
      if (person === 'ตัวเอง') {
        existing.selfAmount += amt;
      } else if (!Boolean(s?.settled)) {
        existing.pendingOthers += amt;
      }
    }

    groupMap.set(groupKey, existing);
  }

  // Subscriptions renewing TOMORROW
  const subs: SubAlertItem[] = [];
  for (const row of subRows) {
    const cycle = String(row.billing_cycle ?? '');
    if (cycle === 'รายครั้ง') continue;

    const nextDateIso = row.next_billing_date ? String(row.next_billing_date) : '';
    const days = daysUntilBangkok(nextDateIso);
    if (days !== 1) continue;

    subs.push({
      name: String(row.name ?? 'Subscription').trim() || 'Subscription',
      cycle,
      price: Number(row.price ?? 0),
      arrangement: String(row.payment_arrangement ?? 'จ่ายเอง').trim() || 'จ่ายเอง',
      method: String(row.payment_method ?? '').trim(),
      dueDateIso: nextDateIso,
    });
  }

  return {
    providerGroups: Array.from(groupMap.values()).filter((g) => g.totalAmount > 0),
    subs,
  };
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
    if (!cronSecret) {
      return res.status(500).json({ error: 'CRON_SECRET is not configured' });
    }
    const authHeader = String(req.headers.authorization || '');
    const expected = `Bearer ${cronSecret}`;
    const actualDigest = crypto.createHash('sha256').update(authHeader, 'utf8').digest();
    const expectedDigest = crypto.createHash('sha256').update(expected, 'utf8').digest();
    if (!crypto.timingSafeEqual(actualDigest, expectedDigest)) {
      return res.status(401).json({ error: 'Unauthorized Cron Request' });
    }
  } else {
    if (!(await requireUserAuth(req, res, 'testLineNotify'))) return;
    const body = (req.body ?? {}) as { mode?: string };
    isTest = body.mode === 'test';
  }

  try {
    const { providerGroups, subs } = isDatabaseConfigured()
      ? await collectTomorrowData()
      : { providerGroups: [], subs: [] };

    const totalCount = providerGroups.length + subs.length;

    if (!isTest && totalCount === 0) {
      return res.status(200).json({
        ok: true,
        sent: false,
        totalCount: 0,
        message: 'พรุ่งนี้ไม่มีรายการครบกำหนด (ไม่ส่งข้อความเพื่อประหยัดโควตา LINE)',
      });
    }

    const appUrl = process.env.APP_URL?.trim() || 'https://book-x-omega.vercel.app';

    const messages: Record<string, unknown>[] = [];
    if (totalCount === 0) {
      messages.push(buildTestEmptyFlex(appUrl));
    } else {
      // 1 separate summary card per bank / Shopee provider
      for (const group of providerGroups) {
        messages.push(buildProviderBillSummaryFlex(group, appUrl));
      }
      // 1 card for Subscriptions (single hero if 1, combined list if 2+ on same day)
      if (subs.length > 0) {
        messages.push(buildSubscriptionsFlex(subs, appUrl));
      }
    }

    // LINE Push API supports up to 5 messages per push call
    for (let i = 0; i < messages.length; i += 5) {
      const batch = messages.slice(i, i + 5);
      const lineRes = await fetch('https://api.line.me/v2/bot/message/push', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          to: targetId,
          messages: batch,
        }),
      });

      if (!lineRes.ok) {
        const errText = await lineRes.text().catch(() => '');
        console.error('LINE API push failed:', lineRes.status, errText);
        return res.status(502).json({
          error: `ส่งข้อความผ่าน LINE API ไม่สำเร็จ (${lineRes.status})`,
        });
      }
    }

    return res.status(200).json({
      ok: true,
      sent: true,
      totalCount,
      messagesSent: messages.length,
      counts: {
        billProviders: providerGroups.length,
        subscriptions: subs.length,
      },
    });
  } catch (err) {
    console.error('Notify handler error:', err);
    return res.status(500).json({ error: 'เกิดข้อผิดพลาดในการส่งแจ้งเตือน LINE' });
  }
}
