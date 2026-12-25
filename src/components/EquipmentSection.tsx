import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Laptop,
  LayoutGrid,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
  X,
} from 'lucide-react';
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_OWNER_STYLES,
  EQUIPMENT_OWNER_TYPES,
  EQUIPMENT_STATUSES,
  EQUIPMENT_STATUS_STYLES,
} from '../constants';
import {
  downloadCsv,
  equipmentNeedsAttention,
  formatBaht,
  getWarrantySummary,
  localDateStamp,
} from '../lib/format';
import type {
  Equipment,
  EquipmentCategory,
  EquipmentInput,
  EquipmentOwnerType,
  EquipmentStatus,
} from '../types';
import { EquipmentDetailModal } from './EquipmentDetailModal';
import { EquipmentFormModal } from './EquipmentFormModal';
import { LoadingState } from './LoadingState';

type EquipmentSort = 'newest' | 'price_desc' | 'price_asc' | 'warranty_asc' | 'name_asc';

interface EquipmentSectionProps {
  items: Equipment[];
  loading: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  onCreate: (input: EquipmentInput) => Promise<void>;
  onUpdate: (id: string, input: EquipmentInput) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function EquipmentSection({
  items,
  loading,
  canCreate = true,
  canEdit = true,
  canDelete = true,
  onCreate,
  onUpdate,
  onDelete,
}: EquipmentSectionProps) {
  const [search, setSearch] = useState('');
  const [ownerFilter, setOwnerFilter] = useState<'ทั้งหมด' | EquipmentOwnerType>('ทั้งหมด');
  const [categoryFilter, setCategoryFilter] = useState<'ทั้งหมด' | EquipmentCategory>('ทั้งหมด');
  const [statusFilter, setStatusFilter] = useState<'ทั้งหมด' | EquipmentStatus>('ทั้งหมด');
  const [attentionOnly, setAttentionOnly] = useState(false);
  const [sortBy, setSortBy] = useState<EquipmentSort>('newest');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [detailItem, setDetailItem] = useState<Equipment | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Equipment | null>(null);

  const totalValue = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.price) || 0), 0),
    [items]
  );

  const attentionCount = useMemo(
    () => items.filter(equipmentNeedsAttention).length,
    [items]
  );

  const ownerCounts = useMemo(() => {
    const map: Record<string, number> = { ทั้งหมด: items.length };
    for (const o of EQUIPMENT_OWNER_TYPES) map[o] = 0;
    for (const item of items) {
      map[item.ownerType] = (map[item.ownerType] ?? 0) + 1;
    }
    return map;
  }, [items]);

  const availableCategories = useMemo(() => {
    const present = new Set(items.map((i) => i.category));
    if (categoryFilter !== 'ทั้งหมด') present.add(categoryFilter);
    return EQUIPMENT_CATEGORIES.filter((c) => present.has(c));
  }, [items, categoryFilter]);

  const availableStatuses = useMemo(() => {
    const present = new Set(items.map((i) => i.status));
    if (statusFilter !== 'ทั้งหมด') present.add(statusFilter);
    return EQUIPMENT_STATUSES.filter((s) => present.has(s));
  }, [items, statusFilter]);

  const activeMobileFilterCount =
    (categoryFilter !== 'ทั้งหมด' ? 1 : 0) +
    (statusFilter !== 'ทั้งหมด' ? 1 : 0) +
    (sortBy !== 'newest' ? 1 : 0) +
    (attentionOnly ? 1 : 0);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((item) => {
      if (ownerFilter !== 'ทั้งหมด' && item.ownerType !== ownerFilter) return false;
      if (categoryFilter !== 'ทั้งหมด' && item.category !== categoryFilter) return false;
      if (statusFilter !== 'ทั้งหมด' && item.status !== statusFilter) return false;
      if (attentionOnly && !equipmentNeedsAttention(item)) return false;

      if (q) {
        const haystack = [
          item.name,
          item.brand,
          item.serialNumber,
          item.location,
          item.tags.join(' '),
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      switch (sortBy) {
        case 'price_desc':
          return b.price - a.price;
        case 'price_asc':
          return a.price - b.price;
        case 'name_asc':
          return a.name.localeCompare(b.name, 'th');
        case 'warranty_asc': {
          const wa = a.warrantyExpiry ? new Date(a.warrantyExpiry).getTime() : Number.MAX_SAFE_INTEGER;
          const wb = b.warrantyExpiry ? new Date(b.warrantyExpiry).getTime() : Number.MAX_SAFE_INTEGER;
          return wa - wb;
        }
        case 'newest':
        default:
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
    });
  }, [items, search, ownerFilter, categoryFilter, statusFilter, attentionOnly, sortBy]);

  const filteredTotalValue = useMemo(
    () => filteredItems.reduce((sum, item) => sum + (Number(item.price) || 0), 0),
    [filteredItems]
  );

  const hasActiveFilters =
    Boolean(search.trim()) ||
    ownerFilter !== 'ทั้งหมด' ||
    categoryFilter !== 'ทั้งหมด' ||
    statusFilter !== 'ทั้งหมด' ||
    attentionOnly ||
    sortBy !== 'newest';

  const handleExportCsv = () => {
    const headers = [
      'ชื่ออุปกรณ์',
      'แบรนด์',
      'หมวดอุปกรณ์',
      'ประเภท',
      'สถานะ',
      'Serial Number',
      'วันที่ซื้อ',
      'วันหมดประกัน',
      'ราคา (บาท)',
      'ตำแหน่งจัดเก็บ',
      'แท็ก',
      'หมายเหตุ',
    ];
    const rows = filteredItems.map((item) => [
      item.name,
      item.brand,
      item.category,
      item.ownerType,
      item.status,
      item.serialNumber,
      item.purchaseDate,
      item.warrantyExpiry,
      item.price,
      item.location,
      (item.tags ?? []).join('; '),
      item.notes,
    ]);
    const dateStamp = localDateStamp();
    downloadCsv(`bookx-equipment-${dateStamp}.csv`, headers, rows);
  };

  const handleFormSubmit = async (input: EquipmentInput, editingId?: string) => {
    if (editingId) {
      await onUpdate(editingId, input);
    } else {
      await onCreate(input);
    }
  };

  return (
    <section className="space-y-4">
      {/* Top Summary & Primary CTA */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-md bg-sky-500/12 border border-sky-400/25 flex items-center justify-center shrink-0">
              <Laptop className="w-4 h-4 text-sky-400" />
            </div>
            <h1 className="text-lg font-semibold tracking-tight text-[#F5F5F7]">อุปกรณ์ทั้งหมด</h1>
          </div>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs sm:text-sm text-[#98989D]">
            <span>
              ทั้งหมด <strong className="text-[#F5F5F7] font-semibold">{items.length}</strong> รายการ ·
              มูลค่ารวม{' '}
              <strong className="text-sky-300 font-semibold tabular-nums">
                {formatBaht(totalValue)}
              </strong>
            </span>

            {attentionCount > 0 && (
              <button
                type="button"
                onClick={() => setAttentionOnly((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-sm text-xs font-medium border transition-colors cursor-pointer ${
                  attentionOnly
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/50'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/25 hover:border-amber-400/50'
                }`}
              >
                <AlertTriangle className="w-3 h-3" />
                <span>ต้องติดตาม {attentionCount} รายการ</span>
                {attentionOnly && <X className="w-3 h-3 ml-0.5" />}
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
              <span>เพิ่มอุปกรณ์</span>
            </button>
          )}
        </div>
      </div>

      {/* Owner Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1.5 border-b border-[#2C2C2E]">
        {(['ทั้งหมด', ...EQUIPMENT_OWNER_TYPES] as const).map((tab) => {
          const active = ownerFilter === tab;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => setOwnerFilter(tab)}
              className={`min-h-[38px] px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                active
                  ? 'bg-sky-500/15 text-sky-200 border-sky-400/30'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7] hover:bg-[#1C1C1E]'
              }`}
            >
              {tab}
              <span className={`ml-1.5 text-[11px] ${active ? 'text-sky-300' : 'text-[#6E6E73]'}`}>
                {ownerCounts[tab] ?? 0}
              </span>
            </button>
          );
        })}
      </div>

      {/* Filter Bar — Mobile Search + Collapsible Filter Panel / iPad & Desktop Wrap-Safe */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 md:w-3.5 md:h-3.5 text-[#6E6E73] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อ, แบรนด์, Serial, ตำแหน่ง..."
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
            className={`md:hidden h-11 px-3.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer ${
              mobileFiltersOpen || activeMobileFilterCount > 0
                ? 'bg-sky-500/15 text-sky-200 border-sky-400/40'
                : 'bg-[#1C1C1E] text-[#D1D1D6] border-[#2C2C2E]'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>กรอง</span>
            {activeMobileFilterCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-sky-500/25 text-sky-200 tabular-nums">
                {activeMobileFilterCount}
              </span>
            )}
          </button>

          {/* Desktop/iPad Inline Selects */}
          <div className="hidden md:flex flex-wrap items-center gap-2">
            <select
              aria-label="หมวดอุปกรณ์"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ทั้งหมด' | EquipmentCategory)}
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">หมวด: ทั้งหมด</option>
              {availableCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="สถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ทั้งหมด' | EquipmentStatus)}
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">สถานะ: ทั้งหมด</option>
              {availableStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="เรียงลำดับ"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as EquipmentSort)}
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7]"
            >
              <option value="newest">เรียง: อัปเดตล่าสุด</option>
              <option value="price_desc">ราคา: สูง → ต่ำ</option>
              <option value="price_asc">ราคา: ต่ำ → สูง</option>
              <option value="warranty_asc">ประกันใกล้หมดก่อน</option>
              <option value="name_asc">ชื่อ: ก → ฮ</option>
            </select>

            {/* Table / Grid View Toggle */}
            <div className="flex items-center p-0.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`h-8 w-8 flex items-center justify-center rounded-sm transition-colors cursor-pointer ${
                  viewMode === 'list'
                    ? 'bg-[#222225] text-sky-300'
                    : 'text-[#98989D] hover:text-[#F5F5F7]'
                }`}
                aria-label="มุมมองตาราง"
                title="มุมมองตาราง"
              >
                <Table2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`h-8 w-8 flex items-center justify-center rounded-sm transition-colors cursor-pointer ${
                  viewMode === 'grid'
                    ? 'bg-[#222225] text-sky-300'
                    : 'text-[#98989D] hover:text-[#F5F5F7]'
                }`}
                aria-label="มุมมองการ์ด"
                title="มุมมองการ์ด"
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setOwnerFilter('ทั้งหมด');
                  setCategoryFilter('ทั้งหมด');
                  setStatusFilter('ทั้งหมด');
                  setAttentionOnly(false);
                  setSortBy('newest');
                }}
                className="h-9 px-2.5 rounded-md text-xs text-[#98989D] hover:text-[#F5F5F7] transition-colors cursor-pointer"
              >
                ล้างตัวกรอง
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Mobile Filter Drawer Panel */}
        {mobileFiltersOpen && (
          <div className="md:hidden p-3 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] space-y-2.5 animate-fade-in">
            <select
              aria-label="หมวดอุปกรณ์"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ทั้งหมด' | EquipmentCategory)}
              className="w-full h-11 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">หมวดอุปกรณ์: ทั้งหมด</option>
              {availableCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="สถานะ"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ทั้งหมด' | EquipmentStatus)}
              className="w-full h-11 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] text-[#F5F5F7]"
            >
              <option value="ทั้งหมด">สถานะ: ทั้งหมด</option>
              {availableStatuses.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>

            <select
              aria-label="เรียงลำดับ"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as EquipmentSort)}
              className="w-full h-11 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] text-[#F5F5F7]"
            >
              <option value="newest">เรียง: อัปเดตล่าสุด</option>
              <option value="price_desc">ราคา: สูง → ต่ำ</option>
              <option value="price_asc">ราคา: ต่ำ → สูง</option>
              <option value="warranty_asc">ประกันใกล้หมดก่อน</option>
              <option value="name_asc">ชื่อ: ก → ฮ</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setOwnerFilter('ทั้งหมด');
                  setCategoryFilter('ทั้งหมด');
                  setStatusFilter('ทั้งหมด');
                  setAttentionOnly(false);
                  setSortBy('newest');
                }}
                className="w-full h-10 rounded-md bg-[#171719] border border-[#2C2C2E] text-xs font-medium text-[#D1D1D6]"
              >
                ล้างตัวกรองทั้งหมด
              </button>
            )}
          </div>
        )}
      </div>

      {/* Content */}
      {loading ? (
        <LoadingState message="กำลังจัดเรียงรายการอุปกรณ์ของคุณ..." />
      ) : filteredItems.length === 0 ? (
        <div className="py-16 px-4 text-center rounded-lg bg-[#1C1C1E] border border-[#2C2C2E]">
          <Laptop className="w-8 h-8 text-[#6E6E73] mx-auto mb-2.5 stroke-[1.5]" />
          <p className="text-sm font-medium text-[#F5F5F7]">ไม่พบรายการอุปกรณ์</p>
          <p className="text-xs text-[#98989D] mt-1">
            {hasActiveFilters
              ? 'ลองปรับคำค้นหาหรือล้างตัวกรองเพื่อดูรายการทั้งหมด'
              : 'เริ่มต้นเพิ่มอุปกรณ์ชิ้นแรกของคุณได้เลย'}
          </p>
        </div>
      ) : viewMode === 'list' ? (
        <>
          {/* iPhone (< md) Compact Touch Card List — zero horizontal scroll */}
          <div className="md:hidden space-y-2.5">
            {filteredItems.map((item) => {
              const warranty = getWarrantySummary(item.warrantyExpiry);
              const needsAttn = equipmentNeedsAttention(item);
              const isInactive = item.status === 'ไม่ได้ใช้' || item.status === 'ส่งคืนแล้ว';

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setDetailItem(item)}
                  className={`w-full text-left p-3.5 rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] active:bg-[#222225] transition-colors cursor-pointer space-y-2.5 ${
                    needsAttn ? 'border-l-2 border-l-amber-400/80' : ''
                  } ${isInactive ? 'opacity-65' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-10 h-10 rounded-md bg-[#121212] border border-[#2C2C2E] overflow-hidden flex items-center justify-center shrink-0">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Laptop className="w-4 h-4 text-sky-400/70" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#F5F5F7] truncate">{item.name}</p>
                        <p className="text-[11px] text-[#98989D] truncate mt-0.5">
                          {item.brand ? `${item.brand} · ` : ''}
                          {item.category}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums shrink-0">
                      {formatBaht(item.price)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2C2C2E]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border ${EQUIPMENT_OWNER_STYLES[item.ownerType]}`}
                      >
                        {item.ownerType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border ${EQUIPMENT_STATUS_STYLES[item.status]}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] ${
                        warranty.tone === 'warning'
                          ? 'text-amber-300 font-medium'
                          : warranty.tone === 'expired'
                            ? 'text-rose-300'
                            : 'text-[#98989D]'
                      }`}
                    >
                      {warranty.label}
                    </span>
                  </div>
                </button>
              );
            })}

            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#222225] border border-[#2C2C2E] text-xs font-medium">
              <span className="text-[#98989D]">รวมที่แสดง ({filteredItems.length} รายการ)</span>
              <span className="text-sky-300 font-semibold tabular-nums">
                {formatBaht(filteredTotalValue)}
              </span>
            </div>
          </div>

          {/* iPad 10 & Desktop (md+) Spreadsheet Table */}
          <div className="hidden md:block rounded-lg border border-[#2C2C2E] border-t-2 border-t-sky-400/60 bg-[#1C1C1E] overflow-hidden shadow-sm shadow-black/20">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#222225] border-b border-[#2C2C2E] text-[12px] font-medium text-[#D1D1D6]">
                  <th className="hidden lg:table-cell py-2.5 px-3 w-11 text-center border-r border-[#2A2A2D]">
                    #
                  </th>
                  <th className="py-2.5 px-3.5 border-r border-[#2A2A2D]">อุปกรณ์</th>
                  <th className="hidden lg:table-cell py-2.5 px-3.5 w-44 border-r border-[#2A2A2D]">
                    หมวดอุปกรณ์
                  </th>
                  <th className="py-2.5 px-3.5 w-32 border-r border-[#2A2A2D]">การรับประกัน</th>
                  <th className="py-2.5 px-3 w-26 text-center border-r border-[#2A2A2D]">
                    ประเภท
                  </th>
                  <th className="py-2.5 px-3 w-26 text-center border-r border-[#2A2A2D]">
                    สถานะ
                  </th>
                  <th className="py-2.5 px-3.5 w-28 text-right">ราคา</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2A2A2D] text-[13px]">
                {filteredItems.map((item, idx) => {
                  const warranty = getWarrantySummary(item.warrantyExpiry);
                  const needsAttn = equipmentNeedsAttention(item);
                  const isInactive = item.status === 'ไม่ได้ใช้' || item.status === 'ส่งคืนแล้ว';

                  return (
                    <tr
                      key={item.id}
                      onClick={() => setDetailItem(item)}
                      className={`odd:bg-[#1C1C1E] even:bg-[#171719] hover:bg-[#27272B]/90 transition-colors cursor-pointer ${
                        needsAttn ? 'border-l-2 border-l-amber-400/80' : ''
                      } ${isInactive ? 'opacity-65 hover:opacity-100' : ''}`}
                    >
                      <td className="hidden lg:table-cell py-2.5 px-3 text-center text-xs text-[#6E6E73] tabular-nums border-r border-[#2A2A2D]/60">
                        {idx + 1}
                      </td>

                      <td className="py-2.5 px-3.5 border-r border-[#2A2A2D]/60">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-md bg-[#121212] border border-[#2C2C2E] overflow-hidden flex items-center justify-center shrink-0">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt={item.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Laptop className="w-3.5 h-3.5 text-sky-400/70" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-medium text-[#F5F5F7] truncate">{item.name}</p>
                            <p className="text-[11px] text-[#98989D] truncate">
                              {item.brand || ''}
                              <span className="lg:hidden">
                                {item.brand ? ' · ' : ''}
                                {item.category}
                              </span>
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="hidden lg:table-cell py-2.5 px-3.5 text-xs text-[#98989D] border-r border-[#2A2A2D]/60">
                        {item.category}
                      </td>

                      <td className="py-2.5 px-3.5 border-r border-[#2A2A2D]/60">
                        <span
                          className={`text-xs ${
                            warranty.tone === 'warning'
                              ? 'text-amber-300 font-medium'
                              : warranty.tone === 'expired'
                                ? 'text-rose-300'
                                : warranty.tone === 'ok'
                                  ? 'text-[#D1D1D6]'
                                  : 'text-[#6E6E73]'
                          }`}
                        >
                          {warranty.label}
                        </span>
                      </td>

                      <td className="py-2.5 px-3.5 text-center border-r border-[#2A2A2D]/60">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-sm text-[11px] font-medium border whitespace-nowrap ${EQUIPMENT_OWNER_STYLES[item.ownerType]}`}
                        >
                          {item.ownerType}
                        </span>
                      </td>

                      <td className="py-2.5 px-3.5 text-center border-r border-[#2A2A2D]/60">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-sm text-[11px] font-medium border whitespace-nowrap ${EQUIPMENT_STATUS_STYLES[item.status]}`}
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
                  <td colSpan={4} className="lg:hidden py-2.5 px-3.5 text-right text-[#98989D]">
                    รวมที่แสดง ({filteredItems.length} รายการ)
                  </td>
                  <td colSpan={6} className="hidden lg:table-cell py-2.5 px-3.5 text-right text-[#98989D]">
                    รวมที่แสดง ({filteredItems.length} รายการ)
                  </td>
                  <td className="py-2.5 px-3.5 text-right text-sky-300 text-sm font-semibold tabular-nums whitespace-nowrap">
                    {formatBaht(filteredTotalValue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
        </>
      ) : (
        /* Grid View */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filteredItems.map((item) => {
            const warranty = getWarrantySummary(item.warrantyExpiry);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setDetailItem(item)}
                className="text-left bg-[#1C1C1E] border border-[#2C2C2E] hover:bg-[#232326] hover:border-[#48484A] rounded-lg overflow-hidden transition-colors cursor-pointer flex flex-col"
              >
                <div className="h-36 w-full bg-[#171719] border-b border-[#2C2C2E] flex items-center justify-center overflow-hidden">
                  {item.imageUrl ? (
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Laptop className="w-8 h-8 text-sky-400/50 stroke-[1.5]" />
                  )}
                </div>
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-[#98989D] truncate">
                      {item.brand ? `${item.brand} · ` : ''}
                      {item.category}
                    </p>
                    <p className="text-sm font-medium text-[#F5F5F7] mt-0.5 line-clamp-1">
                      {item.name}
                    </p>
                    <p
                      className={`text-xs mt-1.5 ${
                        warranty.tone === 'warning'
                          ? 'text-amber-300'
                          : warranty.tone === 'expired'
                            ? 'text-rose-300'
                            : 'text-[#98989D]'
                      }`}
                    >
                      {warranty.label}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-[#2C2C2E]">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border ${EQUIPMENT_OWNER_STYLES[item.ownerType]}`}
                      >
                        {item.ownerType}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border ${EQUIPMENT_STATUS_STYLES[item.status]}`}
                      >
                        {item.status}
                      </span>
                    </div>
                    <span className="text-sm font-semibold text-[#F5F5F7] tabular-nums">
                      {formatBaht(item.price)}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Modals */}
      <EquipmentDetailModal
        item={detailItem}
        onClose={() => setDetailItem(null)}
        onEdit={(item) => {
          if (!canEdit) return;
          setDetailItem(null);
          setEditingItem(item);
          setFormOpen(true);
        }}
        onDelete={async (id) => {
          if (!canDelete) return;
          await onDelete(id);
        }}
      />

      <EquipmentFormModal
        open={formOpen}
        editingItem={editingItem}
        onClose={() => {
          setFormOpen(false);
          setEditingItem(null);
        }}
        onSubmit={handleFormSubmit}
      />
    </section>
  );
}
