import { useMemo, useState } from 'react';
import {
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  Edit3,
  GitFork,
  Receipt,
  Users,
} from 'lucide-react';
import {
  BILL_PERSONS,
  BILL_PERSON_STYLES,
  BILL_STATUSES,
  BILL_STATUS_STYLES,
} from '../constants';
import {
  daysUntil,
  formatBaht,
  formatShortDayMonth,
  formatThaiDate,
  formatThaiMonth,
} from '../lib/format';
import type { Bill, BillPerson, BillSplit, BillStatus } from '../types';

type TreeGrouping = 'by_bill' | 'by_person';

interface BillsTreeViewProps {
  bills: Bill[];
  selectedMonth: string;
  personFilter: 'ทั้งหมด' | BillPerson;
  canEdit?: boolean;
  onToggleSplitSettled: (bill: Bill, splitId: string) => void;
  onStatusChange: (bill: Bill, nextStatus: BillStatus) => void;
  onEditBill: (bill: Bill) => void;
}

const PERSON_DOT_COLORS: Record<BillPerson, string> = {
  ตัวเอง: 'bg-slate-400',
  แฟน: 'bg-pink-400',
  แม่: 'bg-violet-400',
  อื่นๆ: 'bg-slate-500',
};

const PERSON_BRANCH_COLORS: Record<BillPerson, string> = {
  ตัวเอง: 'border-slate-500/40',
  แฟน: 'border-pink-400/40',
  แม่: 'border-violet-400/40',
  อื่นๆ: 'border-slate-600/40',
};

export function BillsTreeView({
  bills,
  selectedMonth,
  personFilter,
  canEdit = true,
  onToggleSplitSettled,
  onStatusChange,
  onEditBill,
}: BillsTreeViewProps) {
  const [grouping, setGrouping] = useState<TreeGrouping>('by_bill');
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  const getBillDisplayAmount = (bill: Bill) => {
    if (personFilter === 'ทั้งหมด') return Number(bill.totalAmount) || 0;
    return bill.splits
      .filter((sp) => sp.person === personFilter)
      .reduce((sum, sp) => sum + (Number(sp.amount) || 0), 0);
  };

  const totalAmount = useMemo(
    () =>
      bills.reduce((sum, b) => {
        if (personFilter === 'ทั้งหมด') return sum + (Number(b.totalAmount) || 0);
        return (
          sum +
          b.splits
            .filter((sp) => sp.person === personFilter)
            .reduce((s, sp) => s + (Number(sp.amount) || 0), 0)
        );
      }, 0),
    [bills, personFilter]
  );

  const totalPendingOthers = useMemo(() => {
    let sum = 0;
    for (const bill of bills) {
      for (const sp of bill.splits) {
        if (personFilter !== 'ทั้งหมด' && sp.person !== personFilter) continue;
        if (sp.person !== 'ตัวเอง' && !sp.settled) {
          sum += Number(sp.amount) || 0;
        }
      }
    }
    return sum;
  }, [bills, personFilter]);

  const personBranches = useMemo(() => {
    const map = new Map<
      BillPerson,
      {
        person: BillPerson;
        total: number;
        pending: number;
        entries: { bill: Bill; split: BillSplit }[];
      }
    >();

    for (const p of BILL_PERSONS) {
      map.set(p, { person: p, total: 0, pending: 0, entries: [] });
    }

    for (const bill of bills) {
      for (const sp of bill.splits) {
        if (personFilter !== 'ทั้งหมด' && sp.person !== personFilter) continue;
        const bucket = map.get(sp.person);
        if (!bucket) continue;
        bucket.total += Number(sp.amount) || 0;
        if (!sp.settled) bucket.pending += Number(sp.amount) || 0;
        bucket.entries.push({ bill, split: sp });
      }
    }

    return Array.from(map.values()).filter((b) => b.entries.length > 0);
  }, [bills, personFilter]);

  const toggleCollapse = (key: string) => {
    setCollapsedIds((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllCollapsed = (collapsed: boolean) => {
    const next: Record<string, boolean> = {};
    if (grouping === 'by_bill') {
      for (const b of bills) next[`bill:${b.id}`] = collapsed;
    } else {
      for (const p of personBranches) next[`person:${p.person}`] = collapsed;
    }
    setCollapsedIds(next);
  };

  const monthLabel =
    selectedMonth === 'ทั้งหมด' ? 'ทุกเดือน' : formatThaiMonth(selectedMonth);

  return (
    <div className="rounded-lg border border-[#2C2C2E] border-t-2 border-t-emerald-400/60 bg-[#1C1C1E] overflow-hidden shadow-sm shadow-black/20">
      {/* Tree Toolbar */}
      <div className="px-4 py-2.5 bg-[#222225] border-b border-[#2C2C2E] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <GitFork className="w-3.5 h-3.5 text-emerald-400" />
          <span className="text-xs font-medium text-[#D1D1D6]">แผนภาพความสัมพันธ์ (Tree)</span>
          <div className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#171719] border border-[#2C2C2E] ml-1">
            <button
              type="button"
              onClick={() => setGrouping('by_bill')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] font-medium transition-colors cursor-pointer ${
                grouping === 'by_bill'
                  ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/30'
                  : 'border border-transparent text-[#98989D] hover:text-[#F5F5F7]'
              }`}
            >
              <Building2 className="w-3 h-3" />
              <span>บิล → คนหาร</span>
            </button>
            <button
              type="button"
              onClick={() => setGrouping('by_person')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-sm text-[11px] font-medium transition-colors cursor-pointer ${
                grouping === 'by_person'
                  ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/30'
                  : 'border border-transparent text-[#98989D] hover:text-[#F5F5F7]'
              }`}
            >
              <Users className="w-3 h-3" />
              <span>คน → รายการบิล</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setAllCollapsed(false)}
            className="px-2 py-1 rounded-sm bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-[#98989D] hover:text-[#F5F5F7] cursor-pointer"
          >
            ขยายทั้งหมด
          </button>
          <button
            type="button"
            onClick={() => setAllCollapsed(true)}
            className="px-2 py-1 rounded-sm bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-[#98989D] hover:text-[#F5F5F7] cursor-pointer"
          >
            ย่อทั้งหมด
          </button>
        </div>
      </div>

      {/* Tree Canvas */}
      <div className="p-4 sm:p-5 bg-[#151517] overflow-x-auto">
        {/* Root Node */}
        <div className="inline-flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-lg bg-[#1C1C1E] border border-emerald-400/40 shadow-sm">
          <div className="w-8 h-8 rounded-md bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
            <Receipt className="w-4 h-4 text-emerald-400" />
          </div>
          <div>
            <p className="text-xs font-semibold text-[#F5F5F7]">
              สรุปรอบบิล · {monthLabel}
              {personFilter !== 'ทั้งหมด' ? ` · เฉพาะ ${personFilter}` : ''}
            </p>
            <p className="text-[11px] text-[#98989D] mt-0.5">
              {bills.length} บิล · {personFilter !== 'ทั้งหมด' ? `ยอดของ${personFilter}` : 'ยอดรวม'}{' '}
              <strong className="text-emerald-300 tabular-nums">{formatBaht(totalAmount)}</strong>
              {totalPendingOthers > 0 && (
                <span>
                  {' '}
                  · ค้างโอนคืน{' '}
                  <strong className="text-amber-300 tabular-nums">
                    {formatBaht(totalPendingOthers)}
                  </strong>
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Mode 1: Bill -> Person Splits */}
        {grouping === 'by_bill' ? (
          <div className="ml-4 sm:ml-6 pl-5 sm:pl-7 border-l-2 border-[#3A3A3C] pt-4 space-y-4">
            {bills.map((bill) => {
              const collapseKey = `bill:${bill.id}`;
              const isCollapsed = Boolean(collapsedIds[collapseKey]);
              const visibleSplits =
                personFilter === 'ทั้งหมด'
                  ? bill.splits
                  : bill.splits.filter((sp) => sp.person === personFilter);

              const dueDays = bill.dueDate ? daysUntil(bill.dueDate) : null;
              const isOverdue = bill.status === 'รอจ่าย' && dueDays !== null && dueDays < 0;
              const isDueSoon =
                bill.status === 'รอจ่าย' && dueDays !== null && dueDays >= 0 && dueDays <= 5;
              const isCleared = bill.status === 'เคลียร์ยอดครบแล้ว';

              return (
                <div key={bill.id} className="relative">
                  {/* Horizontal connector from root trunk to bill node */}
                  <span
                    aria-hidden="true"
                    className="absolute -left-5 sm:-left-7 top-5 w-5 sm:w-7 h-0.5 bg-[#3A3A3C]"
                  />

                  {/* Level 1: Bill Node */}
                  <div
                    className={`rounded-lg bg-[#1C1C1E] border transition-colors ${
                      isOverdue
                        ? 'border-rose-500/45'
                        : isDueSoon
                          ? 'border-amber-400/45'
                          : 'border-[#2C2C2E] hover:border-[#48484A]'
                    } ${isCleared ? 'opacity-70 hover:opacity-100' : ''}`}
                  >
                    <div className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <button
                          type="button"
                          onClick={() => toggleCollapse(collapseKey)}
                          className="p-1 rounded-sm bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-[#98989D] hover:text-[#F5F5F7] cursor-pointer shrink-0"
                          aria-label={isCollapsed ? 'ขยายรายการ' : 'ย่อรายการ'}
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-semibold text-[#F5F5F7] truncate">
                              {bill.title}
                            </span>
                            {bill.provider && (
                              <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-medium bg-[#171719] border border-[#2C2C2E] text-[#D1D1D6]">
                                {bill.provider}
                              </span>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#98989D] mt-0.5">
                            {bill.cycleStartDate && bill.statementDate && (
                              <span>
                                รอบใช้ {formatShortDayMonth(bill.cycleStartDate)} –{' '}
                                {formatShortDayMonth(bill.statementDate)}
                              </span>
                            )}
                            {bill.dueDate && (
                              <span
                                className={
                                  isOverdue
                                    ? 'text-rose-300 font-medium'
                                    : isDueSoon
                                      ? 'text-amber-300 font-medium'
                                      : ''
                                }
                              >
                                จ่ายไม่เกิน {formatThaiDate(bill.dueDate)}
                              </span>
                            )}
                            <span className="text-[#6E6E73]">
                              ({visibleSplits.length} รายการย่อย)
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <div className="text-right">
                          <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums">
                            {formatBaht(getBillDisplayAmount(bill))}
                          </span>
                          {personFilter !== 'ทั้งหมด' && bill.splits.length > visibleSplits.length && (
                            <p className="text-[10px] text-[#6E6E73] tabular-nums">
                              จากบิลรวม {formatBaht(bill.totalAmount)}
                            </p>
                          )}
                        </div>

                        {canEdit ? (
                          <div className="relative inline-flex items-center">
                            <select
                              aria-label={`เปลี่ยนสถานะบิล ${bill.title}`}
                              value={bill.status}
                              onChange={(e) =>
                                onStatusChange(bill, e.target.value as BillStatus)
                              }
                              className={`appearance-none h-9 sm:h-7 min-w-[152px] sm:min-w-[144px] pl-2.5 pr-7 rounded-sm text-[11px] font-medium border cursor-pointer focus:outline-none transition-colors ${BILL_STATUS_STYLES[bill.status]}`}
                            >
                              {BILL_STATUSES.map((st) => (
                                <option
                                  key={st}
                                  value={st}
                                  className="bg-[#1C1C1E] text-[#F5F5F7]"
                                >
                                  {st}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-3 h-3 pointer-events-none absolute right-1.5 opacity-75" />
                          </div>
                        ) : (
                          <span
                            className={`h-7 px-2.5 rounded-sm text-[11px] font-medium border inline-flex items-center ${BILL_STATUS_STYLES[bill.status]}`}
                          >
                            {bill.status}
                          </span>
                        )}

                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEditBill(bill)}
                            className="p-2 sm:p-1.5 rounded-md bg-[#222225] border border-[#2C2C2E] hover:border-[#48484A] text-[#D1D1D6] hover:text-[#F5F5F7] transition-colors cursor-pointer"
                            title="แก้ไขบิล"
                            aria-label={`แก้ไข ${bill.title}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Level 2: Split-Person Child Nodes */}
                  {!isCollapsed && visibleSplits.length > 0 && (
                    <div className="ml-5 sm:ml-7 pl-5 sm:pl-6 border-l-2 border-[#2C2C2E] pt-2.5 space-y-2">
                      {visibleSplits.map((sp) => {
                        const pct =
                          bill.totalAmount > 0
                            ? Math.round((sp.amount / bill.totalAmount) * 100)
                            : 0;
                        return (
                          <div key={sp.id} className="relative">
                            <span
                              aria-hidden="true"
                              className="absolute -left-5 sm:-left-6 top-4 w-5 sm:w-6 h-0.5 bg-[#2C2C2E]"
                            />
                            <div
                              className={`px-3 py-2 rounded-md bg-[#19191B] border ${PERSON_BRANCH_COLORS[sp.person]} flex flex-wrap items-center justify-between gap-2`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-2 h-2 rounded-full shrink-0 ${PERSON_DOT_COLORS[sp.person]}`}
                                />
                                <span
                                  className={`px-1.5 py-0.5 rounded-sm text-[10px] font-medium border shrink-0 ${BILL_PERSON_STYLES[sp.person]}`}
                                >
                                  {sp.person}
                                </span>
                                <span className="text-xs text-[#D1D1D6] truncate">
                                  {sp.note || 'ไม่ระบุรายละเอียด'}
                                </span>
                                <span className="text-[10px] text-[#6E6E73] tabular-nums">
                                  ({pct}%)
                                </span>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="text-xs font-semibold text-[#F5F5F7] tabular-nums">
                                  {formatBaht(sp.amount)}
                                </span>
                                {canEdit ? (
                                  <button
                                    type="button"
                                    aria-pressed={sp.settled}
                                    aria-label={`สลับสถานะโอนคืนของ ${sp.person} รายการ ${bill.title}`}
                                    onClick={() => onToggleSplitSettled(bill, sp.id)}
                                    className={`h-8 sm:h-6 w-[88px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all active:scale-95 cursor-pointer ${
                                      sp.settled
                                        ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25 hover:border-emerald-400/50'
                                        : 'bg-[#171719] text-amber-300 border-amber-500/30 hover:border-amber-400/60'
                                    }`}
                                  >
                                    {sp.settled && <Check className="w-2.5 h-2.5 shrink-0" />}
                                    <span>{sp.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}</span>
                                  </button>
                                ) : (
                                  <span
                                    className={`h-7 sm:h-6 w-[88px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                      sp.settled
                                        ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                                        : 'bg-[#171719] text-amber-300 border-amber-500/30'
                                    }`}
                                  >
                                    {sp.settled && <Check className="w-2.5 h-2.5 shrink-0" />}
                                    <span>{sp.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          /* Mode 2: Person -> Bills */
          <div className="ml-4 sm:ml-6 pl-5 sm:pl-7 border-l-2 border-[#3A3A3C] pt-4 space-y-4">
            {personBranches.map((branch) => {
              const collapseKey = `person:${branch.person}`;
              const isCollapsed = Boolean(collapsedIds[collapseKey]);
              const isSelf = branch.person === 'ตัวเอง';

              return (
                <div key={branch.person} className="relative">
                  <span
                    aria-hidden="true"
                    className="absolute -left-5 sm:-left-7 top-5 w-5 sm:w-7 h-0.5 bg-[#3A3A3C]"
                  />

                  {/* Level 1: Person Node */}
                  <div
                    className={`rounded-lg bg-[#1C1C1E] border ${
                      !isSelf && branch.pending > 0
                        ? 'border-amber-500/40'
                        : 'border-[#2C2C2E]'
                    }`}
                  >
                    <div className="px-3.5 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => toggleCollapse(collapseKey)}
                          className="p-1 rounded-sm bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-[#98989D] hover:text-[#F5F5F7] cursor-pointer"
                          aria-label={isCollapsed ? 'ขยายรายการ' : 'ย่อรายการ'}
                        >
                          {isCollapsed ? (
                            <ChevronRight className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <span
                          className={`w-2.5 h-2.5 rounded-full ${PERSON_DOT_COLORS[branch.person]}`}
                        />
                        <span
                          className={`px-2 py-0.5 rounded-sm text-xs font-medium border ${BILL_PERSON_STYLES[branch.person]}`}
                        >
                          {branch.person}
                        </span>
                        <span className="text-xs text-[#98989D]">
                          ({branch.entries.length} รายการ)
                        </span>
                      </div>

                      <div className="flex items-center gap-3">
                        {!isSelf && branch.pending > 0 && (
                          <span className="px-2 py-0.5 rounded-sm text-[11px] font-medium bg-amber-500/12 text-amber-300 border border-amber-500/25 tabular-nums">
                            ค้างโอนคืน {formatBaht(branch.pending)}
                          </span>
                        )}
                        {!isSelf && branch.pending === 0 && (
                          <span className="px-2 py-0.5 rounded-sm text-[11px] font-medium bg-emerald-500/12 text-emerald-300 border border-emerald-500/25">
                            โอนคืนครบแล้ว
                          </span>
                        )}
                        <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums">
                          {formatBaht(branch.total)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Level 2: Bill Split Nodes under Person */}
                  {!isCollapsed && (
                    <div className="ml-5 sm:ml-7 pl-5 sm:pl-6 border-l-2 border-[#2C2C2E] pt-2.5 space-y-2">
                      {branch.entries.map(({ bill, split }) => (
                          <div key={`${bill.id}:${split.id}`} className="relative">
                            <span
                              aria-hidden="true"
                              className="absolute -left-5 sm:-left-6 top-4 w-5 sm:w-6 h-0.5 bg-[#2C2C2E]"
                            />
                            <div className="px-3 py-2 rounded-md bg-[#19191B] border border-[#2C2C2E] hover:border-[#48484A] flex flex-wrap items-center justify-between gap-2 transition-colors">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-medium text-[#F5F5F7]">
                                    {bill.title}
                                  </span>
                                  {bill.provider && (
                                    <span className="px-1.5 py-0.5 rounded-sm text-[10px] bg-[#171719] border border-[#2C2C2E] text-[#98989D]">
                                      {bill.provider}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-[#98989D] mt-0.5 truncate">
                                  {split.note || 'ไม่ระบุรายละเอียด'}
                                  {bill.dueDate && ` · จ่ายไม่เกิน ${formatThaiDate(bill.dueDate)}`}
                                </p>
                              </div>

                              <div className="flex items-center gap-2.5 shrink-0">
                                <span className="text-xs font-semibold text-[#F5F5F7] tabular-nums">
                                  {formatBaht(split.amount)}
                                </span>
                                {canEdit ? (
                                  <button
                                    type="button"
                                    aria-pressed={split.settled}
                                    aria-label={`สลับสถานะโอนคืนของ ${split.person} รายการ ${bill.title}`}
                                    onClick={() => onToggleSplitSettled(bill, split.id)}
                                    className={`h-8 sm:h-6 w-[88px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all active:scale-95 cursor-pointer ${
                                      split.settled
                                        ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25 hover:border-emerald-400/50'
                                        : 'bg-[#171719] text-amber-300 border-amber-500/30 hover:border-amber-400/60'
                                    }`}
                                  >
                                    {split.settled && <Check className="w-2.5 h-2.5 shrink-0" />}
                                    <span>{split.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}</span>
                                  </button>
                                ) : (
                                  <span
                                    className={`h-7 sm:h-6 w-[88px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                      split.settled
                                        ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                                        : 'bg-[#171719] text-amber-300 border-amber-500/30'
                                    }`}
                                  >
                                    {split.settled && <Check className="w-2.5 h-2.5 shrink-0" />}
                                    <span>{split.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
