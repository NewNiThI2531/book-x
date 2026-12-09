export type AppSection = 'equipment' | 'subscriptions' | 'bills';

export type AppMode = 'postgres' | 'demo';

export type EquipmentOwnerType = 'ของตัวเอง' | 'ของออฟฟิศ' | 'ของแฟน' | 'อื่นๆ';

export type EquipmentCategory =
  | 'คอมพิวเตอร์ / โน้ตบุ๊ก'
  | 'โทรศัพท์ / แท็บเล็ต'
  | 'กล้อง / เลนส์'
  | 'หูฟัง / เครื่องเสียง'
  | 'อุปกรณ์เสริม'
  | 'เครือข่าย / Wi-Fi'
  | 'อื่นๆ';

export type EquipmentStatus =
  | 'ใช้งานอยู่'
  | 'ส่งซ่อม'
  | 'ไม่ได้ใช้'
  | 'ส่งคืนแล้ว'
  | 'ชำรุด / เสีย';

export interface Equipment {
  id: string;
  name: string;
  brand: string;
  category: EquipmentCategory;
  ownerType: EquipmentOwnerType;
  status: EquipmentStatus;
  serialNumber: string;
  purchaseDate: string;
  warrantyExpiry: string;
  price: number;
  location: string;
  tags: string[];
  imageUrl: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type EquipmentInput = Omit<Equipment, 'id' | 'createdAt' | 'updatedAt'>;

export type SubscriptionPaymentArrangement =
  | 'จ่ายเอง'
  | 'หารกับแฟน'
  | 'พี่จ่าย'
  | 'อื่นๆ';

export type SubscriptionBillingCycle = 'รายเดือน' | 'รายปี' | 'รายครั้ง';

export type SubscriptionStatus = 'ต่ออายุอยู่' | 'รอหมดอายุ' | 'ยกเลิกแล้ว';

export interface Subscription {
  id: string;
  name: string;
  billingCycle: SubscriptionBillingCycle;
  price: number;
  nextBillingDate: string;
  paymentArrangement: SubscriptionPaymentArrangement;
  status: SubscriptionStatus;
  paymentMethod: string;
  accountEmail: string;
  manageUrl: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type SubscriptionInput = Omit<Subscription, 'id' | 'createdAt' | 'updatedAt'>;

export type BillPerson = 'ตัวเอง' | 'แฟน' | 'แม่' | 'อื่นๆ';

export type BillStatus = 'รอจ่าย' | 'จ่ายแล้ว' | 'เคลียร์ยอดครบแล้ว';

export interface BillSplit {
  id: string;
  person: BillPerson;
  amount: number;
  note: string;
  settled: boolean;
}

export interface Bill {
  id: string;
  title: string;
  provider: string;
  billingMonth: string; // YYYY-MM
  cycleStartDate: string; // YYYY-MM-DD (วันเริ่มรอบใช้จ่าย)
  statementDate: string; // YYYY-MM-DD (วันตัดรอบ)
  dueDate: string; // YYYY-MM-DD (จ่ายไม่เกินวันที่)
  totalAmount: number;
  status: BillStatus;
  splits: BillSplit[];
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export type BillInput = Omit<Bill, 'id' | 'createdAt' | 'updatedAt'>;

export interface AuthStatus {
  mode: AppMode;
  authenticated: boolean;
  needsPasswordSetup: boolean;
  needsMfaSetup: boolean;
  mfaPending: boolean;
  cloudinaryConfigured: boolean;
  lineConfigured?: boolean;
}

export interface MfaSetupPayload {
  secret: string;
  otpauthUri: string;
  qrDataUrl: string;
}
