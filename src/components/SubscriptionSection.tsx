import { useMemo, useState } from 'react';
import {
  BellRing,
  CreditCard,
  Download,
  ExternalLink,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  SUBSCRIPTION_ARRANGEMENTS,
  SUBSCRIPTION_ARRANGEMENT_STYLES,
  SUBSCRIPTION_CYCLES,
  SUBSCRIPTION_STATUSES,
  SUBSCRIPTION_STATUS_STYLES,
} from '../constants';
import {
  daysUntil,
  downloadCsv,
  formatBaht,
  formatThaiDate,
  localDateStamp,
  subscriptionDueSoon,
} from '../lib/format';
import type {
  Subscription,
  SubscriptionBillingCycle,
  SubscriptionInput,
  SubscriptionPaymentArrangement,
  SubscriptionStatus,
} from '../types';
import { LoadingState } from './LoadingState';
import { SubscriptionFormModal } from './SubscriptionFormModal';

interface SubscriptionSectionProps {
  items: Subscription[];
  loading: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onCreate: (input: SubscriptionInput) => Promise<void>;
  onUpdate: (id: string, input: SubscriptionInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function SubscriptionSection({
  items,
  loading,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  onCreate,
  onUpdate,
  onDelete,
}: SubscriptionSectionProps) {
  const [search, setSearch] = useState('');
  const [arrangementFilter, setArrangementFilter] = useState<
    'ทั้งหมด' | SubscriptionPaymentArrangement
  >('ทั้งหมด');
  const [cycleFilter, setCycleFilter] = useState<'ทั้งหมด' | SubscriptionBillingCycle>('ทั้งหมด');
  const [statusFilter, setStatusFilter] = useState<'ทั้งหมด' | SubscriptionStatus>('ทั้งหมด');
  const [dueSoonOnly, setDueSoonOnly] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Subscription | null>(null);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const stats = useMemo(() => {
    const activeItems = items.filter((s) => s.status === 'ต่ออายุอยู่');
    let monthlyAvg = 0;
    for (const sub of activeItems) {
      if (sub.billingCycle === 'รายเดือน') {
        monthlyAvg += sub.price;
      } else if (sub.billingCycle === 'รายปี') {
        monthlyAvg += sub.price / 12;
      }
    }
    return {
      activeCount: activeItems.length,
      monthlyAvg,
      yearlyEstimate: monthlyAvg * 12,
      dueSoonCount: items.filter(subscriptionDueSoon).length,
    };
  }, [items]);

  const arrangementCounts = useMemo(() => {
    const map: Record<string, number> = { ทั้งหมด: items.length };
    for (const arr of SUBSCRIPTION_ARRANGEMENTS) map[arr] = 0;
    for (const item of items) {
      map[item.paymentArrangement] = (map[item.paymentArrangement] ?? 0) + 1;
    }
    return map;
  }, [items]);

  const availableCycles = useMemo(() => {
    const present = new Set(items.map((i) => i.billingCycle));
    if (cycleFilter !== 'ทั้งหมด') present.add(cycleFilter);
    return SUBSCRIPTION_CYCLES.filter((c) => present.has(c));
  }, [items, cycleFilter]);

  const availableStatuses = useMemo(() => {
    const present = new Set(items.map((i) => i.status));
    if (statusFilter !== 'ทั้งหมด') present.add(statusFilter);
    return SUBSCRIPTION_STATUSES.filter((s) => present.has(s));
  }, [items, statusFilter]);

  const activeMobileFilterCount =
    (cycleFilter !== 'ทั้งหมด' ? 1 : 0) +
    (statusFilter !== 'ทั้งหมด' ? 1 : 0) +
    (dueSoonOnly ? 1 : 0);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .filter((item) => {
        if (arrangementFilter !== 'ทั้งหมด' && item.paymentArrangement !== arrangementFilter) {
          return false;
        }
        if (cycleFilter !== 'ทั้งหมด' && item.billingCycle !== cycleFilter) return false;
        if (statusFilter !== 'ทั้งหมด' && item.status !== statusFilter) return false;
        if (dueSoonOnly && !subscriptionDueSoon(item)) return false;

        if (q) {
          const haystack = [item.name, item.paymentMethod, item.accountEmail, item.notes]
            .join(' ')
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const da =
          a.status === 'ต่ออายุอยู่' && a.nextBillingDate
            ? new Date(a.nextBillingDate).getTime()
            : Number.MAX_SAFE_INTEGER;
        const db =
          b.status === 'ต่ออายุอยู่' && b.nextBillingDate
            ? new Date(b.nextBillingDate).getTime()
            : Number.MAX_SAFE_INTEGER;
        if (da !== db) return da - db;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [items, search, arrangementFilter, cycleFilter, statusFilter, dueSoonOnly]);

  const filteredMonthlyTotal = useMemo(() => {
    return filteredItems.reduce((sum, sub) => {
      if (sub.status !== 'ต่ออายุอยู่') return sum;
      const price = Number(sub.price) || 0;
      if (sub.billingCycle === 'รายเดือน') return sum + price;
      if (sub.billingCycle === 'รายปี') return sum + price / 12;
      return sum;
    }, 0);
  }, [filteredItems]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    arrangementFilter !== 'ทั้งหมด' ||
    cycleFilter !== 'ทั้งหมด' ||
    statusFilter !== 'ทั้งหมด' ||
    dueSoonOnly;

  const handleExportCsv = () => {
    const headers = [
      'รายการบริการ',
      'รอบบิล',
      'วันหมดอายุ / ตัดรอบ',
      'รูปแบบการจ่าย',
      'สถานะ',
      'ราคา (บาท)',
      'ช่องทางตัดเงิน',
      'อีเมลบัญชี',
      'ลิงก์จัดการ',
      'หมายเหตุ',
    ];
    const rows = filteredItems.map((item) => [
      item.name,
      item.billingCycle,
      item.billingCycle === 'รายครั้ง' ? '—' : item.nextBillingDate,
      item.paymentArrangement,
      item.status,
      item.price,
      item.paymentMethod,
      item.accountEmail,
      item.manageUrl,
      item.notes,
    ]);
    const dateStamp = localDateStamp();
    downloadCsv(`bookx-subscriptions-${dateStamp}.csv`, headers, rows);
  };

  const handleFormSubmit = async (input: SubscriptionInput, editingId?: string) => {
    if (editingId) {
      await onUpdate(editingId, input);
    } else {
      await onCreate(input);
    }
  };

  const renderBillingDate = (item: Subscription) => {
    if (item.billingCycle === 'รายครั้ง') {
      return <span className="text-xs text-[#6E6E73]">จ่ายครั้งเดียว</span>;
    }
    if (!item.nextBillingDate) {
      return <span className="text-xs text-[#6E6E73]">—</span>;
    }
    const days = daysUntil(item.nextBillingDate);
    const isOverdue = item.status === 'ต่ออายุอยู่' && days !== null && days < 0;
    const isUrgent = item.status === 'ต่ออายุอยู่' && days !== null && days >= 0 && days <= 7;

    return (
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <span
          className={`text-xs ${
            isOverdue
              ? 'text-rose-300 font-medium'
              : isUrgent
                ? 'text-amber-300 font-medium'
                : 'text-[#D1D1D6]'
          }`}
        >
          {formatThaiDate(item.nextBillingDate)}
        </span>
        {isOverdue && days !== null && (
          <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-medium bg-rose-500/15 text-rose-200 border border-rose-400/30">
            เลย {Math.abs(days)} วัน
          </span>
        )}
        {isUrgent && days !== null && (
          <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-medium bg-amber-500/15 text-amber-200 border border-amber-400/30">
            {days === 0 ? 'วันนี้' : `${days} วัน`}
          </span>
        )}
      </div>
    );
  };

  return (
    <section className="space-y-4">
      {/* Top Header & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-violet-500/12 border border-violet-400/25 flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4 text-violet-400" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-[#F5F5F7]">
              Subscription ทั้งหมด
            </h1>
            {stats.dueSoonCount > 0 && (
              <button
                type="button"
                onClick={() => setDueSoonOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm text-xs font-medium border transition-colors cursor-pointer ${
                  dueSoonOnly
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/25 hover:border-amber-400/50'
                }`}
              >
                <BellRing className="w-3 h-3" />
                <span>ใกล้ตัดรอบใน 7 วัน ({stats.dueSoonCount})</span>
                {dueSoonOnly && <X className="w-3 h-3 ml-0.5" />}
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="h-10 sm:h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:bg-[#222225] hover:border-[#48484A] disabled:opacity-40 text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ส่งออก CSV</span>
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => {
                setEditingItem(null);
                setFormOpen(true);
              }}
              className="h-10 sm:h-9 px-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/30 shadow-sm shadow-black/40 text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่ม Subscription</span>
            </button>
          )}
        </div>
      </div>

      {/* Compact KPI Strip — 2-col on iPhone, 3-col on iPad/Desktop */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        <div className="col-span-2 sm:col-span-1 px-3.5 py-2.5 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <p className="text-[11px] text-[#98989D]">บริการที่ต่ออายุอยู่</p>
          <p className="text-base font-semibold text-[#F5F5F7] tabular-nums mt-1">
            {stats.activeCount}{' '}
            <span className="text-xs font-normal text-[#98989D]">จาก {items.length} รายการ</span>
          </p>
        </div>
        <div className="px-3.5 py-2.5 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <p className="text-[11px] text-[#98989D]">เฉลี่ยต่อเดือน</p>
          <p className="text-base font-semibold text-violet-300 tabular-nums mt-1">
            {formatBaht(stats.monthlyAvg)}
          </p>
        </div>
        <div className="px-3.5 py-2.5 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <p className="text-[11px] text-[#98989D]">ประมาณการต่อปี</p>
          <p className="text-base font-semibold text-[#F5F5F7] tabular-nums mt-1">
            {formatBaht(stats.yearlyEstimate)}
          </p>
        </div>
      </div>

      {/* Payment Arrangement Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1.5 border-b border-[#2C2C2E]">
        {(['ทั้งหมด', ...SUBSCRIPTION_ARRANGEMENTS] as const).map((tab) => {
          const active = arrangementFilter === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setArrangementFilter(tab)}
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                active
                  ? 'bg-violet-500/15 text-violet-200 border-violet-400/30'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7] hover:bg-[#1C1C1E]'
              }`}
            >
              {tab}
              <span
                className={`ml-1.5 text-[11px] ${active ? 'text-violet-300' : 'text-[#6E6E73]'}`}
              >
                {arrangementCounts[tab] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar — Mobile Search + Collapsible Filter Panel / Desktop Inline */}
      <div className="space-y-2">
        <div className="flex items-center gap-2">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อบริการ, ช่องทางจ่ายเงิน, อีเมล..."
              className="w-full h-11 md:h-9 pl-9 md:pl-8 pr-9 md:pr-8 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] placeholder:text-[#6E6E73]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#98989D] hover:text-[#F5F5F7] cursor-pointer"
                aria-label="ล้างคำค้นหา"
              >
                <X className="w-4 h-4 md:w-3.5 md:h-3.5" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className={`md:hidden h-11 px-3.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
              mobileFiltersOpen || activeMobileFilterCount > 0
                ? 'bg-violet-500/15 text-violet-200 border-violet-400/40'
                : 'bg-[#1C1C1E] text-[#D1D1D6] border-[#2C2C2E]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>กรอง</span>
            {activeMobileFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-violet-500/25 text-violet-200 tabular-nums">
                {activeMobileFilterCount}
              </span>
            )}
          </button>

          <div className="hidden md:flex items-center gap-2 shrink-0">
            <select
              aria-label="รอบบิล"
              value={cycleFilter}
              onChange={(e) =>
                setCycleFilter(e.target.value as 'ทั้งหมด' | SubscriptionBillingCycle)
              }
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">รอบบิล: ทั้งหมด</option>
              {availableCycles.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="สถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ทั้งหมด' | SubscriptionStatus)}
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">สถานะ: ทั้งหมด</option>
              {availableStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setArrangementFilter('ทั้งหมด');
                  setCycleFilter('ทั้งหมด');
                  setStatusFilter('ทั้งหมด');
                  setDueSoonOnly(false);
                }}
                className="h-9 px-2.5 rounded-md text-xs text-[#98989D] hover:text-[#F5F5F7] transition-colors cursor-pointer"
              >
                ล้างตัวกรอง
              </button>
            )}
          </div>
        </div>

        {mobileFiltersOpen && (
          <div className="md:hidden p-3 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] space-y-2.5 animate-fade-in">
            <select
              aria-label="รอบบิล"
              value={cycleFilter}
              onChange={(e) =>
                setCycleFilter(e.target.value as 'ทั้งหมด' | SubscriptionBillingCycle)
              }
              className="w-full h-11 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">รอบบิล: ทั้งหมด</option>
              {availableCycles.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="สถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ทั้งหมด' | SubscriptionStatus)}
              className="w-full h-11 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">สถานะ: ทั้งหมด</option>
              {availableStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setArrangementFilter('ทั้งหมด');
                  setCycleFilter('ทั้งหมด');
                  setStatusFilter('ทั้งหมด');
                  setDueSoonOnly(false);
                }}
                className="w-full h-10 rounded-md bg-[#171719] border border-[#2C2C2E] text-xs font-medium text-[#D1D1D6]"
              >
                ล้างตัวกรองทั้งหมด
              </button>
            )}
          </div>
        )}
      </div>

      {/* Spreadsheet Table View */}
      {loading ? (
        <LoadingState message="กำลังจัดเรียงรายการ Subscription ของคุณ..." />
      ) : filteredItems.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <CreditCard className="w-8 h-8 text-[#6E6E73] mx-auto mb-2.5 stroke-[1.5]" />
          <p className="text-sm font-medium text-[#F5F5F7]">ไม่พบรายการ Subscription</p>
          <p className="text-xs text-[#98989D] mt-1">
            {hasActiveFilters
              ? 'ลองปรับคำค้นหาหรือล้างตัวกรองเพื่อดูรายการทั้งหมด'
              : 'เริ่มต้นเพิ่มบริการรายเดือนหรือรายปีที่ใช้งานอยู่'}
          </p>
        </div>
      ) : (
        <>
          {/* iPhone (< md) Compact Touch Card List — zero horizontal scroll */}
          <div className="md:hidden space-y-2.5">
            {filteredItems.map((item) => {
              const isDueSoon = subscriptionDueSoon(item);
              const isCancelled = item.status === 'ยกเลิกแล้ว';

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setEditingItem(item);
                    setFormOpen(true);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setEditingItem(item);
                      setFormOpen(true);
                    }
                  }}
                  className={`p-3.5 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] active:bg-[#222225] transition-colors cursor-pointer space-y-2.5 ${
                    isDueSoon ? 'border-l-2 border-l-amber-400/80' : ''
                  } ${isCancelled ? 'opacity-60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="text-sm font-medium text-[#F5F5F7] truncate">{item.name}</p>
                        {item.manageUrl && (
                          <a
                            href={item.manageUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-[#98989D] hover:text-violet-300 p-1 shrink-0"
                            aria-label={`เปิดหน้าจัดการ ${item.name}`}
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                      <p className="text-[11px] text-[#98989D] truncate mt-0.5">
                        {[item.paymentMethod, item.billingCycle].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums shrink-0">
                      {formatBaht(item.price)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2C2C2E]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border ${SUBSCRIPTION_ARRANGEMENT_STYLES[item.paymentArrangement]}`}
                      >
                        {item.paymentArrangement}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border ${SUBSCRIPTION_STATUS_STYLES[item.status]}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <div>{renderBillingDate(item)}</div>
                  </div>
                </div>
              );
            })}

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#222225] border border-[#2C2C2E] text-xs font-medium">
              <span className="text-[#98989D]">
                เฉลี่ยต่อเดือนที่แสดง ({filteredItems.length} รายการ)
              </span>
              <span className="text-violet-300 font-semibold tabular-nums">
                {formatBaht(filteredMonthlyTotal)}
              </span>
            </div>
          </div>

          {/* iPad 10 & Desktop (md+) Spreadsheet Table */}
          <div className="hidden md:block rounded-lg border border-[#2C2C2E] border-t-2 border-t-violet-400/60 bg-[#1C1C1E] overflow-hidden shadow-sm shadow-black/20">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#222225] border-b border-[#2C2C2E] text-[12px] font-medium text-[#D1D1D6]">
                  <th className="hidden lg:table-cell py-2.5 px-3 w-11 text-center border-r border-[#2A2A2D]">
                    #
                  </th>
                  <th className="py-2.5 px-3.5 border-r border-[#2A2A2D]">รายการบริการ</th>
                  <th className="hidden lg:table-cell py-2.5 px-3.5 w-44 border-r border-[#2A2A2D]">
                    ช่องทางตัดเงิน
                  </th>
                  <th className="py-2.5 px-3 w-22 text-center border-r border-[#2A2A2D]">
                    รอบบิล
                  </th>
                  <th className="py-2.5 px-3.5 w-36 border-r border-[#2A2A2D]">
                    วันหมดอายุ / ตัดรอบ
                  </th>
                  <th className="py-2.5 px-3 w-26 text-center border-r border-[#2A2A2D]">
                    รูปแบบการจ่าย
                  </th>
                  <th className="py-2.5 px-3 w-26 text-center border-r border-[#2A2A2D]">
                    สถานะ
                  </th>
                  <th className="py-2.5 px-3.5 w-24 text-right">ราคา</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A2A2D] text-[13px]">
                {filteredItems.map((item, idx) => {
                  const isDueSoon = subscriptionDueSoon(item);
                  const isCancelled = item.status === 'ยกเลิกแล้ว';
                  return (
                    <tr
                      key={item.id}
                      onClick={() => {
                        setEditingItem(item);
                        setFormOpen(true);
                      }}
                      className={`odd:bg-[#1C1C1E] even:bg-[#171719] hover:bg-[#27272B]/90 transition-colors cursor-pointer ${
                        isDueSoon ? 'border-l-2 border-l-amber-400/80' : ''
                      } ${isCancelled ? 'opacity-60 hover:opacity-100' : ''}`}
                    >
                      <td className="hidden lg:table-cell py-2.5 px-3 text-center text-xs text-[#6E6E73] tabular-nums border-r border-[#2A2A2D]/60">
                        {idx + 1}
                      </td>

                      <td className="py-2.5 px-3.5 border-r border-[#2A2A2D]/60">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-[#F5F5F7] truncate">{item.name}</span>
                            {item.manageUrl && (
                              <a
                                href={item.manageUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="text-[#98989D] hover:text-violet-300 p-0.5 shrink-0"
                                title="เปิดหน้าจัดการบริการ"
                                aria-label={`เปิดหน้าจัดการ ${item.name}`}
                              >
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          <p className="text-[11px] text-[#98989D] truncate">
                            {item.accountEmail || ''}
                            {item.paymentMethod && (
                              <span className="lg:hidden">
                                {item.accountEmail ? ' · ' : ''}
                                {item.paymentMethod}
                              </span>
                            )}
                          </p>
                        </div>
                      </td>

                      <td className="hidden lg:table-cell py-2.5 px-3.5 text-xs text-[#98989D] border-r border-[#2A2A2D]/60">
                        {item.paymentMethod || '—'}
                      </td>

                      <td className="py-2.5 px-3.5 text-center text-xs text-[#D1D1D6] border-r border-[#2A2A2D]/60 whitespace-nowrap">
                        {item.billingCycle}
                      </td>

                      <td className="py-2.5 px-3.5 border-r border-[#2A2A2D]/60">
                        {renderBillingDate(item)}
                      </td>

                      <td className="py-2.5 px-3.5 text-center border-r border-[#2A2A2D]/60">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-sm text-[11px] font-medium border whitespace-nowrap ${SUBSCRIPTION_ARRANGEMENT_STYLES[item.paymentArrangement]}`}
                        >
                          {item.paymentArrangement}
                        </span>
                      </td>

                      <td className="py-2.5 px-3.5 text-center border-r border-[#2A2A2D]/60">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-sm text-[11px] font-medium border whitespace-nowrap ${SUBSCRIPTION_STATUS_STYLES[item.status]}`}
                        >
                          {item.status}
                        </span>
                      </td>

                      <td className="py-2.5 px-3.5 text-right font-medium text-[#F5F5F7] tabular-nums whitespace-nowrap">
                        {formatBaht(item.price)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#222225] border-t border-[#2C2C2E] text-xs font-medium">
                  <td colSpan={5} className="lg:hidden py-2.5 px-3.5 text-right text-[#98989D]">
                    เฉลี่ยต่อเดือนที่แสดง ({filteredItems.length} รายการ)
                  </td>
                  <td colSpan={7} className="hidden lg:table-cell py-2.5 px-3.5 text-right text-[#98989D]">
                    เฉลี่ยต่อเดือนที่แสดง ({filteredItems.length} รายการ)
                  </td>
                  <td className="py-2.5 px-3.5 text-right text-violet-300 text-sm font-semibold tabular-nums whitespace-nowrap">
                    {formatBaht(filteredMonthlyTotal)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Add / Edit Modal */}
      <SubscriptionFormModal
        open={formOpen && (editingItem ? canEdit : canCreate)}
        editingItem={editingItem}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
        }}
        onSubmit={handleFormSubmit}
        onDelete={canDelete ? onDelete : undefined}
      />
    </section>
  );
}
