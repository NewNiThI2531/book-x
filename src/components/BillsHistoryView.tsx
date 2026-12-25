import { useMemo, useState } from 'react';
import { ArrowLeft, Calendar, Download, Edit3, History, Search, X } from 'lucide-react';
import { BILL_STATUS_STYLES } from '../constants';
import {
  downloadCsv,
  formatBaht,
  formatShortDayMonth,
  formatThaiDate,
  formatThaiMonth,
  getEffectiveBillingMonth,
  stripPostCutoffTag,
} from '../lib/format';
import type { Bill } from '../types';

interface BillsHistoryViewProps {
  historyItems: Bill[];
  canEdit?: boolean;
  onBack: () => void;
  onEditBill: (bill: Bill) => void;
}

export function BillsHistoryView({
  historyItems,
  canEdit = true,
  onBack,
  onEditBill,
}: BillsHistoryViewProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>('ทั้งหมด');
  const [providerFilter, setProviderFilter] = useState<string>('ทั้งหมด');
  const [search, setSearch] = useState('');

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    for (const b of historyItems) {
      const m = getEffectiveBillingMonth(b);
      if (m) set.add(m);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [historyItems]);

  const availableProviders = useMemo(() => {
    const set = new Set<string>();
    for (const b of historyItems) {
      if (b.provider) set.add(b.provider);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'en'));
  }, [historyItems]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return historyItems
      .filter((b) => {
        if (selectedMonth !== 'ทั้งหมด' && getEffectiveBillingMonth(b) !== selectedMonth) {
          return false;
        }
        if (providerFilter !== 'ทั้งหมด' && b.provider !== providerFilter) return false;
        if (q) {
          const hay = [
            b.title,
            b.provider,
            stripPostCutoffTag(b.notes),
            b.splits.map((s) => `${s.person} ${s.note}`).join(' '),
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        getEffectiveBillingMonth(b).localeCompare(getEffectiveBillingMonth(a))
      );
  }, [historyItems, selectedMonth, providerFilter, search]);

  const totalAmount = useMemo(
    () => filtered.reduce((sum, b) => sum + (Number(b.totalAmount) || 0), 0),
    [filtered]
  );

  // Group by effective month for clean archival reading
  const groupedByMonth = useMemo(() => {
    const map = new Map<string, Bill[]>();
    for (const b of filtered) {
      const m = getEffectiveBillingMonth(b) || 'ไม่ระบุเดือน';
      const arr = map.get(m) ?? [];
      arr.push(b);
      map.set(m, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [filtered]);

  const handleExportCsv = () => {
    const headers = [
      'รอบบิล',
      'ชื่อบิล',
      'ผู้ให้บริการ',
      'วันเริ่มรอบใช้จ่าย',
      'วันตัดรอบบิล',
      'จ่ายไม่เกินวันที่',
      'สถานะบิล',
      'ยอดรวม (บาท)',
      'รายละเอียดการหารรายคน',
      'หมายเหตุ',
    ];
    const rows = filtered.map((b) => [
      getEffectiveBillingMonth(b),
      b.title,
      b.provider,
      b.cycleStartDate,
      b.statementDate,
      b.dueDate,
      b.status,
      b.totalAmount,
      b.splits
        .map(
          (s) =>
            `${s.person}: ${s.amount} (${s.settled ? 'โอนคืนแล้ว' : 'ยังไม่โอน'}${s.note ? ` - ${s.note}` : ''})`
        )
        .join(' | '),
      stripPostCutoffTag(b.notes),
    ]);
    downloadCsv('bookx-bills-history.csv', headers, rows);
  };

  return (
    <section className="space-y-4 animate-fade-in">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>กลับหน้าบิลปัจจุบัน</span>
          </button>
          <div>
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-violet-300" />
              <h1 className="text-base sm:text-lg font-semibold text-[#F5F5F7]">
                ประวัติรอบบิลก่อนหน้า
              </h1>
            </div>
            <p className="text-xs text-[#8E8E93]">
              รวม {filtered.length} รายการ · ยอดรวม{' '}
              <strong className="text-[#F5F5F7] tabular-nums">{formatBaht(totalAmount)}</strong>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          disabled={filtered.length === 0}
          className="h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:bg-[#222225] hover:border-[#48484A] disabled:opacity-40 text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer self-start sm:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          <span>ส่งออกประวัติ CSV</span>
        </button>
      </div>

      {/* Filters */}
      {historyItems.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาในประวัติรอบบิลเก่า..."
              className="w-full h-9 pl-8 pr-8 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] placeholder:text-[#6E6E73]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#98989D] hover:text-[#F5F5F7] cursor-pointer"
                aria-label="ล้างคำค้นหา"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <select
            aria-label="เลือกเดือนย้อนหลัง"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
          >
            <option value="ทั้งหมด">ทุกเดือนย้อนหลัง</option>
            {availableMonths.map((m) => (
              <option key={m} value={m}>
                {formatThaiMonth(m)}
              </option>
            ))}
          </select>

          <select
            aria-label="ผู้ให้บริการ"
            value={providerFilter}
            onChange={(e) => setProviderFilter(e.target.value)}
            className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] text-xs text-[#F5F5F7]"
          >
            <option value="ทั้งหมด">ผู้ให้บริการ: ทั้งหมด</option>
            {availableProviders.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      )}

      {/* Empty State or Month-Grouped History */}
      {historyItems.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <History className="w-8 h-8 text-[#6E6E73] mx-auto mb-2.5 stroke-[1.5]" />
          <p className="text-sm font-medium text-[#F5F5F7]">ยังไม่มีประวัติรอบบิลก่อนหน้า</p>
          <p className="text-xs text-[#98989D] mt-1 max-w-md mx-auto leading-relaxed">
            เมื่อเข้าสู่เดือนใหม่ รายการของรอบบิลเดือนก่อนหน้าจะถูกย้ายมาเก็บไว้ในหน้าประวัติให้อัตโนมัติ เพื่อไม่ให้ปนกับรอบบิลปัจจุบัน
          </p>
        </div>
      ) : groupedByMonth.length === 0 ? (
        <div className="py-12 px-4 text-center rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <p className="text-sm text-[#F5F5F7]">ไม่พบรายการประวัติที่ตรงกับเงื่อนไข</p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByMonth.map(([month, monthBills]) => {
            const monthTotal = monthBills.reduce((s, b) => s + (Number(b.totalAmount) || 0), 0);
            return (
              <div
                key={month}
                className="rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-[#222225] border-b border-[#2C2C2E] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#F5F5F7]">
                    <Calendar className="w-3.5 h-3.5 text-violet-300" />
                    <span>{formatThaiMonth(month)}</span>
                    <span className="text-[11px] font-normal text-[#8E8E93]">
                      ({monthBills.length} รายการ)
                    </span>
                  </div>
                  <span className="text-xs font-semibold text-emerald-300 tabular-nums">
                    รวม {formatBaht(monthTotal)}
                  </span>
                </div>

                <div className="divide-y divide-[#2A2A2D]">
                  {monthBills.map((bill) => (
                    <div
                      key={bill.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-[#232326] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-medium text-[#F5F5F7]">{bill.title}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-sm text-[10px] font-medium border ${BILL_STATUS_STYLES[bill.status]}`}
                          >
                            {bill.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#8E8E93] mt-0.5">
                          {bill.provider}
                          {bill.cycleStartDate && bill.statementDate
                            ? ` · รอบ ${formatShortDayMonth(bill.cycleStartDate)}–${formatShortDayMonth(bill.statementDate)}`
                            : ''}
                          {bill.dueDate ? ` · จ่ายไม่เกิน ${formatThaiDate(bill.dueDate)}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <span className="text-xs font-semibold text-[#F5F5F7] tabular-nums">
                          {formatBaht(bill.totalAmount)}
                        </span>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEditBill(bill)}
                            className="h-8 w-8 sm:h-7 sm:w-7 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-[#98989D] hover:text-[#F5F5F7] inline-flex items-center justify-center cursor-pointer"
                            aria-label={`ดูหรือแก้ไข ${bill.title}`}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
