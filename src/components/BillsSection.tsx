import { useMemo, useState } from 'react';
import {
  CalendarRange,
  Check,
  ChevronDown,
  Download,
  Edit3,
  GitFork,
  History,
  Plus,
  Receipt,
  Search,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import {
  BILL_PERSONS,
  BILL_PERSON_STYLES,
  BILL_STATUSES,
  BILL_STATUS_STYLES,
} from '../constants';
import {
  CREDIT_CARD_PRESETS,
  currentYearMonth,
  daysUntil,
  downloadCsv,
  formatBaht,
  formatShortDayMonth,
  formatThaiDate,
  formatThaiMonth,
  getEffectiveBillingMonth,
  isBillAfterCutoff,
  isBillVisibleInMonth,
  nextYearMonth,
  stripPostCutoffTag,
} from '../lib/format';
import type { Bill, BillInput, BillPerson, BillStatus } from '../types';
import { BillFormModal } from './BillFormModal';
import { BillsHistoryView } from './BillsHistoryView';
import { BillsProviderSummary } from './BillsProviderSummary';
import { BillsTreeView } from './BillsTreeView';
import { InstallmentFormModal } from './InstallmentFormModal';
import { LoadingState } from './LoadingState';

interface BillsSectionProps {
  items: Bill[];
  loading: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onCreate: (input: BillInput) => Promise<void>;
  onCreateMany: (inputs: BillInput[]) => Promise<void>;
  onUpdate: (
    id: string,
    inputOrUpdater: BillInput | ((latest: Bill) => BillInput)
  ) => Promise<void>;
  onBatchUpdate?: (
    updates: Array<{ id: string; input: BillInput }>,
    label?: string
  ) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

const PERSON_SUMMARY_LABELS: Record<BillPerson, string> = {
  ตัวเอง: 'ส่วนของตัวเอง',
  แฟน: 'เก็บจากแฟน',
  แม่: 'เก็บจากแม่',
  อื่นๆ: 'อื่นๆ',
};

const PERSON_DOT_COLORS: Record<BillPerson, string> = {
  ตัวเอง: 'bg-slate-400',
  แฟน: 'bg-pink-400',
  แม่: 'bg-violet-400',
  อื่นๆ: 'bg-slate-500',
};

function getBillAmountForPerson(bill: Bill, personFilter: 'ทั้งหมด' | BillPerson): number {
  if (personFilter === 'ทั้งหมด') return Number(bill.totalAmount) || 0;
  return bill.splits
    .filter((sp) => sp.person === personFilter)
    .reduce((sum, sp) => sum + (Number(sp.amount) || 0), 0);
}

export function BillsSection({
  items,
  loading,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  onCreate,
  onCreateMany,
  onUpdate,
  onBatchUpdate,
  onDelete,
}: BillsSectionProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>(currentYearMonth());
  const [personFilter, setPersonFilter] = useState<'ทั้งหมด' | BillPerson>('ทั้งหมด');
  const [providerFilter, setProviderFilter] = useState<string>('ทั้งหมด');
  const [statusFilter, setStatusFilter] = useState<'ทั้งหมด' | BillStatus>('ทั้งหมด');
  const [cutoffFilter, setCutoffFilter] = useState<'ทั้งหมด' | 'in_cycle' | 'post_cutoff'>('in_cycle');
  const [search, setSearch] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'tree'>('table');
  const [showHistory, setShowHistory] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [installmentOpen, setInstallmentOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Bill | null>(null);
  const [quickProvider, setQuickProvider] = useState<string | undefined>(undefined);

  const openQuickAdd = (providerKey?: string) => {
    setEditingItem(null);
    setQuickProvider(providerKey);
    setFormOpen(true);
  };

  const thisMonth = currentYearMonth();
  const upcomingMonth = nextYearMonth(thisMonth);

  // Separate active (current & upcoming cycles) from past-month archived history
  const activeItems = useMemo(() => {
    return items.filter((b) => {
      const eff = getEffectiveBillingMonth(b);
      return !eff || eff >= thisMonth;
    });
  }, [items, thisMonth]);

  const historyItems = useMemo(() => {
    return items.filter((b) => {
      const eff = getEffectiveBillingMonth(b);
      return Boolean(eff && eff < thisMonth);
    });
  }, [items, thisMonth]);

  const billsInSelectedMonth = useMemo(() => {
    return activeItems.filter((b) => isBillVisibleInMonth(b, selectedMonth));
  }, [activeItems, selectedMonth]);

  const availableProviders = useMemo(() => {
    const set = new Set<string>();
    for (const b of billsInSelectedMonth) {
      if (b.provider) set.add(b.provider);
    }
    if (providerFilter !== 'ทั้งหมด') {
      set.add(providerFilter);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'en'));
  }, [billsInSelectedMonth, providerFilter]);

  const availableStatuses = useMemo(() => {
    const present = new Set(billsInSelectedMonth.map((b) => b.status));
    if (statusFilter !== 'ทั้งหมด') present.add(statusFilter);
    return BILL_STATUSES.filter((s) => present.has(s));
  }, [billsInSelectedMonth, statusFilter]);

  const monthItems = useMemo(() => {
    return billsInSelectedMonth.filter((b) => {
      if (providerFilter !== 'ทั้งหมด' && b.provider !== providerFilter) return false;
      return true;
    });
  }, [billsInSelectedMonth, providerFilter]);

  const summary = useMemo(() => {
    let inCycleTotal = 0;
    let inCycleCount = 0;
    let postCutoffTotal = 0;
    let postCutoffCount = 0;
    const byPerson: Record<BillPerson, { total: number; pending: number }> = {
      ตัวเอง: { total: 0, pending: 0 },
      แฟน: { total: 0, pending: 0 },
      แม่: { total: 0, pending: 0 },
      อื่นๆ: { total: 0, pending: 0 },
    };

    for (const bill of monthItems) {
      const afterCutoff = isBillAfterCutoff(bill, selectedMonth);

      if (!afterCutoff) {
        for (const sp of bill.splits) {
          const bucket = byPerson[sp.person] ?? byPerson['อื่นๆ'];
          bucket.total += Number(sp.amount) || 0;
          if (!sp.settled) {
            bucket.pending += Number(sp.amount) || 0;
          }
        }
      }

      const matchesPerson =
        personFilter === 'ทั้งหมด' || bill.splits.some((sp) => sp.person === personFilter);
      if (!matchesPerson) continue;

      const amount = getBillAmountForPerson(bill, personFilter);
      if (afterCutoff) {
        postCutoffTotal += amount;
        postCutoffCount += 1;
        continue;
      }
      inCycleTotal += amount;
      inCycleCount += 1;
    }

    return {
      total: inCycleTotal,
      inCycleCount,
      postCutoffTotal,
      postCutoffCount,
      byPerson,
    };
  }, [monthItems, selectedMonth, personFilter]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthItems.filter((bill) => {
      if (statusFilter !== 'ทั้งหมด' && bill.status !== statusFilter) return false;
      if (cutoffFilter !== 'ทั้งหมด') {
        const afterCutoff = isBillAfterCutoff(bill, selectedMonth);
        if (cutoffFilter === 'in_cycle' && afterCutoff) return false;
        if (cutoffFilter === 'post_cutoff' && !afterCutoff) return false;
      }
      if (
        personFilter !== 'ทั้งหมด' &&
        !bill.splits.some((sp) => sp.person === personFilter)
      ) {
        return false;
      }
      if (q) {
        const haystack = [
          bill.title,
          bill.provider,
          bill.notes,
          bill.splits.map((s) => `${s.person} ${s.note}`).join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [monthItems, statusFilter, cutoffFilter, selectedMonth, personFilter, search]);

  const filteredTotals = useMemo(() => {
    let inCycle = 0;
    let postCutoff = 0;
    for (const b of filteredItems) {
      const amt = getBillAmountForPerson(b, personFilter);
      if (isBillAfterCutoff(b, selectedMonth)) {
        postCutoff += amt;
      } else {
        inCycle += amt;
      }
    }
    return { inCycle, postCutoff, all: inCycle + postCutoff };
  }, [filteredItems, selectedMonth, personFilter]);

  const hasActiveFilters =
    Boolean(search.trim()) ||
    personFilter !== 'ทั้งหมด' ||
    providerFilter !== 'ทั้งหมด' ||
    statusFilter !== 'ทั้งหมด' ||
    cutoffFilter !== 'ทั้งหมด';

  const activeMobileFilterCount =
    (providerFilter !== 'ทั้งหมด' ? 1 : 0) +
    (statusFilter !== 'ทั้งหมด' ? 1 : 0);

  const handleStatusChange = (bill: Bill, nextStatus: BillStatus) => {
    if (!canEdit || bill.status === nextStatus) return;
    void onUpdate(bill.id, (latest) => ({
      title: latest.title,
      provider: latest.provider,
      billingMonth: latest.billingMonth,
      cycleStartDate: latest.cycleStartDate,
      statementDate: latest.statementDate,
      dueDate: latest.dueDate,
      totalAmount: latest.totalAmount,
      status: nextStatus,
      splits: latest.splits,
      notes: latest.notes,
    })).catch((err) => {
      console.error('Failed to update bill status:', err);
    });
  };

  const handleMarkProviderPaid = async (_provider: string, billsToPay: Bill[]) => {
    if (!canEdit) return;
    const unpaid = billsToPay.filter((b) => b.status === 'รอจ่าย');
    if (unpaid.length === 0) return;
    const updates = unpaid.map((bill) => ({
      id: bill.id,
      input: {
        title: bill.title,
        provider: bill.provider,
        billingMonth: bill.billingMonth,
        cycleStartDate: bill.cycleStartDate,
        statementDate: bill.statementDate,
        dueDate: bill.dueDate,
        totalAmount: bill.totalAmount,
        status: 'จ่ายแล้ว' as BillStatus,
        splits: bill.splits,
        notes: bill.notes,
      },
    }));
    if (onBatchUpdate) {
      await onBatchUpdate(updates, 'บันทึกจ่ายบิลแล้ว');
    } else {
      await Promise.all(updates.map((u) => onUpdate(u.id, u.input)));
    }
  };

  const handleToggleSplitSettled = (bill: Bill, splitId: string) => {
    if (!canEdit) return;
    void onUpdate(bill.id, (latest) => ({
      title: latest.title,
      provider: latest.provider,
      billingMonth: latest.billingMonth,
      cycleStartDate: latest.cycleStartDate,
      statementDate: latest.statementDate,
      dueDate: latest.dueDate,
      totalAmount: latest.totalAmount,
      status: latest.status,
      splits: latest.splits.map((sp) =>
        sp.id === splitId ? { ...sp, settled: !sp.settled } : sp
      ),
      notes: latest.notes,
    })).catch((err) => {
      console.error('Failed to toggle split settled state:', err);
    });
  };

  // Read-only status summary by provider (paid vs unpaid) for the active view
  const readOnlyPaymentStatus = useMemo(() => {
    const unpaidProviders = new Set<string>();
    const paidProviders = new Set<string>();
    let unpaidCount = 0;
    let paidCount = 0;

    const shortName = (prov: string) => {
      const preset = CREDIT_CARD_PRESETS.find((p) => p.key === prov);
      return preset ? preset.label : prov || 'อื่นๆ';
    };

    for (const b of billsInSelectedMonth) {
      if (cutoffFilter === 'in_cycle' && isBillAfterCutoff(b, selectedMonth)) continue;
      if (cutoffFilter === 'post_cutoff' && !isBillAfterCutoff(b, selectedMonth)) continue;
      if (
        personFilter !== 'ทั้งหมด' &&
        !b.splits.some((sp) => sp.person === personFilter)
      ) {
        continue;
      }
      const label = shortName(b.provider);
      if (b.status === 'รอจ่าย') {
        unpaidCount += 1;
        unpaidProviders.add(label);
      } else {
        paidCount += 1;
        paidProviders.add(label);
      }
    }
    // If a provider still has any unpaid bill, keep it in unpaid only
    for (const p of unpaidProviders) {
      paidProviders.delete(p);
    }
    return {
      unpaidList: Array.from(unpaidProviders),
      paidList: Array.from(paidProviders),
      unpaidCount,
      paidCount,
    };
  }, [billsInSelectedMonth, cutoffFilter, selectedMonth, personFilter]);

  const handleExportCsv = () => {
    const amountHeader =
      personFilter === 'ทั้งหมด' ? 'ยอดรวม (บาท)' : `ยอดของ${personFilter} (บาท)`;
    const headers = [
      'รอบบิล',
      'ช่วงรอบตัดบิล',
      'ชื่อบิล',
      'ผู้ให้บริการ',
      'วันเริ่มรอบใช้จ่าย',
      'วันตัดรอบบิล',
      'จ่ายไม่เกินวันที่',
      'สถานะบิล',
      amountHeader,
      'รายละเอียดการหารรายคน',
      'หมายเหตุ',
    ];
    const rows = filteredItems.map((b) => {
      const scopedSplits =
        personFilter === 'ทั้งหมด'
          ? b.splits
          : b.splits.filter((s) => s.person === personFilter);
      return [
        b.billingMonth,
        isBillAfterCutoff(b, selectedMonth) ? 'หลังตัดรอบ (ยกไปรอบหน้า)' : 'ในรอบตัดบิล',
        b.title,
        b.provider,
        b.cycleStartDate,
        b.statementDate,
        b.dueDate,
        b.status,
        getBillAmountForPerson(b, personFilter),
        scopedSplits
          .map(
            (s) =>
              `${s.person}: ${s.amount} (${s.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}${s.note ? ` - ${s.note}` : ''})`
          )
          .join(' | '),
        stripPostCutoffTag(b.notes),
      ];
    });
    const suffix = selectedMonth === 'ทั้งหมด' ? 'all' : selectedMonth;
    const personSuffix = personFilter === 'ทั้งหมด' ? '' : `-${personFilter}`;
    downloadCsv(`bookx-bills-${suffix}${personSuffix}.csv`, headers, rows);
  };

  const handleFormSubmit = async (input: BillInput, editingId?: string) => {
    if (editingId) {
      await onUpdate(editingId, input);
    } else {
      await onCreate(input);
    }
  };

  if (showHistory) {
    return (
      <>
        <BillsHistoryView
          historyItems={historyItems}
          canEdit={canEdit}
          onBack={() => setShowHistory(false)}
          onEditBill={(bill) => {
            if (!canEdit) return;
            setEditingItem(bill);
            setFormOpen(true);
          }}
        />
        <BillFormModal
          open={formOpen && (editingItem ? canEdit : canCreate)}
          editingItem={editingItem}
          defaultMonth={editingItem?.billingMonth || thisMonth}
          initialProvider={quickProvider}
          onClose={() => {
            setFormOpen(false);
            setEditingItem(null);
            setQuickProvider(undefined);
          }}
          onSubmit={handleFormSubmit}
          onSubmitMany={onCreateMany}
          onDelete={canDelete ? onDelete : undefined}
        />
      </>
    );
  }

  return (
    <section className="space-y-4">
      {/* Top Summary & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-emerald-500/12 border border-emerald-400/25 flex items-center justify-center shrink-0">
              <Receipt className="w-4 h-4 text-emerald-400" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-[#F5F5F7]">
              บิล / รายจ่าย
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-[#98989D]">
            ในรอบนี้
            {personFilter !== 'ทั้งหมด' && (
              <span className="ml-1 text-emerald-300 font-medium">(เฉพาะ {personFilter})</span>
            )}{' '}
            <strong className="text-[#F5F5F7] font-semibold">{summary.inCycleCount}</strong> รายการ ·{' '}
            <strong className="text-emerald-300 font-semibold tabular-nums">
              {formatBaht(summary.total)}
            </strong>
            {summary.postCutoffCount > 0 && (
              <>
                {' · '}
                <span className="text-violet-300 font-medium tabular-nums">
                  หลังตัดรอบ {summary.postCutoffCount} รายการ ({formatBaht(summary.postCutoffTotal)})
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={() => setShowHistory(true)}
            className="h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:bg-[#222225] hover:border-violet-400/45 text-xs font-medium text-[#D1D1D6] hover:text-violet-200 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-violet-300" />
            <span>ประวัติรอบก่อน</span>
            {historyItems.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-sm text-[10px] bg-violet-500/15 text-violet-200 tabular-nums">
                {historyItems.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:bg-[#222225] hover:border-[#48484A] disabled:opacity-40 text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ส่งออก CSV</span>
          </button>
          {canCreate && (
            <button
              type="button"
              onClick={() => openQuickAdd()}
              className="hidden md:inline-flex h-9 px-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/30 shadow-sm shadow-black/40 text-xs font-medium items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>เพิ่มบิล</span>
            </button>
          )}
        </div>
      </div>

      {/* Easy-Reach Quick Add Bar */}
      {canCreate && (
      <div className="px-3 py-2.5 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => openQuickAdd()}
            className="md:hidden h-9 px-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer shadow-sm"
          >
            <Plus className="w-4 h-4" />
            <span>เพิ่มบิล</span>
          </button>
          <span className="text-[11px] text-[#8E8E93] hidden md:inline mr-1 shrink-0">
            เพิ่มด่วนตามบัตร:
          </span>
          {[
            { key: 'KTC (Krungthai Card)', label: '+ KTC' },
            { key: 'Kasikornbank', label: '+ Kasikorn' },
            { key: 'TMBThanachart Bank (TTB)', label: '+ TTB' },
            { key: 'Shopee SPayLater', label: '+ SPayLater' },
            { key: 'SEasyCash', label: '+ SEasyCash' },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => openQuickAdd(item.key)}
              className="h-9 sm:h-8 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-blue-400/50 hover:text-[#F5F5F7] text-xs font-medium text-[#D1D1D6] whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setInstallmentOpen(true)}
            className="h-9 sm:h-8 px-3 rounded-md bg-violet-500/12 border border-violet-400/35 hover:bg-violet-500/20 hover:border-violet-400/60 text-xs font-semibold text-violet-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer sm:ml-auto"
          >
            <CalendarRange className="w-3.5 h-3.5" />
            <span>+ ผ่อนจ่าย (รายเดือน)</span>
          </button>
        </div>
      </div>
      )}

      {/* Per-Provider Statement Summary & Post-Cutoff Split */}
      {!loading && (
        <BillsProviderSummary
          allItems={activeItems}
          selectedMonth={selectedMonth}
          activeProvider={providerFilter}
          activeCutoff={cutoffFilter}
          personFilter={personFilter}
          canEdit={canEdit}
          onSelectProvider={(prov, nextCutoff) => {
            setProviderFilter(prov);
            if (nextCutoff === 'post_cutoff') {
              setCutoffFilter('post_cutoff');
            } else if (selectedMonth === thisMonth) {
              setCutoffFilter('in_cycle');
            } else if (nextCutoff) {
              setCutoffFilter(nextCutoff);
            }
          }}
          onMarkProviderPaid={handleMarkProviderPaid}
        />
      )}

      {/* Compact Per-Person Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {BILL_PERSONS.map((person) => {
          const data = summary.byPerson[person];
          const active = personFilter === person;
          const hasPending = person !== 'ตัวเอง' && data.pending > 0;
          return (
            <button
              key={person}
              type="button"
              onClick={() => setPersonFilter(active ? 'ทั้งหมด' : person)}
              className={`text-left px-3.5 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-emerald-500/[0.08] border-emerald-400/50 ring-1 ring-emerald-400/20'
                  : hasPending
                    ? 'bg-[#1C1C1E] border-amber-500/35 hover:bg-[#232326] hover:border-amber-400/50'
                    : 'bg-[#1C1C1E] border-[#2C2C2E] hover:bg-[#232326] hover:border-[#48484A]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-[#98989D]">{PERSON_SUMMARY_LABELS[person]}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-sm text-[10px] font-medium border ${BILL_PERSON_STYLES[person]}`}
                >
                  {person}
                </span>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-0.5 sm:gap-2 mt-1.5">
                <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums">
                  {formatBaht(data.total)}
                </span>
                <span className="text-[11px] truncate">
                  {person === 'ตัวเอง' ? (
                    <span className="text-[#6E6E73]">ส่วนตัว</span>
                  ) : data.pending > 0 ? (
                    <span className="text-amber-300 font-medium tabular-nums">
                      ค้าง {formatBaht(data.pending)}
                    </span>
                  ) : data.total > 0 ? (
                    <span className="text-emerald-400">ครบแล้ว</span>
                  ) : (
                    <span className="text-[#6E6E73]">—</span>
                  )}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Person Tabs + Read-Only Paid/Unpaid Summary Strip + Filter Bar */}
      <div className="space-y-2">
        <div className="w-full flex flex-col lg:flex-row lg:items-center justify-between gap-2 p-1 rounded-md bg-[#1A1A1C] border border-[#2C2C2E]">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(['ทั้งหมด', ...BILL_PERSONS] as const).map((tab) => {
              const active = personFilter === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setPersonFilter(tab)}
                  className={`flex-1 md:flex-initial min-h-[36px] px-3 py-1.5 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                    active
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/30'
                      : 'border-transparent text-[#98989D] hover:text-[#F5F5F7]'
                  }`}
                >
                  {tab === 'ทั้งหมด' ? 'ทุกคน' : tab}
                </button>
              );
            })}
          </div>

          {/* Read-only Paid vs Unpaid Provider Status */}
          {(readOnlyPaymentStatus.unpaidCount > 0 || readOnlyPaymentStatus.paidCount > 0) && (
            <div
              className="pointer-events-none select-none flex flex-wrap items-center gap-x-3 gap-y-1 px-2.5 py-1 text-[11px] border-t lg:border-t-0 lg:border-l border-[#2C2C2E]/80"
              aria-label="สรุปสถานะการจ่ายบิล (อ่านอย่างเดียว)"
            >
              <span className="inline-flex items-center gap-1.5 text-amber-300/90">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0" />
                <span className="text-[#8E8E93]">ยังไม่จ่าย:</span>
                <span className="font-medium text-amber-200">
                  {readOnlyPaymentStatus.unpaidList.length > 0
                    ? readOnlyPaymentStatus.unpaidList.join(', ')
                    : 'ไม่มี'}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-300/90">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
                <span className="text-[#8E8E93]">จ่ายแล้ว:</span>
                <span className="font-medium text-emerald-200">
                  {readOnlyPaymentStatus.paidList.length > 0
                    ? readOnlyPaymentStatus.paidList.join(', ')
                    : 'ยังไม่มี'}
                </span>
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อบิล, ธนาคาร, คนหาร..."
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

          {/* Mobile Filter Panel Toggle */}
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className={`md:hidden h-11 px-3 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
              mobileFiltersOpen || activeMobileFilterCount > 0
                ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                : 'bg-[#1C1C1E] text-[#D1D1D6] border-[#2C2C2E]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>กรอง</span>
            {activeMobileFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-emerald-500/25 text-emerald-200 tabular-nums">
                {activeMobileFilterCount}
              </span>
            )}
          </button>

          {/* Desktop/iPad Inline Selects */}
          <div className="hidden md:flex flex-wrap items-center gap-2">
            <select
              aria-label="ธนาคาร / ผู้ให้บริการ"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">ธนาคาร / ผู้ให้บริการ: ทั้งหมด</option>
              {availableProviders.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="สถานะบิล"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ทั้งหมด' | BillStatus)}
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">สถานะบิล: ทั้งหมด</option>
              {availableStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          {/* Table / Tree View Toggle */}
          <div className="flex items-center p-0.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`h-10 md:h-8 px-2.5 inline-flex items-center gap-1 rounded-sm text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-[#222225] text-emerald-300'
                  : 'text-[#98989D] hover:text-[#F5F5F7]'
              }`}
              aria-label="มุมมองรายการ"
              title="มุมมองตาราง / การ์ด"
            >
              <Table2 className="w-4 h-4 md:w-3.5 md:h-3.5" />
              <span className="hidden sm:inline">ตาราง</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('tree')}
              className={`h-10 md:h-8 px-2.5 inline-flex items-center gap-1 rounded-sm text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'tree'
                  ? 'bg-[#222225] text-emerald-300'
                  : 'text-[#98989D] hover:text-[#F5F5F7]'
              }`}
              aria-label="มุมมองแผนภาพความสัมพันธ์"
              title="มุมมองแผนภาพความสัมพันธ์ (Tree)"
            >
              <GitFork className="w-4 h-4 md:w-3.5 md:h-3.5" />
              <span className="hidden sm:inline">Tree</span>
            </button>
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setPersonFilter('ทั้งหมด');
                setProviderFilter('ทั้งหมด');
                setStatusFilter('ทั้งหมด');
                setCutoffFilter('ทั้งหมด');
              }}
              className="hidden md:inline-flex h-9 px-2.5 rounded-md items-center text-xs text-[#98989D] hover:text-[#F5F5F7] transition-colors cursor-pointer shrink-0"
            >
              ล้างตัวกรอง
            </button>
          )}
        </div>

        {/* Collapsible Mobile Filter Panel */}
        {mobileFiltersOpen && (
          <div className="md:hidden p-3 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] space-y-2.5 animate-fade-in">
            <select
              aria-label="ธนาคาร / ผู้ให้บริการ"
              value={providerFilter}
              onChange={(e) => setProviderFilter(e.target.value)}
              className="w-full h-11 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">ธนาคาร / ผู้ให้บริการ: ทั้งหมด</option>
              {availableProviders.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <select
              aria-label="สถานะบิล"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ทั้งหมด' | BillStatus)}
              className="w-full h-11 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">สถานะบิล: ทั้งหมด</option>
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
                  setPersonFilter('ทั้งหมด');
                  setProviderFilter('ทั้งหมด');
                  setStatusFilter('ทั้งหมด');
                  setCutoffFilter('ทั้งหมด');
                }}
                className="w-full h-10 rounded-md bg-[#171719] border border-[#2C2C2E] text-xs font-medium text-[#D1D1D6]"
              >
                ล้างตัวกรองทั้งหมด
              </button>
            )}
          </div>
        )}
      </div>

      {/* Interactive Billing Cycle Switcher + Clickable Card Presets */}
      <div className="rounded-lg bg-[#171719] border border-[#2C2C2E] px-3 py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-[#98989D] shrink-0">รอบบิล:</span>
          <div className="inline-flex items-center gap-1 p-0.5 rounded-md bg-[#121212] border border-[#2C2C2E] overflow-x-auto max-w-full">
            <button
              type="button"
              onClick={() => {
                setSelectedMonth('ทั้งหมด');
                setCutoffFilter('ทั้งหมด');
              }}
              className={`min-h-[32px] px-2.5 py-1 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                selectedMonth === 'ทั้งหมด'
                  ? 'bg-[#1E3A8A] text-[#F5F5F7] border-blue-400/40'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7]'
              }`}
            >
              ทั้งหมด
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(thisMonth);
                setCutoffFilter('in_cycle');
              }}
              className={`min-h-[32px] px-2.5 py-1 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                selectedMonth === thisMonth && cutoffFilter !== 'post_cutoff'
                  ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7]'
              }`}
            >
              รอบบิลปัจจุบัน
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMonth(upcomingMonth);
                setCutoffFilter('ทั้งหมด');
              }}
              className={`min-h-[32px] px-2.5 py-1 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                selectedMonth === upcomingMonth ||
                (selectedMonth === thisMonth && cutoffFilter === 'post_cutoff')
                  ? 'bg-violet-500/15 text-violet-200 border-violet-400/40'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7]'
              }`}
            >
              รอบบิลถัดไป
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar text-[11px]">
          <span className="text-[#6E6E73] shrink-0 hidden sm:inline">รอบบัตร:</span>
          {CREDIT_CARD_PRESETS.map((p) => {
            const active = providerFilter === p.key;
            return (
              <button
                key={p.key}
                type="button"
                onClick={() => setProviderFilter(active ? 'ทั้งหมด' : p.key)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-emerald-500/15 border-emerald-400/45 text-emerald-100'
                    : 'bg-[#222225] border-[#3A3A3C] text-[#D1D1D6] hover:border-[#58585C] hover:text-[#F5F5F7]'
                }`}
                title={`กดเพื่อกรองเฉพาะ ${p.key}`}
              >
                <strong className={active ? 'text-emerald-200' : 'text-[#F5F5F7]'}>
                  {p.label}
                </strong>
                <span className="text-[#98989D]">{p.ruleSummary}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Spreadsheet Table View */}
      {loading ? (
        <LoadingState message="กำลังจัดเรียงรายการบิลและรายจ่ายของคุณ..." />
      ) : filteredItems.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <Receipt className="w-8 h-8 text-[#6E6E73] mx-auto mb-2.5 stroke-[1.5]" />
          <p className="text-sm font-medium text-[#F5F5F7]">ไม่พบรายการบิลในรอบนี้</p>
          <p className="text-xs text-[#98989D] mt-1">
            {hasActiveFilters
              ? 'ลองปรับคำค้นหาหรือล้างตัวกรองเพื่อดูรายการทั้งหมด'
              : 'เริ่มต้นเพิ่มบิลบัตรเครดิตหรือรายจ่ายประจำเดือนได้เลย'}
          </p>
        </div>
      ) : viewMode === 'tree' ? (
        <BillsTreeView
          bills={filteredItems}
          selectedMonth={selectedMonth}
          personFilter={personFilter}
          canEdit={canEdit}
          onToggleSplitSettled={(bill, splitId) => handleToggleSplitSettled(bill, splitId)}
          onStatusChange={(bill, nextStatus) => handleStatusChange(bill, nextStatus)}
          onEditBill={(bill) => {
            if (!canEdit) return;
            setEditingItem(bill);
            setFormOpen(true);
          }}
        />
      ) : (
        <>
          {/* iPhone (< md: 1-col) & iPad 10 Portrait (md..lg: 2-col) Touch Bill Cards — zero horizontal scroll */}
          <div className="lg:hidden space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredItems.map((bill) => {
              const visibleSplits =
                personFilter === 'ทั้งหมด'
                  ? bill.splits
                  : bill.splits.filter((sp) => sp.person === personFilter);
              const isPostCutoff = isBillAfterCutoff(bill, selectedMonth);
              const dueDays = bill.dueDate ? daysUntil(bill.dueDate) : null;
              const isDueOverdue =
                !isPostCutoff && bill.status === 'รอจ่าย' && dueDays !== null && dueDays < 0;
              const isDueSoon =
                !isPostCutoff &&
                bill.status === 'รอจ่าย' &&
                dueDays !== null &&
                dueDays >= 0 &&
                dueDays <= 5;
              const isFullyCleared = bill.status === 'เคลียร์ยอดครบแล้ว';

              return (
                <div
                  key={bill.id}
                  className={`rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] overflow-hidden ${
                    isPostCutoff
                      ? 'border-l-2 border-l-violet-400/75'
                      : isDueOverdue
                        ? 'border-l-2 border-l-rose-500'
                        : isDueSoon
                          ? 'border-l-2 border-l-amber-400/80'
                          : ''
                  } ${isFullyCleared ? 'opacity-70' : ''}`}
                >
                  <div className="p-3.5 space-y-2.5 border-b border-[#2C2C2E]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F5F5F7] truncate">
                          {bill.title}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] text-[#98989D]">
                            {[bill.provider, formatThaiMonth(bill.billingMonth)]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                          {isPostCutoff && (
                            <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-medium bg-violet-500/15 text-violet-200 border border-violet-400/30 shrink-0">
                              หลังตัดรอบ · ยกไปรอบหน้า
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums">
                          {formatBaht(getBillAmountForPerson(bill, personFilter))}
                        </span>
                        {personFilter !== 'ทั้งหมด' && bill.splits.length > visibleSplits.length && (
                          <p className="text-[10px] text-[#6E6E73] tabular-nums">
                            จากบิลรวม {formatBaht(bill.totalAmount)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <div className="text-[#98989D]">
                        {bill.cycleStartDate && bill.statementDate && (
                          <span>
                            รอบ {formatShortDayMonth(bill.cycleStartDate)}–
                            {formatShortDayMonth(bill.statementDate)} ·{' '}
                          </span>
                        )}
                        {isPostCutoff ? (
                          <span className="text-violet-300 font-medium">
                            ยกไปรอบ {formatThaiMonth(getEffectiveBillingMonth(bill))}
                          </span>
                        ) : (
                          bill.dueDate && (
                            <span
                              className={
                                isDueOverdue
                                  ? 'text-rose-300 font-medium'
                                  : isDueSoon
                                    ? 'text-amber-300 font-medium'
                                    : 'text-[#D1D1D6]'
                              }
                            >
                              จ่ายไม่เกิน {formatThaiDate(bill.dueDate)}
                            </span>
                          )
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {canEdit ? (
                          <div className="relative inline-flex items-center">
                            <select
                              aria-label={`เปลี่ยนสถานะบิล ${bill.title}`}
                              value={bill.status}
                              onChange={(e) =>
                                handleStatusChange(bill, e.target.value as BillStatus)
                              }
                              className={`appearance-none h-9 min-w-[152px] pl-2.5 pr-7 rounded-sm text-[11px] font-medium border cursor-pointer focus:outline-none ${BILL_STATUS_STYLES[bill.status]}`}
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
                            className={`h-8 px-2.5 rounded-sm text-[11px] font-medium border inline-flex items-center ${BILL_STATUS_STYLES[bill.status]}`}
                          >
                            {bill.status}
                          </span>
                        )}

                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(bill);
                              setFormOpen(true);
                            }}
                            className="h-9 w-9 rounded-md bg-[#222225] border border-[#2C2C2E] flex items-center justify-center text-[#D1D1D6] cursor-pointer"
                            aria-label={`แก้ไข ${bill.title}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {visibleSplits.length > 0 && (
                    <div className="px-3.5 py-2.5 bg-[#171719] space-y-2">
                      {visibleSplits.map((sp) => (
                          <div
                            key={sp.id}
                            className="flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${PERSON_DOT_COLORS[sp.person]}`}
                              />
                              <span className="font-medium text-[#F5F5F7] shrink-0">
                                {sp.person}
                              </span>
                              <span className="text-[#98989D] truncate">{sp.note || ''}</span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <span className="font-medium text-[#F5F5F7] tabular-nums">
                                {formatBaht(sp.amount)}
                              </span>
                              {canEdit ? (
                                <button
                                  type="button"
                                  aria-pressed={sp.settled}
                                  aria-label={`สลับสถานะโอนคืนของ ${sp.person} รายการ ${bill.title}`}
                                  onClick={() => handleToggleSplitSettled(bill, sp.id)}
                                  className={`h-8 w-[92px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-transform active:scale-95 cursor-pointer ${
                                    sp.settled
                                      ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                                      : 'bg-[#1C1C1E] text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  {sp.settled && <Check className="w-2.5 h-2.5 shrink-0" />}
                                  <span>{sp.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}</span>
                                </button>
                              ) : (
                                <span
                                  className={`h-7 w-[88px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
                                    sp.settled
                                      ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                                      : 'bg-[#1C1C1E] text-amber-300 border-amber-500/30'
                                  }`}
                                >
                                  {sp.settled && <Check className="w-2.5 h-2.5 shrink-0" />}
                                  <span>{sp.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}</span>
                                </span>
                              )}
                            </div>
                          </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}

            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#222225] border border-[#2C2C2E] text-xs font-medium">
              <span className="text-[#98989D]">
                {personFilter === 'ทั้งหมด'
                  ? `รวมบิลที่แสดง (${filteredItems.length} รายการ)`
                  : `รวมเฉพาะ ${personFilter} (${filteredItems.length} รายการ)`}
              </span>
              <div className="flex flex-wrap items-center gap-2 tabular-nums">
                {filteredTotals.postCutoff > 0 && filteredTotals.inCycle > 0 ? (
                  <>
                    <span className="text-emerald-300 font-semibold">
                      ในรอบ {formatBaht(filteredTotals.inCycle)}
                    </span>
                    <span className="text-[#6E6E73]">·</span>
                    <span className="text-violet-300 font-semibold">
                      หลังตัดรอบ {formatBaht(filteredTotals.postCutoff)}
                    </span>
                  </>
                ) : (
                  <span
                    className={`font-semibold ${
                      filteredTotals.postCutoff > 0 ? 'text-violet-300' : 'text-emerald-300'
                    }`}
                  >
                    {formatBaht(filteredTotals.all)}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* iPad 10 Landscape & Desktop (lg+) Spreadsheet Table */}
          <div className="hidden lg:block rounded-lg border border-[#2C2C2E] border-t-2 border-t-emerald-400/60 bg-[#1C1C1E] overflow-hidden shadow-sm shadow-black/20">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[1040px]">
              <thead>
                <tr className="bg-[#222225] border-b border-[#2C2C2E] text-[12px] font-medium text-[#D1D1D6]">
                  <th className="py-2.5 px-3 w-11 text-center border-r border-[#2A2A2D]">#</th>
                  <th className="py-2.5 px-3.5 w-48 border-r border-[#2A2A2D]">บิล / รายการ</th>
                  <th className="py-2.5 px-3.5 w-40 border-r border-[#2A2A2D]">
                    รอบใช้จ่าย / ตัดรอบ
                  </th>
                  <th className="py-2.5 px-3.5 w-32 border-r border-[#2A2A2D]">จ่ายไม่เกิน</th>
                  <th className="py-2.5 px-3.5 border-r border-[#2A2A2D]">
                    {personFilter === 'ทั้งหมด'
                      ? 'แบ่งจ่ายรายคน'
                      : `แบ่งจ่ายรายคน (${personFilter})`}
                  </th>
                  <th className="py-2.5 px-3.5 w-32 text-center border-r border-[#2A2A2D]">
                    สถานะบิล
                  </th>
                  <th className="py-2.5 px-3.5 w-32 text-right border-r border-[#2A2A2D]">
                    {personFilter === 'ทั้งหมด' ? 'ยอดรวม' : `ยอดของ${personFilter}`}
                  </th>
                  <th className="py-2.5 px-3 w-14 text-center">แก้</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A2A2D] text-[13px]">
                {filteredItems.map((bill, idx) => {
                  const visibleSplits =
                    personFilter === 'ทั้งหมด'
                      ? bill.splits
                      : bill.splits.filter((sp) => sp.person === personFilter);
                  const isPostCutoff = isBillAfterCutoff(bill, selectedMonth);
                  const dueDays = bill.dueDate ? daysUntil(bill.dueDate) : null;
                  const isDueOverdue =
                    !isPostCutoff && bill.status === 'รอจ่าย' && dueDays !== null && dueDays < 0;
                  const isDueSoon =
                    !isPostCutoff &&
                    bill.status === 'รอจ่าย' &&
                    dueDays !== null &&
                    dueDays >= 0 &&
                    dueDays <= 5;
                  const isFullyCleared = bill.status === 'เคลียร์ยอดครบแล้ว';

                  return (
                    <tr
                      key={bill.id}
                      className={`odd:bg-[#1C1C1E] even:bg-[#171719] hover:bg-[#27272B]/90 transition-colors align-top ${
                        isPostCutoff
                          ? 'border-l-2 border-l-violet-400/75 bg-violet-500/[0.03]'
                          : isDueOverdue
                            ? 'border-l-2 border-l-rose-500'
                            : isDueSoon
                              ? 'border-l-2 border-l-amber-400/80'
                              : ''
                      } ${isFullyCleared ? 'opacity-65 hover:opacity-100' : ''}`}
                    >
                      <td className="py-3 px-3 text-center text-xs text-[#6E6E73] tabular-nums border-r border-[#2A2A2D]/60">
                        {idx + 1}
                      </td>

                      <td className="py-3 px-3.5 border-r border-[#2A2A2D]/60">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <p className="font-medium text-[#F5F5F7]">{bill.title}</p>
                          {isPostCutoff && (
                            <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-medium bg-violet-500/15 text-violet-200 border border-violet-400/30">
                              หลังตัดรอบ
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[#98989D] mt-0.5">
                          {[bill.provider, formatThaiMonth(bill.billingMonth)]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                      </td>

                      <td className="py-3 px-3.5 text-xs whitespace-nowrap border-r border-[#2A2A2D]/60">
                        {bill.cycleStartDate && bill.statementDate ? (
                          <div>
                            <p className="text-[#F5F5F7]">
                              {formatShortDayMonth(bill.cycleStartDate)} –{' '}
                              {formatShortDayMonth(bill.statementDate)}
                            </p>
                            <p className="text-[11px] text-[#98989D] mt-0.5">
                              ตัดรอบ {formatShortDayMonth(bill.statementDate)}
                            </p>
                          </div>
                        ) : bill.statementDate ? (
                          <span className="text-[#D1D1D6]">
                            ตัดรอบ {formatShortDayMonth(bill.statementDate)}
                          </span>
                        ) : (
                          <span className="text-[#6E6E73]">—</span>
                        )}
                      </td>

                      <td className="py-3 px-3.5 text-xs whitespace-nowrap border-r border-[#2A2A2D]/60">
                        {isPostCutoff ? (
                          <div>
                            <p className="text-violet-300 font-medium">ยกไปรอบหน้า</p>
                            {bill.dueDate && (
                              <p className="text-[10px] text-[#8E8E93] mt-0.5">
                                {formatThaiDate(bill.dueDate)}
                              </p>
                            )}
                          </div>
                        ) : bill.dueDate ? (
                          <div>
                            <p
                              className={
                                isDueOverdue
                                  ? 'text-rose-300 font-medium'
                                  : isDueSoon
                                    ? 'text-amber-300 font-medium'
                                    : 'text-[#F5F5F7]'
                              }
                            >
                              {formatThaiDate(bill.dueDate)}
                            </p>
                            {isDueOverdue && dueDays !== null && (
                              <p className="text-[10px] text-rose-300 mt-0.5">
                                เลยกำหนด {Math.abs(dueDays)} วัน
                              </p>
                            )}
                            {isDueSoon && dueDays !== null && (
                              <p className="text-[10px] text-amber-300 mt-0.5">
                                {dueDays === 0 ? 'ครบกำหนดวันนี้' : `อีก ${dueDays} วัน`}
                              </p>
                            )}
                          </div>
                        ) : (
                          <span className="text-[#6E6E73]">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3.5 border-r border-[#2A2A2D]/60">
                        {visibleSplits.length === 0 ? (
                          <span className="text-xs text-[#6E6E73]">—</span>
                        ) : (
                          <div className="space-y-1.5">
                            {visibleSplits.map((sp) => {
                              const isSelf = sp.person === 'ตัวเอง';
                              return (
                                <div
                                  key={sp.id}
                                  className="flex items-center justify-between gap-2 text-xs"
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="inline-flex items-center gap-1.5 shrink-0 font-medium text-[#D1D1D6]">
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full ${PERSON_DOT_COLORS[sp.person]}`}
                                      />
                                      <span className={isSelf ? 'text-[#98989D]' : 'text-[#F5F5F7]'}>
                                        {sp.person}
                                      </span>
                                    </span>
                                    <span className="text-[#98989D] truncate">
                                      {sp.note || '—'}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <span
                                      className={`font-medium tabular-nums ${
                                        isSelf ? 'text-[#D1D1D6]' : 'text-[#F5F5F7]'
                                      }`}
                                    >
                                      {formatBaht(sp.amount)}
                                    </span>
                                    {canEdit ? (
                                      <button
                                        type="button"
                                        aria-pressed={sp.settled}
                                        aria-label={`สลับสถานะโอนคืนของ ${sp.person} รายการ ${bill.title}`}
                                        onClick={() => handleToggleSplitSettled(bill, sp.id)}
                                        className={`h-6 w-[88px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-all active:scale-95 cursor-pointer ${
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
                                        className={`h-6 w-[88px] justify-center rounded-sm text-[10px] font-medium border inline-flex items-center gap-1 whitespace-nowrap shrink-0 ${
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
                              );
                            })}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center border-r border-[#2A2A2D]/60">
                        {canEdit ? (
                          <div className="relative inline-flex items-center">
                            <select
                              aria-label={`เปลี่ยนสถานะบิล ${bill.title}`}
                              value={bill.status}
                              onChange={(e) =>
                                handleStatusChange(bill, e.target.value as BillStatus)
                              }
                              className={`appearance-none h-8 lg:h-7 min-w-[144px] pl-2.5 pr-7 rounded-sm text-[11px] font-medium border cursor-pointer focus:outline-none transition-colors ${BILL_STATUS_STYLES[bill.status]}`}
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
                            className={`inline-flex items-center justify-center h-7 min-w-[120px] px-2.5 rounded-sm text-[11px] font-medium border ${BILL_STATUS_STYLES[bill.status]}`}
                          >
                            {bill.status}
                          </span>
                        )}
                      </td>

                      <td className="py-3 px-3.5 text-right font-semibold text-[#F5F5F7] tabular-nums whitespace-nowrap border-r border-[#2A2A2D]/60">
                        <div>{formatBaht(getBillAmountForPerson(bill, personFilter))}</div>
                        {personFilter !== 'ทั้งหมด' && bill.splits.length > visibleSplits.length && (
                          <div className="text-[10px] font-normal text-[#6E6E73] mt-0.5">
                            จากบิลรวม {formatBaht(bill.totalAmount)}
                          </div>
                        )}
                      </td>

                      <td className="py-2.5 px-3 text-center">
                        {canEdit ? (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(bill);
                              setFormOpen(true);
                            }}
                            className="p-1.5 rounded-md bg-[#222225] border border-[#2C2C2E] hover:border-[#48484A] text-[#D1D1D6] hover:text-[#F5F5F7] transition-colors cursor-pointer"
                            title="แก้ไขบิล"
                            aria-label={`แก้ไข ${bill.title}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-xs text-[#6E6E73]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-[#222225] border-t border-[#2C2C2E] text-xs font-medium">
                  <td colSpan={6} className="py-2.5 px-3.5 text-right text-[#98989D]">
                    {filteredTotals.postCutoff > 0 && filteredTotals.inCycle > 0 ? (
                      <span>
                        {personFilter === 'ทั้งหมด'
                          ? `รวมที่แสดง (${filteredItems.length} รายการ)`
                          : `รวมเฉพาะ ${personFilter} (${filteredItems.length} รายการ)`}{' '}
                        ·{' '}
                        <strong className="text-emerald-300 tabular-nums">
                          ในรอบ {formatBaht(filteredTotals.inCycle)}
                        </strong>
                        {' · '}
                        <strong className="text-violet-300 tabular-nums">
                          หลังตัดรอบ {formatBaht(filteredTotals.postCutoff)}
                        </strong>
                      </span>
                    ) : (
                      <span>
                        {personFilter === 'ทั้งหมด'
                          ? `รวมบิลที่แสดง (${filteredItems.length} รายการ)`
                          : `รวมเฉพาะ ${personFilter} (${filteredItems.length} รายการ)`}
                      </span>
                    )}
                  </td>
                  <td
                    className={`py-2.5 px-3.5 text-right text-sm font-semibold tabular-nums whitespace-nowrap border-r border-[#2A2A2D]/60 ${
                      filteredTotals.postCutoff > 0 && filteredTotals.inCycle === 0
                        ? 'text-violet-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {formatBaht(filteredTotals.all)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        </>
      )}

      {/* Floating Easy-Reach Add Button (positioned above Bottom Tab Bar on iPhone) */}
      {canCreate && (
        <button
          type="button"
          onClick={() => openQuickAdd()}
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6 right-4 md:right-6 z-40 h-11 px-4 rounded-full bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/40 shadow-xl shadow-black/50 inline-flex items-center gap-2 text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
          aria-label="เพิ่มบิล / รายจ่ายใหม่"
        >
          <Plus className="w-4 h-4" />
          <span>เพิ่มบิล</span>
        </button>
      )}

      {/* Add / Edit Modal */}
      <BillFormModal
        open={formOpen && (editingItem ? canEdit : canCreate)}
        editingItem={editingItem}
        defaultMonth={selectedMonth}
        initialProvider={quickProvider}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
          setQuickProvider(undefined);
        }}
        onSubmit={handleFormSubmit}
        onSubmitMany={onCreateMany}
        onDelete={canDelete ? onDelete : undefined}
      />
      {/* Installment Plan Modal */}
      <InstallmentFormModal
        open={installmentOpen}
        onClose={() => setInstallmentOpen(false)}
        onSubmitMany={onCreateMany}
      />
    </section>
  );
}
