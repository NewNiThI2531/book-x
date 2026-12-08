import { useState } from 'react';
import {
  Check,
  Copy,
  Edit3,
  Laptop,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { EQUIPMENT_OWNER_STYLES, EQUIPMENT_STATUS_STYLES } from '../constants';
import { formatBaht, formatThaiDate, getWarrantySummary } from '../lib/format';
import type { Equipment } from '../types';
import { Modal } from './Modal';

interface EquipmentDetailModalProps {
  item: Equipment | null;
  onClose: () => void;
  onEdit: (item: Equipment) => void;
  onDelete: (id: string) => Promise<void>;
}

export function EquipmentDetailModal({
  item,
  onClose,
  onEdit,
  onDelete,
}: EquipmentDetailModalProps) {
  const [copied, setCopied] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!item) return null;

  const warranty = getWarrantySummary(item.warrantyExpiry);

  const handleCopySerial = async () => {
    if (!item.serialNumber) return;
    try {
      await navigator.clipboard.writeText(item.serialNumber);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    try {
      await onDelete(item.id);
      setConfirmingDelete(false);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal open={Boolean(item)} onClose={onClose} maxWidthClass="max-w-lg" hideHeader>
      {/* Compact h-48 Image Banner */}
      <div className="relative h-48 w-full bg-[#171719] border-b border-[#2C2C2E] overflow-hidden flex items-center justify-center">
        {item.imageUrl ? (
          <img
            src={item.imageUrl}
            alt={item.name}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="flex flex-col items-center gap-2 text-[#636366]">
            <Laptop className="w-10 h-10 stroke-[1.5]" />
            <span className="text-xs">{item.category}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 right-3 p-1.5 rounded-md bg-[#121212]/85 border border-[#2C2C2E] text-[#A1A1A6] hover:text-[#F5F5F7] hover:border-[#48484A] transition-colors cursor-pointer"
          aria-label="ปิดหน้าต่าง"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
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
      </div>

      {/* Content */}
      <div className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs text-[#8E8E93]">
              {item.brand ? `${item.brand} · ` : ''}
              {item.category}
            </p>
            <h2 className="text-lg font-semibold text-[#F5F5F7] tracking-tight mt-0.5 break-words">
              {item.name}
            </h2>
          </div>
          <div className="text-right shrink-0">
            <p className="text-[11px] text-[#8E8E93]">ราคา</p>
            <p className="text-base font-semibold text-[#F5F5F7] tabular-nums">
              {formatBaht(item.price)}
            </p>
          </div>
        </div>

        {/* Serial Number Copyable Box */}
        {item.serialNumber && (
          <div className="flex items-center justify-between gap-3 px-3 py-2 rounded-md bg-[#171719] border border-[#2C2C2E]">
            <div className="min-w-0">
              <p className="text-[11px] text-[#8E8E93]">Serial Number</p>
              <p className="text-xs font-mono text-[#F5F5F7] truncate mt-0.5">
                {item.serialNumber}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopySerial}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-400">คัดลอกแล้ว</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>คัดลอก</span>
                </>
              )}
            </button>
          </div>
        )}

        {/* Metadata Grid */}
        <div className="grid grid-cols-2 gap-3 text-xs">
          <div className="p-3 rounded-md bg-[#171719] border border-[#2C2C2E]">
            <p className="text-[#8E8E93] mb-1">วันที่ซื้อ</p>
            <p className="text-[#F5F5F7] font-medium">{formatThaiDate(item.purchaseDate)}</p>
          </div>

          <div className="p-3 rounded-md bg-[#171719] border border-[#2C2C2E]">
            <p className="text-[#8E8E93] mb-1">การรับประกัน</p>
            <div className="flex items-center gap-1.5">
              {warranty.tone === 'warning' || warranty.tone === 'expired' ? (
                <ShieldAlert
                  className={`w-3.5 h-3.5 shrink-0 ${
                    warranty.tone === 'warning' ? 'text-amber-400' : 'text-rose-400'
                  }`}
                />
              ) : (
                <ShieldCheck
                  className={`w-3.5 h-3.5 shrink-0 ${
                    warranty.tone === 'ok' ? 'text-emerald-400' : 'text-[#8E8E93]'
                  }`}
                />
              )}
              <span
                className={`font-medium ${
                  warranty.tone === 'warning'
                    ? 'text-amber-400'
                    : warranty.tone === 'expired'
                      ? 'text-rose-400'
                      : warranty.tone === 'ok'
                        ? 'text-emerald-400'
                        : 'text-[#8E8E93]'
                }`}
              >
                {warranty.label}
              </span>
            </div>
            {item.warrantyExpiry && (
              <p className="text-[11px] text-[#8E8E93] mt-0.5">
                หมดอายุ {formatThaiDate(item.warrantyExpiry)}
              </p>
            )}
          </div>
        </div>

        {/* Location */}
        {item.location && (
          <div className="flex items-center gap-2 text-xs text-[#A1A1A6]">
            <MapPin className="w-3.5 h-3.5 text-[#8E8E93] shrink-0" />
            <span>ตำแหน่งจัดเก็บ: {item.location}</span>
          </div>
        )}

        {/* Tags */}
        {item.tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <Tag className="w-3.5 h-3.5 text-[#8E8E93] mr-0.5" />
            {item.tags.map((tag) => (
              <span
                key={tag}
                className="px-2 py-0.5 rounded-sm text-[11px] bg-[#171719] border border-[#2C2C2E] text-[#A1A1A6]"
              >
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Notes */}
        {item.notes && (
          <div className="p-3 rounded-md bg-[#171719] border border-[#2C2C2E]">
            <p className="text-[11px] text-[#8E8E93] mb-1">หมายเหตุ</p>
            <p className="text-xs text-[#F5F5F7] leading-relaxed whitespace-pre-wrap">
              {item.notes}
            </p>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#2C2C2E]">
          {confirmingDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-rose-400">ยืนยันลบอุปกรณ์นี้?</span>
              <button
                type="button"
                disabled={deleting}
                onClick={handleDelete}
                className="h-8 px-3 rounded-md bg-rose-500/20 border border-rose-500/40 hover:bg-rose-500/30 text-xs font-medium text-rose-300 transition-colors cursor-pointer"
              >
                {deleting ? 'กำลังลบ...' : 'ลบเลย'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                className="h-8 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] cursor-pointer"
              >
                ยกเลิก
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-rose-500/40 text-xs font-medium text-[#A1A1A6] hover:text-rose-400 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>ลบ</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onEdit(item)}
            className="inline-flex items-center gap-1.5 h-8 px-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/30 text-xs font-medium transition-colors cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>แก้ไขข้อมูล</span>
          </button>
        </div>
      </div>
    </Modal>
  );
}
