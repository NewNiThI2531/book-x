import { useState } from 'react';
import { CalendarClock, Check, CheckCircle2, CreditCard, X } from 'lucide-react';
import { BILL_PERSON_STYLES } from '../constants';
import {
  CREDIT_CARD_PRESETS,
  computeCardCycle,
  daysUntil,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  isBillAfterCutoff,
  isBillVisibleInMonth,
} from '../lib/format';
import type { Bill, BillPerson } from '../types';

interface BillsProviderSummaryProps {
  allItems: Bill[];
  selectedMonth: string;
  activeProvider: string;
  activeCutoff: 'ทั้งหมด' | 'in_cycle' | 'post_cutoff';
  personFilter?: 'ทั้งหมด' | BillPerson;
  canEdit?: boolean;
  onSelectProvider: (provider: string, cutoff?: 'ทั้งหมด' | 'in_cycle' | 'post_cutoff') => void;
  onMarkProviderPaid: (provider: string, billsToPay: Bill[]) => Promise<void>;
}

interface ProviderBucket {
  provider: string;
  cycleStartDate: string;
  statementDate: string;
  earliestUnpaidDueDate: string;
  earliestAnyDueDate: string;
  inCycleCount: number;
  inCycleTotal: number;
  inCycleUnpaid: number;
  inCyclePaid: number;
  unpaidInCycleBills: Bill[];
  pendingOthers: number;
  postCutoffCount: number;
  postCutoffTotal: number;
  isShopee: boolean;
}

export function BillsProviderSummary({
  allItems,
  selectedMonth,
  activeProvider,
  activeCutoff,
  personFilter = 'ทั้งหมด',
  canEdit = true,
  onSelectProvider,
  onMarkProviderPaid,
}: BillsProviderSummaryProps) {
  const [confirmProvider, setConfirmProvider] = useState<string | null>(null);
  const [payingProvider, setPayingProvider] = useState<string | null>(null);

  const map = new Map<string, ProviderBucket>();

  const ensureBucket = (provider: string): ProviderBucket => {
    const existing = map.get(provider);
    if (existing) return existing;
    const preset =
      selectedMonth !== 'ทั้งหมด'
        ? CREDIT_CARD_PRESETS.find((p) => p.key === provider)
        : undefined;
    const cycle = preset ? computeCardCycle(preset, selectedMonth) : null;
    const lower = provider.toLowerCase();
    const bucket: ProviderBucket = {
      provider,
      cycleStartDate: cycle?.cycleStartDate ?? '',
      statementDate: cycle?.statementDate ?? '',
      earliestUnpaidDueDate: '',
      earliestAnyDueDate: cycle?.dueDate ?? '',
      inCycleCount: 0,
      inCycleTotal: 0,
      inCycleUnpaid: 0,
      inCyclePaid: 0,
      unpaidInCycleBills: [],
      pendingOthers: 0,
      postCutoffCount: 0,
      postCutoffTotal: 0,
      isShopee:
        lower.includes('shopee') || lower.includes('spaylater') || lower.includes('seasycash'),
    };
    map.set(provider, bucket);
    return bucket;
  };

  for (const bill of allItems) {
    if (!isBillVisibleInMonth(bill, selectedMonth)) continue;

    const matchingSplits =
      personFilter === 'ทั้งหมด'
        ? bill.splits
        : bill.splits.filter((sp) => sp.person === personFilter);

    if (personFilter !== 'ทั้งหมด' && matchingSplits.length === 0) continue;

    const provider = bill.provider?.trim() || 'ไม่ระบุผู้ให้บริการ';
    const bucket = ensureBucket(provider);
    const amount =
      personFilter === 'ทั้งหมด'
        ? Number(bill.totalAmount) || 0
        : matchingSplits.reduce((sum, sp) => sum + (Number(sp.amount) || 0), 0);
    const afterCutoff = isBillAfterCutoff(bill, selectedMonth);

    if (afterCutoff) {
      bucket.postCutoffCount += 1;
      bucket.postCutoffTotal += amount;
    } else {
      bucket.inCycleCount += 1;
      bucket.inCycleTotal += amount;
      if (bill.status === 'รอจ่าย') {
        bucket.inCycleUnpaid += amount;
        bucket.unpaidInCycleBills.push(bill);
        if (
          bill.dueDate &&
          (!bucket.earliestUnpaidDueDate || bill.dueDate < bucket.earliestUnpaidDueDate)
        ) {
          bucket.earliestUnpaidDueDate = bill.dueDate;
        }
      } else {
        bucket.inCyclePaid += amount;
      }
      if (
        bill.dueDate &&
        (!bucket.earliestAnyDueDate || bill.dueDate < bucket.earliestAnyDueDate)
      ) {
        bucket.earliestAnyDueDate = bill.dueDate;
      }
      for (const sp of matchingSplits) {
        if (sp.person !== 'ตัวเอง' && !sp.settled) {
          bucket.pendingOthers += Number(sp.amount) || 0;
        }
      }
      if (!bucket.cycleStartDate && bill.cycleStartDate) {
        bucket.cycleStartDate = bill.cycleStartDate;
      }
      if (!bucket.statementDate && bill.statementDate) {
        bucket.statementDate = bill.statementDate;
      }
    }
  }

  const buckets = Array.from(map.values())
    .filter((b) => b.inCycleCount > 0 || b.postCutoffCount > 0)
    .sort((a, b) => {
      const dueA =
        a.inCycleUnpaid > 0 ? a.earliestUnpaidDueDate || a.earliestAnyDueDate : a.earliestAnyDueDate;
      const dueB =
        b.inCycleUnpaid > 0 ? b.earliestUnpaidDueDate || b.earliestAnyDueDate : b.earliestAnyDueDate;
      if (dueA && dueB && dueA !== dueB) {
        return dueA.localeCompare(dueB);
      }
      return b.inCycleTotal - a.inCycleTotal;
    });

  if (buckets.length === 0) return null;

  const grandInCycle = buckets.reduce((acc, b) => acc + b.inCycleTotal, 0);
  const grandUnpaid = buckets.reduce((acc, b) => acc + b.inCycleUnpaid, 0);
  const grandPostCutoff = buckets.reduce((acc, b) => acc + b.postCutoffTotal, 0);
  const grandPostCutoffCount = buckets.reduce((acc, b) => acc + b.postCutoffCount, 0);

  const handleConfirmPay = async (bucket: ProviderBucket) => {
    if (payingProvider || bucket.unpaidInCycleBills.length === 0) return;
    setPayingProvider(bucket.provider);
    setConfirmProvider(null);
    try {
      await onMarkProviderPaid(bucket.provider, bucket.unpaidInCycleBills);
    } catch (err) {
      console.error('Failed to mark provider bills paid:', err);
    } finally {
      setPayingProvider(null);
    }
  };

  return (
    <div className="rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] p-3.5 space-y-3">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-6 h-6 rounded-md bg-blue-500/12 border border-blue-400/25 flex items-center justify-center shrink-0">
            <CreditCard className="w-3.5 h-3.5 text-blue-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h2 className="text-xs font-semibold text-[#F5F5F7] truncate">
                สรุปยอดรอบตัดบิลตามผู้ให้บริการ
                {selectedMonth !== 'ทั้งหมด' ? ` · ${formatThaiMonth(selectedMonth)}` : ''}
              </h2>
              {personFilter !== 'ทั้งหมด' && (
                <span
                  className={`px-1.5 py-0.5 rounded-sm text-[10px] font-medium border shrink-0 ${BILL_PERSON_STYLES[personFilter]}`}
                >
                  เฉพาะ: {personFilter}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#8E8E93]">
              แยกยอดในรอบตัดบิลกับยอดหลังตัดรอบชัดเจน · แตะการ์ดเพื่อกรองรายการ
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="px-2.5 py-1 rounded-md bg-[#121212] border border-[#2C2C2E] flex items-center gap-1.5">
            <span className="text-[11px] text-[#8E8E93]">รวมในรอบ:</span>
            <span className="font-semibold text-emerald-300 tabular-nums">
              {formatBaht(grandInCycle)}
            </span>
            {grandUnpaid > 0 && grandUnpaid < grandInCycle && (
              <span className="text-[10px] text-amber-300 tabular-nums">
                (รอจ่าย {formatBaht(grandUnpaid)})
              </span>
            )}
          </div>
          {grandPostCutoff > 0 && (
            <div className="px-2.5 py-1 rounded-md bg-violet-500/10 border border-violet-400/30 flex items-center gap-1.5">
              <span className="text-[11px] text-violet-200">
                หลังตัดรอบ ({grandPostCutoffCount}):
              </span>
              <span className="font-semibold text-violet-200 tabular-nums">
                {formatBaht(grandPostCutoff)}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Per-Provider Cards (Horizontal Swipe Carousel on Mobile < sm, 5 per row on Desktop) */}
      <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-1 -mx-1 px-1 no-scrollbar sm:mx-0 sm:px-0 sm:pb-0 sm:grid sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 sm:gap-2">
        {buckets.map((b) => {
          const isSelected = activeProvider === b.provider;
          const displayDueDate =
            b.inCycleUnpaid > 0
              ? b.earliestUnpaidDueDate || b.earliestAnyDueDate
              : b.earliestAnyDueDate;
          const dueDays = displayDueDate ? daysUntil(displayDueDate) : null;
          const overdue = b.inCycleUnpaid > 0 && dueDays !== null && dueDays < 0;
          const dueUrgent = b.inCycleUnpaid > 0 && dueDays !== null && dueDays >= 0 && dueDays <= 3;
          const dueSoon = b.inCycleUnpaid > 0 && dueDays !== null && dueDays > 3 && dueDays <= 7;

          const isConfirming = confirmProvider === b.provider;
          const isPaying = payingProvider === b.provider;

          const dueBadgeText =
            overdue && dueDays !== null
              ? `เลย ${Math.abs(dueDays)} วัน`
              : dueDays === 0 && b.inCycleUnpaid > 0
                ? 'วันนี้!'
                : dueDays === 1 && b.inCycleUnpaid > 0
                  ? 'พรุ่งนี้!'
                  : (dueUrgent || dueSoon) && dueDays !== null
                    ? `อีก ${dueDays} วัน`
                    : null;

          return (
            <div
              key={b.provider}
              onClick={() =>
                onSelectProvider(
                  isSelected && activeCutoff !== 'post_cutoff' ? 'ทั้งหมด' : b.provider,
                  'ทั้งหมด'
                )
              }
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectProvider(
                    isSelected && activeCutoff !== 'post_cutoff' ? 'ทั้งหมด' : b.provider,
                    'ทั้งหมด'
                  );
                }
              }}
              className={`min-w-[235px] sm:min-w-0 snap-start shrink-0 sm:shrink rounded-lg p-2.5 border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                isSelected
                  ? 'bg-emerald-500/[0.08] border-emerald-400/70 ring-1 ring-emerald-400/35'
                  : overdue
                    ? 'bg-rose-500/[0.07] border-rose-500/80 ring-1 ring-rose-500/40 shadow-[0_0_16px_-4px_rgba(244,63,94,0.35)]'
                    : dueUrgent
                      ? 'bg-amber-500/[0.07] border-amber-400/85 ring-1 ring-amber-400/40 shadow-[0_0_16px_-4px_rgba(251,191,36,0.35)]'
                      : dueSoon
                        ? 'bg-amber-500/[0.04] border-amber-400/55 ring-1 ring-amber-400/20'
                        : 'bg-[#161618] border-[#2C2C2E] hover:border-[#48484A]'
              }`}
            >
              {/* Top: Provider + Due Date + Urgent Pill */}
              <div className="min-w-0">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        b.isShopee ? 'bg-orange-400' : 'bg-emerald-400'
                      }`}
                    />
                    <span className="text-xs font-semibold text-[#F5F5F7] truncate" title={b.provider}>
                      {b.provider}
                    </span>
                  </div>
                  {dueBadgeText && (
                    <span
                      className={`px-1.5 py-0.5 rounded-sm text-[10px] font-semibold shrink-0 border ${
                        overdue
                          ? 'bg-rose-500/20 text-rose-200 border-rose-400/40'
                          : 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                      }`}
                    >
                      {dueBadgeText}
                    </span>
                  )}
                </div>
                {displayDueDate && (
                  <p
                    className={`mt-1 text-[10px] truncate ${
                      overdue
                        ? 'text-rose-300 font-medium'
                        : dueUrgent || dueSoon
                          ? 'text-amber-300 font-medium'
                          : 'text-[#8E8E93]'
                    }`}
                  >
                    จ่ายไม่เกิน {formatThaiDate(displayDueDate)}
                  </p>
                )}
              </div>

              {/* Middle: Current Cycle Total */}
              <div className="pt-1.5 border-t border-[#2C2C2E]/70 space-y-0.5">
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-[10px] text-[#8E8E93]">
                    ในรอบ ({b.inCycleCount})
                  </span>
                  {b.inCycleUnpaid > 0 ? (
                    <span className="text-[10px] text-amber-300 font-medium tabular-nums truncate">
                      รอจ่าย {formatBaht(b.inCycleUnpaid)}
                    </span>
                  ) : b.inCycleCount > 0 ? (
                    <span className="text-[10px] text-emerald-400 font-medium">จ่ายครบ</span>
                  ) : null}
                </div>
                <div className="flex items-baseline justify-between gap-1">
                  <span className="text-sm font-bold text-[#F5F5F7] tabular-nums">
                    {formatBaht(b.inCycleTotal)}
                  </span>
                  {b.pendingOthers > 0 && (
                    <span className="text-[10px] text-[#98989D] tabular-nums truncate">
                      เก็บ {formatBaht(b.pendingOthers)}
                    </span>
                  )}
                </div>
              </div>

              {/* Bottom Actions: Mark All Unpaid Child Bills Paid (only in all-person mode) + Post-Cutoff Strip */}
              <div className="space-y-1.5">
                {canEdit && personFilter === 'ทั้งหมด' && b.unpaidInCycleBills.length > 0 && (
                  isConfirming ? (
                    <div
                      onClick={(e) => e.stopPropagation()}
                      className="flex items-center gap-1"
                    >
                      <button
                        type="button"
                        disabled={isPaying}
                        onClick={() => void handleConfirmPay(b)}
                        className="flex-1 h-9 sm:h-7 px-2 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-[11px] sm:text-[10px] font-semibold text-emerald-200 inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3 h-3 shrink-0" />
                        <span className="truncate">
                          {isPaying
                            ? 'กำลังอัปเดต...'
                            : `ยืนยัน (${b.unpaidInCycleBills.length})`}
                        </span>
                      </button>
                      <button
                        type="button"
                        disabled={isPaying}
                        onClick={() => setConfirmProvider(null)}
                        className="h-9 w-9 sm:h-7 sm:w-7 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-[#98989D] hover:text-[#F5F5F7] inline-flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label="ยกเลิก"
                      >
                        <X className="w-3.5 h-3.5 sm:w-3 sm:h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(payingProvider)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmProvider(b.provider);
                      }}
                      className={`w-full h-9 sm:h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-50 ${
                        overdue || dueUrgent
                          ? 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200'
                          : 'bg-[#1C1C1E] hover:bg-emerald-500/12 border-[#2C2C2E] hover:border-emerald-400/40 text-[#D1D1D6] hover:text-emerald-200'
                      }`}
                    >
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>จ่ายบิลแล้ว</span>
                    </button>
                  )
                )}

                {b.postCutoffCount > 0 && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      const alreadyPost = isSelected && activeCutoff === 'post_cutoff';
                      onSelectProvider(
                        alreadyPost ? 'ทั้งหมด' : b.provider,
                        alreadyPost ? 'ทั้งหมด' : 'post_cutoff'
                      );
                    }}
                    className={`w-full px-2 py-1 rounded-md border flex items-center justify-between gap-1 text-[10px] cursor-pointer transition-colors ${
                      isSelected && activeCutoff === 'post_cutoff'
                        ? 'bg-violet-500/20 border-violet-400/60 text-violet-100'
                        : 'bg-violet-500/10 border-violet-400/25 hover:border-violet-400/50 text-violet-200'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1 truncate">
                      <CalendarClock className="w-3 h-3 shrink-0 text-violet-300" />
                      <span className="truncate">หลังตัดรอบ ({b.postCutoffCount})</span>
                    </span>
                    <span className="font-semibold tabular-nums shrink-0">
                      +{formatBaht(b.postCutoffTotal)}
                    </span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
