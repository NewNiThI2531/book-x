import { useEffect, useState, type FormEvent } from 'react';
import { Check, ChevronDown, ChevronRight, Plus, Trash2, X } from 'lucide-react';
import { BILL_PERSONS, BILL_PROVIDERS, BILL_STATUSES } from '../constants';
import {
  CREDIT_CARD_PRESETS,
  computeCardCycle,
  currentYearMonth,
  formatBaht,
  formatShortDayMonth,
  formatThaiDate,
  formatThaiMonth,
  isBillAfterCutoff,
  nextYearMonth,
  setPostCutoffOriginTag,
  stripPostCutoffTag,
} from '../lib/format';
import type { Bill, BillInput, BillPerson, BillSplit, BillStatus } from '../types';
import { Modal } from './Modal';

interface EditableSplit {
  id: string;
  person: BillPerson;
  amountStr: string;
  note: string;
  settled: boolean;
}

interface BillDraft {
  id: string;
  title: string;
  provider: string;
  customProvider: string;
  cycleStartDate: string;
  statementDate: string;
  dueDate: string;
  status: BillStatus;
  splits: EditableSplit[];
  manualTotalStr: string;
  notes: string;
  isPostCutoff: boolean;
  showAdvanced: boolean;
}

interface BillFormModalProps {
  open: boolean;
  editingItem: Bill | null;
  defaultMonth: string;
  initialProvider?: string;
  onClose: () => void;
  onSubmit: (input: BillInput, editingId?: string) => Promise<void>;
  onSubmitMany?: (inputs: BillInput[]) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

const QUICK_PROVIDERS = [
  { key: 'KTC (Krungthai Card)', short: 'KTC' },
  { key: 'Kasikornbank', short: 'Kasikorn' },
  { key: 'TMBThanachart Bank (TTB)', short: 'TTB' },
  { key: 'Shopee SPayLater', short: 'SPayLater' },
  { key: 'SEasyCash', short: 'SEasyCash' },
];

function makeEmptySplit(person: BillPerson = 'ตัวเอง'): EditableSplit {
  return {
    id: crypto.randomUUID(),
    person,
    amountStr: '',
    note: '',
    settled: false,
  };
}

function todayIsoLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function makeDraft(billingMonth: string, providerKey = ''): BillDraft {
  const preset = CREDIT_CARD_PRESETS.find((p) => p.key === providerKey);
  const cycle = preset ? computeCardCycle(preset, billingMonth) : null;
  const todayIso = todayIsoLocal();
  const autoPostCutoff = Boolean(
    cycle?.statementDate &&
      todayIso.slice(0, 7) === billingMonth &&
      todayIso > cycle.statementDate
  );
  return {
    id: crypto.randomUUID(),
    title: preset ? preset.defaultTitle : providerKey,
    provider: providerKey,
    customProvider: '',
    cycleStartDate: cycle?.cycleStartDate ?? '',
    statementDate: cycle?.statementDate ?? '',
    dueDate: cycle?.dueDate ?? '',
    status: 'รอจ่าย',
    splits: [makeEmptySplit('ตัวเอง')],
    manualTotalStr: '',
    notes: '',
    isPostCutoff: autoPostCutoff,
    showAdvanced: false,
  };
}

function draftTotal(draft: BillDraft): number {
  const splitsSum = draft.splits.reduce((acc, s) => {
    const val = Number(s.amountStr);
    return acc + (Number.isFinite(val) && val > 0 ? val : 0);
  }, 0);
  if (draft.manualTotalStr.trim() !== '' && Number.isFinite(Number(draft.manualTotalStr))) {
    return Number(draft.manualTotalStr);
  }
  return splitsSum;
}

export function BillFormModal({
  open,
  editingItem,
  defaultMonth,
  initialProvider,
  onClose,
  onSubmit,
  onSubmitMany,
  onDelete,
}: BillFormModalProps) {
  const [billingMonth, setBillingMonth] = useState(currentYearMonth());
  const [drafts, setDrafts] = useState<BillDraft[]>([makeDraft(currentYearMonth())]);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    const month = defaultMonth === 'ทั้งหมด' ? currentYearMonth() : defaultMonth;

    if (editingItem) {
      const isCustom =
        Boolean(editingItem.provider) && !BILL_PROVIDERS.includes(editingItem.provider);
      const splitsSum = editingItem.splits.reduce((acc, s) => acc + s.amount, 0);
      const deferredInCurrentView = isBillAfterCutoff(editingItem, defaultMonth);
      // If editing a post-cutoff item while viewing its origin month, show the origin month + isPostCutoff=true
      setBillingMonth(
        deferredInCurrentView && defaultMonth !== 'ทั้งหมด'
          ? defaultMonth
          : editingItem.billingMonth || currentYearMonth()
      );
      setDrafts([
        {
          id: editingItem.id,
          title: editingItem.title,
          provider: isCustom ? '__custom__' : editingItem.provider,
          customProvider: isCustom ? editingItem.provider : '',
          cycleStartDate: editingItem.cycleStartDate || '',
          statementDate: editingItem.statementDate || '',
          dueDate: editingItem.dueDate,
          status: editingItem.status,
          splits:
            editingItem.splits.length > 0
              ? editingItem.splits.map((s) => ({
                  id: s.id,
                  person: s.person,
                  amountStr: s.amount > 0 ? String(s.amount) : '',
                  note: s.note,
                  settled: s.settled,
                }))
              : [makeEmptySplit('ตัวเอง')],
          manualTotalStr:
            editingItem.totalAmount > 0 && Math.abs(editingItem.totalAmount - splitsSum) > 0.009
              ? String(editingItem.totalAmount)
              : '',
          notes: stripPostCutoffTag(editingItem.notes),
          isPostCutoff: deferredInCurrentView,
          showAdvanced: false,
        },
      ]);
    } else {
      setBillingMonth(month);
      setDrafts([makeDraft(month, initialProvider ?? '')]);
    }
    setError('');
    setConfirmingDelete(false);
  }, [open, editingItem, defaultMonth, initialProvider]);

  const updateDraft = (draftId: string, patch: Partial<BillDraft>) => {
    setDrafts((prev) => prev.map((d) => (d.id === draftId ? { ...d, ...patch } : d)));
  };

  const removeDraft = (draftId: string) => {
    setDrafts((prev) => (prev.length > 1 ? prev.filter((d) => d.id !== draftId) : prev));
  };

  const handleSelectProvider = (draft: BillDraft, nextProvider: string) => {
    const matchedPreset = CREDIT_CARD_PRESETS.find((p) => p.key === nextProvider);
    const shouldAutoTitle =
      !draft.title.trim() ||
      CREDIT_CARD_PRESETS.some((p) => p.defaultTitle === draft.title.trim()) ||
      BILL_PROVIDERS.includes(draft.title.trim());

    if (matchedPreset) {
      const cycle = computeCardCycle(matchedPreset, billingMonth);
      const todayIso = todayIsoLocal();
      const autoPostCutoff = Boolean(
        cycle.statementDate &&
          todayIso.slice(0, 7) === billingMonth &&
          todayIso > cycle.statementDate
      );
      updateDraft(draft.id, {
        provider: nextProvider,
        customProvider: '',
        title: shouldAutoTitle ? matchedPreset.defaultTitle : draft.title,
        cycleStartDate: cycle.cycleStartDate,
        statementDate: cycle.statementDate,
        dueDate: cycle.dueDate,
        isPostCutoff: autoPostCutoff,
      });
    } else {
      updateDraft(draft.id, {
        provider: nextProvider,
        customProvider: nextProvider === '__custom__' ? draft.customProvider : '',
        title:
          shouldAutoTitle && nextProvider && nextProvider !== '__custom__'
            ? nextProvider
            : draft.title,
        cycleStartDate: '',
        statementDate: '',
        isPostCutoff: false,
      });
    }
  };

  const handleMonthChange = (nextMonth: string) => {
    setBillingMonth(nextMonth);
    if (!nextMonth) return;
    const todayIso = todayIsoLocal();
    setDrafts((prev) =>
      prev.map((d) => {
        const preset = CREDIT_CARD_PRESETS.find((p) => p.key === d.provider);
        if (!preset) return { ...d, isPostCutoff: false };
        const cycle = computeCardCycle(preset, nextMonth);
        const autoPostCutoff = Boolean(
          cycle.statementDate &&
            todayIso.slice(0, 7) === nextMonth &&
            todayIso > cycle.statementDate
        );
        return {
          ...d,
          cycleStartDate: cycle.cycleStartDate,
          statementDate: cycle.statementDate,
          dueDate: cycle.dueDate,
          isPostCutoff: autoPostCutoff,
        };
      })
    );
  };

  const updateSplit = (draftId: string, splitId: string, patch: Partial<EditableSplit>) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId
          ? {
              ...d,
              splits: d.splits.map((s) => (s.id === splitId ? { ...s, ...patch } : s)),
            }
          : d
      )
    );
  };

  const addSplit = (draftId: string, person: BillPerson) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId ? { ...d, splits: [...d.splits, makeEmptySplit(person)] } : d
      )
    );
  };

  const removeSplit = (draftId: string, splitId: string) => {
    setDrafts((prev) =>
      prev.map((d) =>
        d.id === draftId && d.splits.length > 1
          ? { ...d, splits: d.splits.filter((s) => s.id !== splitId) }
          : d
      )
    );
  };

  const grandTotal = drafts.reduce((sum, d) => sum + draftTotal(d), 0);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const payloads: BillInput[] = [];
    const targetMonth = billingMonth || currentYearMonth();

    for (let i = 0; i < drafts.length; i++) {
      const d = drafts[i];
      const resolvedProvider =
        d.provider === '__custom__' ? d.customProvider.trim() : d.provider.trim();
      const resolvedTitle = d.title.trim() || resolvedProvider;

      if (!resolvedTitle) {
        setError(
          drafts.length > 1
            ? `รายการที่ ${i + 1}: กรุณาเลือกธนาคาร/ผู้ให้บริการ หรือระบุชื่อบิล`
            : 'กรุณาเลือกธนาคาร/ผู้ให้บริการ หรือระบุชื่อบิล'
        );
        return;
      }

      const cleanSplits: BillSplit[] = d.splits
        .map((s) => ({
          id: s.id,
          person: s.person,
          amount: s.amountStr.trim() === '' ? 0 : Number(s.amountStr),
          note: s.note.trim(),
          settled: s.settled,
        }))
        .filter((s) => s.amount > 0 || s.note.length > 0);

      for (const s of cleanSplits) {
        if (!Number.isFinite(s.amount) || s.amount < 0) {
          setError(`รายการที่ ${i + 1}: กรุณาระบุยอดเงินที่ถูกต้อง`);
          return;
        }
      }

      const parsedManual = d.manualTotalStr.trim() === '' ? null : Number(d.manualTotalStr);
      if (parsedManual !== null && (!Number.isFinite(parsedManual) || parsedManual < 0)) {
        setError(`รายการที่ ${i + 1}: กรุณาระบุยอดรวมบิลที่ถูกต้อง`);
        return;
      }

      const totalAmount =
        parsedManual !== null
          ? parsedManual
          : cleanSplits.reduce((acc, s) => acc + s.amount, 0);

      const matchedPreset = CREDIT_CARD_PRESETS.find((p) => p.key === resolvedProvider);
      let finalBillingMonth = targetMonth;
      let finalCycleStart = d.cycleStartDate;
      let finalStatement = d.statementDate;
      let finalDue = d.dueDate;

      if (d.isPostCutoff) {
        finalBillingMonth = nextYearMonth(targetMonth);
        if (matchedPreset) {
          const nextCycle = computeCardCycle(matchedPreset, finalBillingMonth);
          finalCycleStart = nextCycle.cycleStartDate;
          finalStatement = nextCycle.statementDate;
          finalDue = nextCycle.dueDate;
        }
      } else if (finalStatement && /^\d{4}-\d{2}-\d{2}/.test(finalStatement)) {
        // Keep billingMonth aligned with manually edited statementDate
        finalBillingMonth = finalStatement.slice(0, 7);
      } else if (matchedPreset && editingItem && editingItem.billingMonth !== targetMonth) {
        // User unchecked post-cutoff on a deferred item -> restore targetMonth's preset cycle
        const curCycle = computeCardCycle(matchedPreset, targetMonth);
        finalCycleStart = curCycle.cycleStartDate;
        finalStatement = curCycle.statementDate;
        finalDue = curCycle.dueDate;
      }

      payloads.push({
        title: resolvedTitle,
        provider: resolvedProvider,
        billingMonth: finalBillingMonth,
        cycleStartDate: finalCycleStart,
        statementDate: finalStatement,
        dueDate: finalDue,
        totalAmount,
        status: d.status,
        splits: cleanSplits,
        notes: setPostCutoffOriginTag(d.notes.trim(), d.isPostCutoff ? targetMonth : null),
      });
    }

    setSubmitting(true);
    try {
      if (editingItem) {
        await onSubmit(payloads[0], editingItem.id);
      } else if (payloads.length > 1 && onSubmitMany) {
        await onSubmitMany(payloads);
      } else {
        for (const p of payloads) {
          await onSubmit(p);
        }
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลบิลได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingItem || !onDelete) return;
    setDeleting(true);
    setError('');
    try {
      await onDelete(editingItem.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบบิลได้');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? 'แก้ไขบิล / รายจ่าย' : 'เพิ่มบิล / รายจ่าย'}
      subtitle={
        editingItem
          ? 'แก้ไขรายละเอียดบิลและยอดแบ่งจ่ายรายคน'
          : 'กรอกได้ทั้ง 1 รายการ หรือกดเพิ่มหลายบิลพร้อมกันในหน้าเดียว'
      }
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="p-3.5 sm:p-5 space-y-4">
        {/* Shared Billing Month + Quick Append Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg bg-[#171719] border border-[#2C2C2E]">
          <div className="flex items-center gap-2">
            <span className="text-xs font-medium text-[#D1D1D6]">รอบบิลเดือน</span>
            <input
              type="month"
              aria-label="รอบบิลเดือน"
              value={billingMonth}
              onChange={(e) => handleMonthChange(e.target.value)}
              className="h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            />
          </div>

          {!editingItem && (
            <button
              type="button"
              onClick={() => setDrafts((prev) => [...prev, makeDraft(billingMonth)])}
              className="h-8 px-3 rounded-md bg-[#222225] hover:bg-[#2A2A2E] border border-[#3A3A3C] hover:border-blue-400/50 text-xs font-medium text-[#F5F5F7] inline-flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-blue-300" />
              <span>เพิ่มอีกรายการ</span>
            </button>
          )}
        </div>

        {/* Bill Draft Cards (1 or many on the same screen) */}
        <div className="space-y-3">
          {drafts.map((draft, idx) => {
            const total = draftTotal(draft);
            const splitsSum = draft.splits.reduce(
              (acc, s) => acc + (Number(s.amountStr) > 0 ? Number(s.amountStr) : 0),
              0
            );

            return (
              <div
                key={draft.id}
                className="p-3 sm:p-4 rounded-lg bg-[#171719] border border-[#2C2C2E] space-y-3"
              >
                {/* Card Header (shown when multiple items) */}
                {drafts.length > 1 && (
                  <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#2C2C2E]">
                    <span className="text-xs font-semibold text-[#D1D1D6]">
                      รายการที่ {idx + 1}
                      {total > 0 && (
                        <span className="ml-2 text-emerald-300 tabular-nums">
                          {formatBaht(total)}
                        </span>
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => removeDraft(draft.id)}
                      className="inline-flex items-center gap-1 text-[11px] text-[#98989D] hover:text-rose-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>ลบรายการนี้</span>
                    </button>
                  </div>
                )}

                {/* Quick Provider Chips + Other */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {QUICK_PROVIDERS.map((qp) => {
                    const active = draft.provider === qp.key;
                    return (
                      <button
                        key={qp.key}
                        type="button"
                        onClick={() => handleSelectProvider(draft, qp.key)}
                        className={`h-9 sm:h-7 px-3 sm:px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#1E3A8A] text-[#F5F5F7] border-blue-400/50'
                            : 'bg-[#1C1C1E] text-[#D1D1D6] border-[#2C2C2E] hover:border-[#48484A]'
                        }`}
                      >
                        {qp.short}
                      </button>
                    );
                  })}

                  <select
                    aria-label="เลือกธนาคารอื่น"
                    value={
                      QUICK_PROVIDERS.some((q) => q.key === draft.provider) ? '' : draft.provider
                    }
                    onChange={(e) => handleSelectProvider(draft, e.target.value)}
                    className="h-9 sm:h-7 px-2.5 sm:px-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#98989D]"
                  >
                    <option value="">อื่นๆ...</option>
                    {BILL_PROVIDERS.filter(
                      (p) => !QUICK_PROVIDERS.some((q) => q.key === p)
                    ).map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                    <option value="__custom__">ระบุชื่อเอง</option>
                  </select>
                </div>

                {draft.provider === '__custom__' && (
                  <input
                    type="text"
                    value={draft.customProvider}
                    onChange={(e) => updateDraft(draft.id, { customProvider: e.target.value })}
                    placeholder="ระบุชื่อธนาคาร / ผู้ให้บริการ (ภาษาอังกฤษ)"
                    className="w-full h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] placeholder:text-[#6E6E73]"
                  />
                )}

                {/* Title + Auto Cycle Badge */}
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={draft.title}
                    onChange={(e) => updateDraft(draft.id, { title: e.target.value })}
                    placeholder="ชื่อบิล (เว้นว่างจะใช้ชื่อธนาคาร/ผู้ให้บริการ)"
                    className="flex-1 min-w-[180px] h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] placeholder:text-[#6E6E73]"
                  />
                  {(draft.cycleStartDate || draft.dueDate) && (
                    <span className="text-[11px] text-[#98989D] sm:whitespace-nowrap">
                      {draft.cycleStartDate && draft.statementDate
                        ? `${formatShortDayMonth(draft.cycleStartDate)}–${formatShortDayMonth(draft.statementDate)}`
                        : ''}
                      {draft.dueDate ? ` · จ่ายไม่เกิน ${formatThaiDate(draft.dueDate)}` : ''}
                    </span>
                  )}
                </div>

                {/* In-Cycle vs Post-Cutoff Toggle */}
                <div className="space-y-1.5 pt-0.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <span className="text-[11px] text-[#98989D]">ช่วงรอบตัดบิล:</span>
                    <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center p-0.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-[11px]">
                      <button
                        type="button"
                        onClick={() => updateDraft(draft.id, { isPostCutoff: false })}
                        className={`min-h-[38px] sm:min-h-[30px] px-2.5 py-1 rounded-sm font-medium transition-colors cursor-pointer ${
                          !draft.isPostCutoff
                            ? 'bg-emerald-500/15 text-emerald-200 border border-emerald-400/35'
                            : 'text-[#8E8E93] hover:text-[#F5F5F7] border border-transparent'
                        }`}
                      >
                        รอบบิลปัจจุบัน
                      </button>
                      <button
                        type="button"
                        onClick={() => updateDraft(draft.id, { isPostCutoff: true })}
                        className={`min-h-[38px] sm:min-h-[30px] px-2.5 py-1 rounded-sm font-medium transition-colors cursor-pointer ${
                          draft.isPostCutoff
                            ? 'bg-violet-500/15 text-violet-200 border border-violet-400/35'
                            : 'text-[#8E8E93] hover:text-[#F5F5F7] border border-transparent'
                        }`}
                      >
                        รอบบิลถัดไป (หลังตัดรอบ)
                      </button>
                    </div>
                  </div>
                  {draft.isPostCutoff && (
                    <p className="text-[11px] text-violet-300 bg-violet-500/10 border border-violet-400/25 rounded-md px-2.5 py-1.5">
                      ไม่รวมในยอดจ่ายเดือนนี้ — ระบบจะย้ายไปรอบบิล{' '}
                      <strong className="text-violet-100">
                        {formatThaiMonth(nextYearMonth(billingMonth || currentYearMonth()))}
                      </strong>{' '}
                      และปรับวันครบกำหนดให้อัตโนมัติ
                    </p>
                  )}
                </div>

                {/* Splits Rows */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-[#98989D]">
                      ยอดรายคน{' '}
                      {drafts.length === 1 && (
                        <strong className="text-emerald-300 tabular-nums ml-1">
                          รวม {formatBaht(total)}
                        </strong>
                      )}
                    </span>
                    <div className="flex items-center gap-1">
                      {(['ตัวเอง', 'แฟน', 'แม่'] as BillPerson[]).map((person) => (
                        <button
                          key={person}
                          type="button"
                          onClick={() => addSplit(draft.id, person)}
                          className="h-8 sm:h-6 px-2.5 sm:px-2 rounded-sm bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-xs sm:text-[10px] text-[#D1D1D6] inline-flex items-center gap-0.5 cursor-pointer"
                        >
                          <Plus className="w-3 h-3 sm:w-2.5 sm:h-2.5" />
                          <span>{person}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {draft.splits.map((sp, spIdx) => (
                    <div
                      key={sp.id}
                      className="grid grid-cols-[92px_1fr_auto] sm:flex sm:items-center gap-1.5"
                    >
                      <select
                        aria-label="เจ้าของยอด"
                        value={sp.person}
                        onChange={(e) =>
                          updateSplit(draft.id, sp.id, {
                            person: e.target.value as BillPerson,
                          })
                        }
                        className="h-10 sm:h-8 w-full sm:w-20 px-2 sm:px-1.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] shrink-0"
                      >
                        {BILL_PERSONS.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>

                      <div
                        className={`relative w-full sm:w-28 shrink-0 ${
                          draft.splits.length === 1 ? 'col-span-2 sm:col-span-1' : ''
                        }`}
                      >
                        <span className="absolute left-2.5 sm:left-2 top-1/2 -translate-y-1/2 text-xs text-[#98989D]">
                          ฿
                        </span>
                        <input
                          type="number"
                          inputMode="decimal"
                          step="any"
                          min="0"
                          autoFocus={!editingItem && idx === drafts.length - 1 && spIdx === 0}
                          value={sp.amountStr}
                          onChange={(e) =>
                            updateSplit(draft.id, sp.id, { amountStr: e.target.value })
                          }
                          placeholder="ยอดเงิน"
                          className="w-full h-10 sm:h-8 pl-6 sm:pl-5 pr-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] placeholder:text-[#6E6E73] tabular-nums"
                        />
                      </div>

                      {draft.splits.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeSplit(draft.id, sp.id)}
                          className="sm:order-last h-10 w-10 sm:h-8 sm:w-8 flex items-center justify-center rounded-md bg-[#1C1C1E] sm:bg-transparent border border-[#2C2C2E] sm:border-0 text-[#98989D] hover:text-rose-400 cursor-pointer shrink-0"
                          aria-label="ลบคนหาร"
                        >
                          <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                        </button>
                      )}

                      <input
                        type="text"
                        value={sp.note}
                        onChange={(e) => updateSplit(draft.id, sp.id, { note: e.target.value })}
                        placeholder="รายละเอียด (ไม่บังคับ)"
                        className="col-span-2 sm:col-span-1 sm:flex-1 min-w-0 h-10 sm:h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] placeholder:text-[#6E6E73]"
                      />

                      <button
                        type="button"
                        onClick={() => updateSplit(draft.id, sp.id, { settled: !sp.settled })}
                        className={`h-10 sm:h-8 w-[88px] sm:w-[84px] justify-center rounded-md text-[11px] sm:text-[10px] font-medium border shrink-0 inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                          sp.settled
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-[#1C1C1E] text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {sp.settled && <Check className="w-2.5 h-2.5" />}
                        <span>{sp.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}</span>
                      </button>
                    </div>
                  ))}
                </div>

                {/* Optional Collapsible Advanced */}
                <div>
                  <button
                    type="button"
                    onClick={() =>
                      updateDraft(draft.id, { showAdvanced: !draft.showAdvanced })
                    }
                    className="inline-flex items-center gap-1 text-[11px] text-[#98989D] hover:text-[#F5F5F7] cursor-pointer"
                  >
                    {draft.showAdvanced ? (
                      <ChevronDown className="w-3 h-3" />
                    ) : (
                      <ChevronRight className="w-3 h-3" />
                    )}
                    <span>เพิ่มเติม (วันที่ / สถานะบิล / หมายเหตุ)</span>
                  </button>

                  {draft.showAdvanced && (
                    <div className="mt-2 pt-2.5 border-t border-[#2C2C2E] space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-[#98989D] mb-1">
                            เริ่มรอบใช้จ่าย
                          </label>
                          <input
                            type="date"
                            value={draft.cycleStartDate}
                            onChange={(e) =>
                              updateDraft(draft.id, { cycleStartDate: e.target.value })
                            }
                            className="w-full h-8 px-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#98989D] mb-1">วันตัดรอบ</label>
                          <input
                            type="date"
                            value={draft.statementDate}
                            onChange={(e) =>
                              updateDraft(draft.id, { statementDate: e.target.value })
                            }
                            className="w-full h-8 px-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#98989D] mb-1">
                            จ่ายไม่เกินวันที่
                          </label>
                          <input
                            type="date"
                            value={draft.dueDate}
                            onChange={(e) => updateDraft(draft.id, { dueDate: e.target.value })}
                            className="w-full h-8 px-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block text-[10px] text-[#98989D] mb-1">สถานะบิล</label>
                          <select
                            value={draft.status}
                            onChange={(e) =>
                              updateDraft(draft.id, { status: e.target.value as BillStatus })
                            }
                            className="w-full h-8 px-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
                          >
                            {BILL_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#98989D] mb-1">
                            ยอดรวมเอง (ไม่บังคับ)
                          </label>
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            value={draft.manualTotalStr}
                            onChange={(e) =>
                              updateDraft(draft.id, { manualTotalStr: e.target.value })
                            }
                            placeholder={splitsSum > 0 ? String(splitsSum) : 'อัตโนมัติ'}
                            className="w-full h-8 px-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7] tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] text-[#98989D] mb-1">หมายเหตุ</label>
                          <input
                            type="text"
                            value={draft.notes}
                            onChange={(e) => updateDraft(draft.id, { notes: e.target.value })}
                            placeholder="โน้ต..."
                            className="w-full h-8 px-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Quick Append Another Different Bill */}
        {!editingItem && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[11px] text-[#98989D] mr-1">เพิ่มรายการถัดไป:</span>
            {QUICK_PROVIDERS.map((qp) => (
              <button
                key={qp.key}
                type="button"
                onClick={() =>
                  setDrafts((prev) => [...prev, makeDraft(billingMonth, qp.key)])
                }
                className="h-7 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-blue-400/50 text-[11px] text-[#D1D1D6] hover:text-[#F5F5F7] cursor-pointer"
              >
                + {qp.short}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setDrafts((prev) => [...prev, makeDraft(billingMonth)])}
              className="h-7 px-2.5 rounded-md bg-[#222225] border border-[#3A3A3C] hover:border-[#48484A] text-[11px] text-[#F5F5F7] inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>บิลอื่น</span>
            </button>
          </div>
        )}

        {error && (
          <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}

        {/* Sticky Mobile-Friendly Footer */}
        <div className="sticky bottom-0 z-10 -mx-3.5 sm:-mx-5 -mb-3.5 sm:-mb-5 px-3.5 sm:px-5 py-3 bg-[#1C1C1E]/95 backdrop-blur-md flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5 border-t border-[#2C2C2E]">
          <div>
            {editingItem && onDelete ? (
              confirmingDelete ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-400">ยืนยันลบ?</span>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={handleDelete}
                    className="h-8 px-3 rounded-md bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-xs font-medium text-rose-300 cursor-pointer"
                  >
                    {deleting ? 'กำลังลบ...' : 'ลบเลย'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    className="h-8 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] text-xs text-[#98989D] cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-rose-500/40 text-xs font-medium text-[#98989D] hover:text-rose-400 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>ลบ</span>
                </button>
              )
            ) : (
              <span className="text-xs text-[#98989D]">
                ทั้งหมด <strong className="text-[#F5F5F7]">{drafts.length}</strong> รายการ · รวม{' '}
                <strong className="text-emerald-300 tabular-nums">
                  {formatBaht(grandTotal)}
                </strong>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 sm:flex-initial h-11 sm:h-9 px-3.5 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#98989D] hover:text-[#F5F5F7] cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 sm:flex-initial h-11 sm:h-9 px-5 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/30 disabled:opacity-60 text-xs font-medium cursor-pointer"
            >
              {submitting
                ? 'กำลังบันทึก...'
                : editingItem
                  ? 'บันทึกการแก้ไข'
                  : drafts.length > 1
                    ? `บันทึกทั้งหมด (${drafts.length} รายการ)`
                    : 'บันทึกบิล'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
