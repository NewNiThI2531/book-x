import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';
import {
  EQUIPMENT_CATEGORIES,
  EQUIPMENT_OWNER_TYPES,
  EQUIPMENT_STATUSES,
} from '../constants';
import { uploadEquipmentImage } from '../lib/api';
import type {
  Equipment,
  EquipmentCategory,
  EquipmentInput,
  EquipmentOwnerType,
  EquipmentStatus,
} from '../types';
import { Modal } from './Modal';

interface EquipmentFormModalProps {
  open: boolean;
  editingItem: Equipment | null;
  onClose: () => void;
  onSubmit: (input: EquipmentInput, editingId?: string) => Promise<void>;
}

export function EquipmentFormModal({
  open,
  editingItem,
  onClose,
  onSubmit,
}: EquipmentFormModalProps) {
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [category, setCategory] = useState<EquipmentCategory>('คอมพิวเตอร์ / โน้ตบุ๊ก');
  const [ownerType, setOwnerType] = useState<EquipmentOwnerType>('ของตัวเอง');
  const [status, setStatus] = useState<EquipmentStatus>('ใช้งานอยู่');
  const [serialNumber, setSerialNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [warrantyExpiry, setWarrantyExpiry] = useState('');
  const [priceStr, setPriceStr] = useState('');
  const [location, setLocation] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [notes, setNotes] = useState('');

  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setBrand(editingItem.brand);
      setCategory(editingItem.category);
      setOwnerType(editingItem.ownerType);
      setStatus(editingItem.status);
      setSerialNumber(editingItem.serialNumber);
      setPurchaseDate(editingItem.purchaseDate);
      setWarrantyExpiry(editingItem.warrantyExpiry);
      setPriceStr(editingItem.price > 0 ? String(editingItem.price) : '');
      setLocation(editingItem.location);
      setTagsText(editingItem.tags.join(', '));
      setImageUrl(editingItem.imageUrl);
      setNotes(editingItem.notes);
    } else {
      setName('');
      setBrand('');
      setCategory('คอมพิวเตอร์ / โน้ตบุ๊ก');
      setOwnerType('ของตัวเอง');
      setStatus('ใช้งานอยู่');
      setSerialNumber('');
      setPurchaseDate('');
      setWarrantyExpiry('');
      setPriceStr('');
      setLocation('');
      setTagsText('');
      setImageUrl('');
      setNotes('');
    }
    setUploadNote('');
    setError('');
  }, [open, editingItem]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('กรุณาเลือกไฟล์รูปภาพเท่านั้น');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('ขนาดไฟล์รูปภาพต้องไม่เกิน 5 MB');
      return;
    }

    setError('');
    setUploadNote('');
    setUploading(true);
    try {
      const result = await uploadEquipmentImage(file);
      setImageUrl(result.url);
      setUploadNote(
        result.source === 'cloudinary'
          ? 'อัปโหลดไปยัง Cloudinary เรียบร้อยแล้ว'
          : 'แสดงตัวอย่างรูปภาพแบบ Local Preview (Demo Mode)'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถอัปโหลดรูปภาพได้');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('กรุณาระบุชื่ออุปกรณ์');
      return;
    }

    const parsedPrice = priceStr.trim() === '' ? 0 : Number(priceStr);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('กรุณาระบุราคาที่ถูกต้อง');
      return;
    }

    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const payload: EquipmentInput = {
      name: trimmedName,
      brand: brand.trim(),
      category,
      ownerType,
      status,
      serialNumber: serialNumber.trim(),
      purchaseDate,
      warrantyExpiry,
      price: parsedPrice,
      location: location.trim(),
      tags,
      imageUrl: imageUrl.trim(),
      notes: notes.trim(),
    };

    setSubmitting(true);
    try {
      await onSubmit(payload, editingItem?.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกข้อมูลได้');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? 'แก้ไขข้อมูลอุปกรณ์' : 'เพิ่มอุปกรณ์ใหม่'}
      subtitle="บันทึกรายละเอียดอุปกรณ์ ประกัน และตำแหน่งจัดเก็บ"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-5">
        {/* Image Upload + URL Fallback */}
        <div className="p-3.5 rounded-lg bg-[#171719] border border-[#2C2C2E] space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#A1A1A6]">รูปภาพอุปกรณ์</span>
            {imageUrl && (
              <button
                type="button"
                onClick={() => {
                  setImageUrl('');
                  setUploadNote('');
                }}
                className="text-[11px] text-[#8E8E93] hover:text-rose-400 inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                ลบรูปภาพ
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="w-full sm:w-28 h-20 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] overflow-hidden flex items-center justify-center shrink-0">
              {imageUrl ? (
                <img src={imageUrl} alt="Preview" className="w-full h-full object-cover" />
              ) : (
                <ImageIcon className="w-6 h-6 text-[#636366]" />
              )}
            </div>

            <div className="flex-1 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#F5F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  {uploading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{uploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูปภาพ'}</span>
                </button>
                {uploadNote && <span className="text-[11px] text-[#8E8E93]">{uploadNote}</span>}
              </div>

              <input
                type="url"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="หรือวางลิงก์รูปภาพ (URL)"
                className="w-full h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-xs text-[#F5F5F7] placeholder:text-[#636366]"
              />
            </div>
          </div>
        </div>

        {/* Basic Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
              ชื่ออุปกรณ์ <span className="text-rose-400">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder='เช่น MacBook Pro 14" M4 Pro'
              className="w-full h-9 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">ยี่ห้อ / แบรนด์</label>
            <input
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="เช่น Apple, Sony, Logitech"
              className="w-full h-9 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">หมวดอุปกรณ์</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as EquipmentCategory)}
              className="w-full h-9 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7]"
            >
              {EQUIPMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">ประเภท (เจ้าของ)</label>
            <select
              value={ownerType}
              onChange={(e) => setOwnerType(e.target.value as EquipmentOwnerType)}
              className="w-full h-9 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7]"
            >
              {EQUIPMENT_OWNER_TYPES.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">สถานะ</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as EquipmentStatus)}
              className="w-full h-9 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7]"
            >
              {EQUIPMENT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">ราคา (บาท)</label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#8E8E93]">
                ฿
              </span>
              <input
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={priceStr}
                onChange={(e) => setPriceStr(e.target.value)}
                placeholder="0.00"
                className="w-full h-9 pl-7 pr-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366] tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">Serial Number</label>
            <input
              type="text"
              value={serialNumber}
              onChange={(e) => setSerialNumber(e.target.value)}
              placeholder="เช่น C02GX4Q8MD6R"
              className="w-full h-9 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm font-mono text-[#F5F5F7] placeholder:text-[#636366]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">วันที่ซื้อ</label>
            <input
              type="date"
              value={purchaseDate}
              onChange={(e) => setPurchaseDate(e.target.value)}
              className="w-full h-9 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">วันหมดประกัน</label>
            <input
              type="date"
              value={warrantyExpiry}
              onChange={(e) => setWarrantyExpiry(e.target.value)}
              className="w-full h-9 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">ตำแหน่งจัดเก็บ</label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="เช่น โต๊ะทำงาน, ตู้กันชื้น"
              className="w-full h-9 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
              แท็ก <span className="text-[#8E8E93]">(คั่นด้วยเครื่องหมายจุลภาค)</span>
            </label>
            <input
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="เช่น work, applecare, travel"
              className="w-full h-9 px-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">หมายเหตุเพิ่มเติม</label>
            <textarea
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="รายละเอียดประกัน ศูนย์ซ่อม หรืออุปกรณ์เสริมที่มาพร้อมกัน..."
              className="w-full p-3 rounded-md bg-[#171719] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366] resize-none"
            />
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#2C2C2E]">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors cursor-pointer"
          >
            ยกเลิก
          </button>
          <button
            type="submit"
            disabled={submitting || uploading}
            className="h-9 px-4 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/30 disabled:opacity-60 text-xs font-medium transition-colors cursor-pointer"
          >
            {submitting
              ? 'กำลังบันทึก...'
              : editingItem
                ? 'บันทึกการแก้ไข'
                : 'เพิ่มอุปกรณ์'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
