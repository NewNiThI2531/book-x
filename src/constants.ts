import { CREDIT_CARD_PRESETS, computeCardCycle } from './lib/format';
import type {
  Bill,
  BillPerson,
  BillStatus,
  Equipment,
  EquipmentCategory,
  EquipmentOwnerType,
  EquipmentStatus,
  Subscription,
  SubscriptionBillingCycle,
  SubscriptionPaymentArrangement,
  SubscriptionStatus,
} from './types';

export const EQUIPMENT_OWNER_TYPES: EquipmentOwnerType[] = [
  'ของตัวเอง',
  'ของออฟฟิศ',
  'ของแฟน',
  'อื่นๆ',
];

export const EQUIPMENT_CATEGORIES: EquipmentCategory[] = [
  'คอมพิวเตอร์ / โน้ตบุ๊ก',
  'โทรศัพท์ / แท็บเล็ต',
  'กล้อง / เลนส์',
  'หูฟัง / เครื่องเสียง',
  'อุปกรณ์เสริม',
  'เครือข่าย / Wi-Fi',
  'อื่นๆ',
];

export const EQUIPMENT_STATUSES: EquipmentStatus[] = [
  'ใช้งานอยู่',
  'ส่งซ่อม',
  'ไม่ได้ใช้',
  'ส่งคืนแล้ว',
  'ชำรุด / เสีย',
];

export const SUBSCRIPTION_ARRANGEMENTS: SubscriptionPaymentArrangement[] = [
  'จ่ายเอง',
  'หารกับแฟน',
  'พี่จ่าย',
  'อื่นๆ',
];

export const SUBSCRIPTION_CYCLES: SubscriptionBillingCycle[] = [
  'รายเดือน',
  'รายปี',
  'รายครั้ง',
];

export const SUBSCRIPTION_STATUSES: SubscriptionStatus[] = [
  'ต่ออายุอยู่',
  'รอหมดอายุ',
  'ยกเลิกแล้ว',
];

export const BILL_PERSONS: BillPerson[] = ['ตัวเอง', 'แฟน', 'แม่', 'อื่นๆ'];

export const BILL_STATUSES: BillStatus[] = ['รอจ่าย', 'จ่ายแล้ว', 'เคลียร์ยอดครบแล้ว'];

export const BILL_PROVIDERS: string[] = [
  'KTC (Krungthai Card)',
  'Kasikornbank',
  'TMBThanachart Bank (TTB)',
  'Siam Commercial Bank (SCB)',
  'Bangkok Bank',
  'Bank of Ayudhya (Krungsri)',
  'Krungthai Bank',
  'UOB',
  'Shopee SPayLater',
  'SEasyCash',
  'Utilities',
];

export const EQUIPMENT_STATUS_STYLES: Record<EquipmentStatus, string> = {
  'ใช้งานอยู่': 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25',
  'ส่งซ่อม': 'bg-amber-500/12 text-amber-300 border-amber-500/25',
  'ไม่ได้ใช้': 'bg-slate-500/15 text-[#98989D] border-slate-500/25',
  'ส่งคืนแล้ว': 'bg-sky-500/12 text-sky-300 border-sky-500/25',
  'ชำรุด / เสีย': 'bg-rose-500/12 text-rose-300 border-rose-500/25',
};

export const EQUIPMENT_OWNER_STYLES: Record<EquipmentOwnerType, string> = {
  'ของตัวเอง': 'bg-slate-400/12 text-slate-200 border-slate-400/25',
  'ของออฟฟิศ': 'bg-indigo-500/12 text-indigo-300 border-indigo-500/25',
  'ของแฟน': 'bg-pink-500/12 text-pink-300 border-pink-500/25',
  'อื่นๆ': 'bg-slate-500/12 text-[#98989D] border-slate-500/25',
};

export const SUBSCRIPTION_STATUS_STYLES: Record<SubscriptionStatus, string> = {
  'ต่ออายุอยู่': 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25',
  'รอหมดอายุ': 'bg-amber-500/12 text-amber-300 border-amber-500/25',
  'ยกเลิกแล้ว': 'bg-slate-500/15 text-[#98989D] border-slate-500/25',
};

export const SUBSCRIPTION_ARRANGEMENT_STYLES: Record<SubscriptionPaymentArrangement, string> = {
  'จ่ายเอง': 'bg-slate-400/12 text-slate-200 border-slate-400/25',
  'หารกับแฟน': 'bg-pink-500/12 text-pink-300 border-pink-500/25',
  'พี่จ่าย': 'bg-sky-500/12 text-sky-300 border-sky-500/25',
  'อื่นๆ': 'bg-slate-500/12 text-[#98989D] border-slate-500/25',
};

export const BILL_STATUS_STYLES: Record<BillStatus, string> = {
  'รอจ่าย': 'bg-amber-500/12 text-amber-300 border-amber-500/25',
  'จ่ายแล้ว': 'bg-sky-500/12 text-sky-300 border-sky-500/25',
  'เคลียร์ยอดครบแล้ว': 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25',
};

export const BILL_PERSON_STYLES: Record<BillPerson, string> = {
  'ตัวเอง': 'bg-slate-400/12 text-slate-200 border-slate-400/25',
  'แฟน': 'bg-pink-500/12 text-pink-300 border-pink-500/25',
  'แม่': 'bg-violet-500/12 text-violet-300 border-violet-500/25',
  'อื่นๆ': 'bg-slate-500/12 text-[#98989D] border-slate-500/25',
};

function offsetDate(daysFromToday: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getCurrentMonth(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * Fictional placeholder Demo Mode seed data — zero real personal data.
 */
export function createDemoEquipment(): Equipment[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'demo-eq-1',
      name: 'Demo Laptop Pro 14"',
      brand: 'SampleTech',
      category: 'คอมพิวเตอร์ / โน้ตบุ๊ก',
      ownerType: 'ของออฟฟิศ',
      status: 'ใช้งานอยู่',
      serialNumber: 'DEMO-SN-0001',
      purchaseDate: offsetDate(-200),
      warrantyExpiry: offsetDate(165),
      price: 54900,
      location: 'โต๊ะทำงาน (ตัวอย่าง)',
      tags: ['demo', 'work', 'laptop'],
      imageUrl: '',
      notes: 'ข้อมูลตัวอย่างสำหรับโหมดสาธิต',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-eq-2',
      name: 'Demo Mirrorless Camera Kit',
      brand: 'OpticDemo',
      category: 'กล้อง / เลนส์',
      ownerType: 'ของตัวเอง',
      status: 'ใช้งานอยู่',
      serialNumber: 'DEMO-SN-0002',
      purchaseDate: offsetDate(-345),
      warrantyExpiry: offsetDate(18),
      price: 42900,
      location: 'ชั้นวางอุปกรณ์ (ตัวอย่าง)',
      tags: ['demo', 'camera'],
      imageUrl: '',
      notes: 'ตัวอย่างรายการที่ประกันใกล้หมดภายใน 30 วัน',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-eq-3',
      name: 'Demo Wireless Earbuds',
      brand: 'AudioSample',
      category: 'หูฟัง / เครื่องเสียง',
      ownerType: 'ของตัวเอง',
      status: 'ส่งซ่อม',
      serialNumber: 'DEMO-SN-0003',
      purchaseDate: offsetDate(-260),
      warrantyExpiry: offsetDate(105),
      price: 6990,
      location: 'ศูนย์บริการ (ตัวอย่าง)',
      tags: ['demo', 'audio'],
      imageUrl: '',
      notes: 'ตัวอย่างรายการที่อยู่ในสถานะส่งซ่อม',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-eq-4',
      name: 'Demo Tablet Air 11"',
      brand: 'SampleTech',
      category: 'โทรศัพท์ / แท็บเล็ต',
      ownerType: 'ของแฟน',
      status: 'ใช้งานอยู่',
      serialNumber: 'DEMO-SN-0004',
      purchaseDate: offsetDate(-120),
      warrantyExpiry: offsetDate(245),
      price: 21900,
      location: 'ห้องนั่งเล่น (ตัวอย่าง)',
      tags: ['demo', 'tablet'],
      imageUrl: '',
      notes: 'ข้อมูลตัวอย่างสำหรับโหมดสาธิต',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDemoSubscriptions(): Subscription[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'demo-sub-1',
      name: 'Demo Cloud Storage 2TB',
      billingCycle: 'รายเดือน',
      price: 349,
      nextBillingDate: offsetDate(4),
      paymentArrangement: 'หารกับแฟน',
      status: 'ต่ออายุอยู่',
      paymentMethod: 'Demo Card A',
      accountEmail: 'demo-account@example.invalid',
      manageUrl: 'https://example.com/billing',
      notes: 'ตัวอย่างบริการพื้นที่คลาวด์แบบหารกัน',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-sub-2',
      name: 'Demo Video Streaming Family',
      billingCycle: 'รายเดือน',
      price: 299,
      nextBillingDate: offsetDate(14),
      paymentArrangement: 'พี่จ่าย',
      status: 'ต่ออายุอยู่',
      paymentMethod: 'Demo Wallet',
      accountEmail: 'demo-family@example.invalid',
      manageUrl: 'https://example.com/memberships',
      notes: 'ตัวอย่างแพ็กเกจครอบครัว',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-sub-3',
      name: 'Demo AI Assistant Pro',
      billingCycle: 'รายเดือน',
      price: 700,
      nextBillingDate: offsetDate(6),
      paymentArrangement: 'จ่ายเอง',
      status: 'ต่ออายุอยู่',
      paymentMethod: 'Demo Card B',
      accountEmail: 'demo-work@example.invalid',
      manageUrl: 'https://example.com/subscription',
      notes: 'ตัวอย่างบริการตัดรอบภายใน 7 วัน',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-sub-4',
      name: 'Demo Password Manager',
      billingCycle: 'รายปี',
      price: 1990,
      nextBillingDate: offsetDate(110),
      paymentArrangement: 'จ่ายเอง',
      status: 'ต่ออายุอยู่',
      paymentMethod: 'Demo Card A',
      accountEmail: 'demo-account@example.invalid',
      manageUrl: 'https://example.com/security',
      notes: 'ตัวอย่างบริการรายปี',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

export function createDemoBills(): Bill[] {
  const now = new Date().toISOString();
  const ym = getCurrentMonth();
  const ktcCycle = computeCardCycle(CREDIT_CARD_PRESETS[0], ym);
  const kbankCycle = computeCardCycle(CREDIT_CARD_PRESETS[1], ym);
  const ttbCycle = computeCardCycle(CREDIT_CARD_PRESETS[2], ym);
  const spayCycle = computeCardCycle(CREDIT_CARD_PRESETS[3], ym);
  const seasyCycle = computeCardCycle(CREDIT_CARD_PRESETS[4], ym);

  return [
    {
      id: 'demo-bill-1',
      title: 'KTC Credit Card (Demo)',
      provider: 'KTC (Krungthai Card)',
      billingMonth: ym,
      cycleStartDate: ktcCycle.cycleStartDate,
      statementDate: ktcCycle.statementDate,
      dueDate: ktcCycle.dueDate,
      totalAmount: 14850,
      status: 'รอจ่าย',
      splits: [
        {
          id: 'demo-sp-1',
          person: 'ตัวเอง',
          amount: 6450,
          note: 'ค่าน้ำมัน + ของใช้ส่วนตัว',
          settled: true,
        },
        {
          id: 'demo-sp-2',
          person: 'แฟน',
          amount: 5200,
          note: 'ซูเปอร์มาร์เก็ต + ค่าอาหาร',
          settled: false,
        },
        {
          id: 'demo-sp-3',
          person: 'แม่',
          amount: 3200,
          note: 'ของใช้ในบ้าน',
          settled: false,
        },
      ],
      notes: 'ตัดรอบวันที่ 17 ทุกเดือน จ่ายไม่เกิน 15 วันนับจากวันตัดรอบ',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-bill-2',
      title: 'Kasikornbank Credit Card (Demo)',
      provider: 'Kasikornbank',
      billingMonth: ym,
      cycleStartDate: kbankCycle.cycleStartDate,
      statementDate: kbankCycle.statementDate,
      dueDate: kbankCycle.dueDate,
      totalAmount: 7800,
      status: 'จ่ายแล้ว',
      splits: [
        {
          id: 'demo-sp-4',
          person: 'ตัวเอง',
          amount: 4800,
          note: 'ค่าเดินทาง + ร้านอาหาร',
          settled: true,
        },
        {
          id: 'demo-sp-5',
          person: 'แฟน',
          amount: 3000,
          note: 'สั่งของออนไลน์',
          settled: true,
        },
      ],
      notes: 'ตัดรอบวันที่ 10 ทุกเดือน จ่ายไม่เกินวันที่ 25 เดือนนั้นๆ',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-bill-3',
      title: 'TMBThanachart Bank (TTB) Credit Card (Demo)',
      provider: 'TMBThanachart Bank (TTB)',
      billingMonth: ym,
      cycleStartDate: ttbCycle.cycleStartDate,
      statementDate: ttbCycle.statementDate,
      dueDate: ttbCycle.dueDate,
      totalAmount: 5400,
      status: 'รอจ่าย',
      splits: [
        {
          id: 'demo-sp-6',
          person: 'ตัวเอง',
          amount: 3600,
          note: 'ค่าใช้จ่ายทั่วไป',
          settled: true,
        },
        {
          id: 'demo-sp-7',
          person: 'แม่',
          amount: 1800,
          note: 'ค่ายาและของใช้',
          settled: false,
        },
      ],
      notes: 'ตัดรอบวันที่ 20 ทุกเดือน จ่ายไม่เกินวันที่ 8 เดือนถัดไป',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-bill-4',
      title: 'Shopee SPayLater (Demo)',
      provider: 'Shopee SPayLater',
      billingMonth: ym,
      cycleStartDate: spayCycle.cycleStartDate,
      statementDate: spayCycle.statementDate,
      dueDate: spayCycle.dueDate,
      totalAmount: 2650,
      status: 'รอจ่าย',
      splits: [
        {
          id: 'demo-sp-8',
          person: 'ตัวเอง',
          amount: 1450,
          note: 'อุปกรณ์เสริมโต๊ะทำงาน',
          settled: true,
        },
        {
          id: 'demo-sp-9',
          person: 'แฟน',
          amount: 1200,
          note: 'ของใช้ส่วนตัว',
          settled: false,
        },
      ],
      notes: 'ตัดรอบวันที่ 25 ทุกเดือน จ่ายไม่เกินวันที่ 5 เดือนถัดไป',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'demo-bill-5',
      title: 'SEasyCash (Demo)',
      provider: 'SEasyCash',
      billingMonth: ym,
      cycleStartDate: seasyCycle.cycleStartDate,
      statementDate: seasyCycle.statementDate,
      dueDate: seasyCycle.dueDate,
      totalAmount: 3500,
      status: 'รอจ่าย',
      splits: [
        {
          id: 'demo-sp-10',
          person: 'ตัวเอง',
          amount: 3500,
          note: 'ค่างวดรายเดือน SEasyCash',
          settled: true,
        },
      ],
      notes: 'ตัดรอบวันที่ 21 ทุกเดือน จ่ายไม่เกินวันที่ 1 เดือนถัดไป',
      createdAt: now,
      updatedAt: now,
    },
  ];
}
