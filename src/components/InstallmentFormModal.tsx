import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CalendarRange, Check, Layers } from 'lucide-react';
import { BILL_PERSONS, BILL_PROVIDERS } from '../constants';
import {
  CREDIT_CARD_PRESETS,
  addMonths,
  computeCardCycle,
  currentYearMonth,
  formatBaht,
  formatThaiDate,
  formatThaiMonth,
  nextYearMonth,
} from '../lib/format';
import type { BillInput, BillPerson } from '../types';
import { Modal } from './Modal';

interface InstallmentFormModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitMany: (inputs: BillInput[]) => Promise<void>;
}

const MONTH_PRESETS = [3, 4, 6, 10, 12, 18, 24];
const INTEREST_PRESETS = [0, 0.69, 0.74, 0.8];

export function InstallmentFormModal({
  open,
  onClose,
  onSubmitMany,
}: InstallmentFormModalProps) {
  const thisMonth = currentYearMonth();
  const nextMonth = nextYearMonth(thisMonth);

  const [provider, setProvider] = useState<string>('KTC (Krungthai Card)');
  const [customProvider, setCustomProvider] = useState('');
  const [itemName, setItemName] = useState('');
  const [principalStr, setPrincipalStr] = useState('');
  const [monthsStr, setMonthsStr] = useState('10');
  const [startInstallmentStr, setStartInstallmentStr] = useState('1');
  const [interestStr, setInterestStr] = useState('0');
  const [startMonth, setStartMonth] = useState<string>(thisMonth);
  const [person, setPerson] = useState<BillPerson>('ตัวเอง');
  const [customDueDayStr, setCustomDueDayStr] = useState('1');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setProvider('KTC (Krungthai Card)');
    setCustomProvider('');
    setItemName('');
    setPrincipalStr('');
    setMonthsStr('10');
    setStartInstallmentStr('1');
    setInterestStr('0');
    setStartMonth(currentYearMonth());
    setPerson('ตัวเอง');
    setCustomDueDayStr('1');
    setError('');
    setSubmitting(false);
  }, [open]);

  const calc = useMemo(() => {
    const principal = Number(principalStr);
    const totalMonths = Math.max(1, Math.min(60, Math.floor(Number(monthsStr) || 0)));
    const startInst = Math.max(
      1,
      Math.min(totalMonths, Math.floor(Number(startInstallmentStr) || 1))
    );
    const ratePct = Math.max(0, Number(interestStr) || 0);

    const validPrincipal = Number.isFinite(principal) && principal > 0;
    if (!validPrincipal) {
      return {
        valid: false,
        principal: 0,
        totalMonths,
        startInst,
        remainingCount: totalMonths - startInst + 1,
        ratePct,
        principalPerMonth: 0,
        lastPrincipal: 0,
        interestPerMonth: 0,
        monthlyPayment: 0,
        lastMonthlyPayment: 0,
        totalInterest: 0,
        grandTotal: 0,
        remainingTotal: 0,
      };
    }

    // Exact integer satang calculation so sum of all installments === grandTotal with zero drift
    const principalSatang = Math.round(principal * 100);
    const basePrincipalSatang = Math.floor(principalSatang / totalMonths);
    const remainderSatang = principalSatang - basePrincipalSatang * totalMonths;
    const lastPrincipalSatang = basePrincipalSatang + remainderSatang;

    const interestPerMonthSatang = Math.round(principalSatang * (ratePct / 100));
    const principalPerMonth = basePrincipalSatang / 100;
    const lastPrincipal = lastPrincipalSatang / 100;
    const interestPerMonth = interestPerMonthSatang / 100;
    const monthlyPayment = (basePrincipalSatang + interestPerMonthSatang) / 100;
    const lastMonthlyPayment = (lastPrincipalSatang + interestPerMonthSatang) / 100;
    const totalInterest = (interestPerMonthSatang * totalMonths) / 100;
    const grandTotal = (principalSatang + interestPerMonthSatang * totalMonths) / 100;
    const remainingCount = totalMonths - startInst + 1;
    const remainingTotalSatang =
      (basePrincipalSatang + interestPerMonthSatang) * remainingCount + remainderSatang;
    const remainingTotal = remainingTotalSatang / 100;

    return {
      valid: true,
      principal,
      totalMonths,
      startInst,
      remainingCount,
      ratePct,
      principalPerMonth,
      lastPrincipal,
      interestPerMonth,
      monthlyPayment,
      lastMonthlyPayment,
      totalInterest,
      grandTotal,
      remainingTotal,
    };
  }, [principalStr, monthsStr, startInstallmentStr, interestStr]);

  const matchedPreset = useMemo(
    () => CREDIT_CARD_PRESETS.find((p) => p.key === provider),
    [provider]
  );

  const previewSchedule = useMemo(() => {
    if (!calc.valid) return [];
    const rows: Array<{
      installmentNo: number;
      billingMonth: string;
      dueDate: string;
      amount: number;
    }> = [];
    for (let i = 0; i < calc.remainingCount; i++) {
      const ym = addMonths(startMonth || thisMonth, i);
      let dueDate = '';
      if (matchedPreset) {
        dueDate = computeCardCycle(matchedPreset, ym).dueDate;
      } else {
        const day = Math.max(1, Math.min(28, Math.floor(Number(customDueDayStr) || 1)));
        dueDate = `${ym}-${String(day).padStart(2, '0')}`;
      }
      const instNo = calc.startInst + i;
      const isFinalInst = instNo === calc.totalMonths;
      rows.push({
        installmentNo: instNo,
        billingMonth: ym,
        dueDate,
        amount: isFinalInst ? calc.lastMonthlyPayment : calc.monthlyPayment,
      });
    }
    return rows;
  }, [calc, startMonth, thisMonth, matchedPreset, customDueDayStr]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const resolvedProvider =
      provider === '__custom__' ? customProvider.trim() : provider.trim();
    if (!resolvedProvider) {
      setError('กรุณาเลือกธนาคารหรือผู้ให้บริการ');
      return;
    }
    const cleanName = itemName.trim();
    if (!cleanName) {
      setError('กรุณาระบุชื่อรายการที่ผ่อน เช่น iPhone, ประกันรถ');
      return;
    }
    if (!calc.valid) {
      setError('กรุณาระบุยอดรูด / เงินต้นให้ถูกต้อง');
      return;
    }

    const payloads: BillInput[] = [];
    for (let i = 0; i < calc.remainingCount; i++) {
      const instNo = calc.startInst + i;
      const ym = addMonths(startMonth || thisMonth, i);
      let cycleStartDate = '';
      let statementDate = '';
      let dueDate = '';

      if (matchedPreset) {
        const cycle = computeCardCycle(matchedPreset, ym);
        cycleStartDate = cycle.cycleStartDate;
        statementDate = cycle.statementDate;
        dueDate = cycle.dueDate;
      } else {
        const day = Math.max(1, Math.min(28, Math.floor(Number(customDueDayStr) || 1)));
        dueDate = `${ym}-${String(day).padStart(2, '0')}`;
      }

      const isFinalInst = instNo === calc.totalMonths;
      const thisPrincipal = isFinalInst ? calc.lastPrincipal : calc.principalPerMonth;
      const thisPayment = isFinalInst ? calc.lastMonthlyPayment : calc.monthlyPayment;
      const interestDetail =
        calc.ratePct > 0
          ? `ต้น ${formatBaht(thisPrincipal, true)} + ดอก ${formatBaht(calc.interestPerMonth, true)} (${calc.ratePct}%/ด. Flat)`
          : 'ผ่อน 0%';

      payloads.push({
        title: `ผ่อน ${cleanName} (${instNo}/${calc.totalMonths})`,
        provider: resolvedProvider,
        billingMonth: ym,
        cycleStartDate,
        statementDate,
        dueDate,
        totalAmount: thisPayment,
        status: 'รอจ่าย',
        splits: [
          {
            id: crypto.randomUUID(),
            person,
            amount: thisPayment,
            note: `งวด ${instNo}/${calc.totalMonths} · ${interestDetail}`,
            settled: false,
          },
        ],
        notes: `ผ่อนชำระ ${cleanName} งวดที่ ${instNo}/${calc.totalMonths} · ยอดรูด ${formatBaht(calc.principal)} · ${interestDetail}`,
      });
    }

    setSubmitting(true);
    try {
      await onSubmitMany(payloads);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถสร้างรายการผ่อนจ่ายได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="สร้างแผนผ่อนจ่ายรายเดือน (อัตโนมัติ)"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="p-5 sm:p-6 space-y-4">
        {/* 1. Provider Picker */}
        <div className="space-y-1.5">
          <label className="block text-xs font-medium text-[#A1A1A6]">
            บัตรเครดิต / ผู้ให้บริการ
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {CREDIT_CARD_PRESETS.map((p) => {
              const active = provider === p.key;
              return (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setProvider(p.key)}
                  className={`h-8 px-2.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1E3A8A] text-[#F5F5F7] border-blue-400/50'
                      : 'bg-[#121212] text-[#D1D1D6] border-[#2C2C2E] hover:border-[#48484A]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
            <select
              aria-label="เลือกธนาคารอื่น"
              value={CREDIT_CARD_PRESETS.some((p) => p.key === provider) ? '' : provider}
              onChange={(e) => setProvider(e.target.value)}
              className="h-8 px-2.5 rounded-md bg-[#121212] border border-[#2C2C2E] text-xs text-[#98989D]"
            >
              <option value="">อื่นๆ...</option>
              {BILL_PROVIDERS.filter(
                (p) => !CREDIT_CARD_PRESETS.some((c) => c.key === p)
              ).map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
              <option value="__custom__">ระบุชื่อเอง</option>
            </select>
          </div>
          {provider === '__custom__' && (
            <input
              type="text"
              value={customProvider}
              onChange={(e) => setCustomProvider(e.target.value)}
              placeholder="ระบุชื่อธนาคาร / ผู้ให้บริการ"
              className="w-full h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            />
          )}
          {matchedPreset && (
            <p className="text-[11px] text-[#8E8E93]">{matchedPreset.ruleSummary}</p>
          )}
        </div>

        {/* 2. Item Name & Principal */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1">
              ชื่อรายการที่ผ่อน <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="เช่น iPhone, ยางรถยนต์, ประกัน"
              className="w-full h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#6E6E73]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1">
              ยอดรูด / เงินต้นทั้งหมด <span className="text-rose-400">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-[#8E8E93]">
                ฿
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                value={principalStr}
                onChange={(e) => setPrincipalStr(e.target.value)}
                placeholder="4000"
                className="w-full h-9 pl-7 pr-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] tabular-nums placeholder:text-[#6E6E73]"
              />
            </div>
          </div>
        </div>

        {/* 3. Months & Interest Rate */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#A1A1A6]">จำนวนงวด (เดือน)</label>
            <div className="flex flex-wrap items-center gap-1">
              {MONTH_PRESETS.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMonthsStr(String(m))}
                  className={`h-7 px-2 rounded-sm text-xs font-medium border cursor-pointer transition-colors ${
                    Number(monthsStr) === m
                      ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                      : 'bg-[#121212] text-[#98989D] border-[#2C2C2E] hover:text-[#F5F5F7]'
                  }`}
                >
                  {m}
                </button>
              ))}
              <input
                type="number"
                min="1"
                max="60"
                value={monthsStr}
                onChange={(e) => setMonthsStr(e.target.value)}
                className="w-14 h-7 px-2 rounded-sm bg-[#121212] border border-[#2C2C2E] text-xs text-center text-[#F5F5F7] tabular-nums"
                aria-label="จำนวนงวดกำหนดเอง"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#A1A1A6]">
              ดอกเบี้ย (% ต่อเดือน)
            </label>
            <div className="flex flex-wrap items-center gap-1">
              {INTEREST_PRESETS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setInterestStr(String(r))}
                  className={`h-7 px-2 rounded-sm text-xs font-medium border cursor-pointer transition-colors ${
                    Number(interestStr) === r
                      ? 'bg-amber-500/15 text-amber-200 border-amber-400/40'
                      : 'bg-[#121212] text-[#98989D] border-[#2C2C2E] hover:text-[#F5F5F7]'
                  }`}
                >
                  {r}%
                </button>
              ))}
              <div className="relative">
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="20"
                  value={interestStr}
                  onChange={(e) => setInterestStr(e.target.value)}
                  className="w-16 h-7 pl-2 pr-5 rounded-sm bg-[#121212] border border-[#2C2C2E] text-xs text-right text-[#F5F5F7] tabular-nums"
                  aria-label="ดอกเบี้ยต่อเดือนกำหนดเอง"
                />
                <span className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-[#8E8E93]">
                  %
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* 4. Start Month, Start Installment No, Person */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-[#161618] border border-[#2C2C2E]">
          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#A1A1A6]">
              เริ่มตัดรอบเดือนแรก
            </label>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setStartMonth(thisMonth)}
                className={`flex-1 h-7 rounded-sm text-[11px] font-medium border cursor-pointer ${
                  startMonth === thisMonth
                    ? 'bg-emerald-500/15 text-emerald-200 border-emerald-400/40'
                    : 'bg-[#121212] text-[#98989D] border-[#2C2C2E]'
                }`}
              >
                รอบปัจจุบัน
              </button>
              <button
                type="button"
                onClick={() => setStartMonth(nextMonth)}
                className={`flex-1 h-7 rounded-sm text-[11px] font-medium border cursor-pointer ${
                  startMonth === nextMonth
                    ? 'bg-violet-500/15 text-violet-200 border-violet-400/40'
                    : 'bg-[#121212] text-[#98989D] border-[#2C2C2E]'
                }`}
              >
                รอบถัดไป
              </button>
            </div>
            <input
              type="month"
              value={startMonth}
              onChange={(e) => setStartMonth(e.target.value)}
              className="w-full h-8 px-2 rounded-md bg-[#121212] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#A1A1A6]">
              เริ่มสร้างตั้งแต่งวดที่
            </label>
            <input
              type="number"
              min="1"
              max={calc.totalMonths}
              value={startInstallmentStr}
              onChange={(e) => setStartInstallmentStr(e.target.value)}
              className="w-full h-8 px-2.5 rounded-md bg-[#121212] border border-[#2C2C2E] text-xs text-[#F5F5F7] tabular-nums"
            />
            <p className="text-[10px] text-[#8E8E93]">
              จะสร้าง {calc.remainingCount} งวด ({calc.startInst}/{calc.totalMonths} –{' '}
              {calc.totalMonths}/{calc.totalMonths})
            </p>
          </div>

          <div className="space-y-1">
            <label className="block text-[11px] font-medium text-[#A1A1A6]">
              ผู้รับผิดชอบยอดผ่อน
            </label>
            <div className="grid grid-cols-2 gap-1">
              {BILL_PERSONS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPerson(p)}
                  className={`h-7 rounded-sm text-[11px] font-medium border cursor-pointer ${
                    person === p
                      ? 'bg-[#1E3A8A] text-[#F5F5F7] border-blue-400/40'
                      : 'bg-[#121212] text-[#98989D] border-[#2C2C2E]'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            {!matchedPreset && (
              <div className="flex items-center gap-1.5 pt-1">
                <span className="text-[10px] text-[#8E8E93]">จ่ายทุกวันที่:</span>
                <input
                  type="number"
                  min="1"
                  max="28"
                  value={customDueDayStr}
                  onChange={(e) => setCustomDueDayStr(e.target.value)}
                  className="w-12 h-6 px-1.5 rounded bg-[#121212] border border-[#2C2C2E] text-[11px] text-center text-[#F5F5F7]"
                />
              </div>
            )}
          </div>
        </div>

        {/* 5. Live Calculation Breakdown Preview */}
        <div className="rounded-lg bg-[#121212] border border-[#2C2C2E] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#F5F5F7] inline-flex items-center gap-1.5">
              <CalendarRange className="w-3.5 h-3.5 text-violet-300" />
              <span>สรุปยอดผ่อนต่อเดือน (คำนวณอัตโนมัติ)</span>
            </span>
            {calc.valid && (
              <span className="text-base font-bold text-emerald-300 tabular-nums">
                {formatBaht(calc.monthlyPayment, calc.monthlyPayment % 1 !== 0)} / เดือน
              </span>
            )}
          </div>

          {calc.valid ? (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                <div className="p-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
                  <span className="text-[#8E8E93] block">เงินต้น / เดือน</span>
                  <strong className="text-[#F5F5F7] tabular-nums">
                    {formatBaht(calc.principalPerMonth, calc.principalPerMonth % 1 !== 0)}
                  </strong>
                </div>
                <div className="p-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
                  <span className="text-[#8E8E93] block">ดอกเบี้ย / เดือน</span>
                  <strong
                    className={`tabular-nums ${
                      calc.interestPerMonth > 0 ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {calc.interestPerMonth > 0
                      ? `+${formatBaht(calc.interestPerMonth, true)}`
                      : '฿0 (0%)'}
                  </strong>
                </div>
                <div className="p-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
                  <span className="text-[#8E8E93] block">ดอกเบี้ยรวมทั้งหมด</span>
                  <strong className="text-[#F5F5F7] tabular-nums">
                    {formatBaht(calc.totalInterest, calc.totalInterest % 1 !== 0)}
                  </strong>
                </div>
                <div className="p-2 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
                  <span className="text-[#8E8E93] block">ยอดรวมสุทธิทุกงวด</span>
                  <strong className="text-[#F5F5F7] tabular-nums">
                    {formatBaht(calc.grandTotal, calc.grandTotal % 1 !== 0)}
                  </strong>
                </div>
              </div>

              {previewSchedule.length > 0 && (
                <div className="text-[11px] text-[#98989D] pt-1 border-t border-[#2C2C2E] flex flex-wrap items-center justify-between gap-2">
                  <span>
                    งวดแรก:{' '}
                    <strong className="text-[#F5F5F7]">
                      {formatThaiMonth(previewSchedule[0].billingMonth)}
                    </strong>{' '}
                    (จ่าย {formatThaiDate(previewSchedule[0].dueDate)})
                  </span>
                  {previewSchedule.length > 1 && (
                    <span>
                      งวดสุดท้าย ({calc.totalMonths}/{calc.totalMonths}):{' '}
                      <strong className="text-[#F5F5F7]">
                        {formatThaiMonth(
                          previewSchedule[previewSchedule.length - 1].billingMonth
                        )}
                      </strong>{' '}
                      (จ่าย{' '}
                      {formatThaiDate(previewSchedule[previewSchedule.length - 1].dueDate)})
                    </span>
                  )}
                </div>
              )}
            </>
          ) : (
            <p className="text-xs text-[#6E6E73]">
              กรอกยอดรูดเพื่อดูตารางคำนวณเงินต้นและดอกเบี้ยต่อเดือนทันที
            </p>
          )}
        </div>

        {error && (
          <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2C2C2E]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-md bg-[#121212] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={submitting || !calc.valid}
            className="h-9 px-4 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] disabled:opacity-50 text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {submitting ? (
              <Layers className="w-3.5 h-3.5 animate-pulse" />
            ) : (
              <Check className="w-3.5 h-3.5" />
            )}
            <span>
              {submitting
                ? `กำลังสร้าง ${calc.remainingCount} งวด...`
                : `สร้างแผนผ่อน (${calc.remainingCount} งวด)`}
            </span>
          </button>
        </div>
      </form>
    </Modal>
  );
}
