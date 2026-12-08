import { useEffect, useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import {
  SUBSCRIPTION_ARRANGEMENTS,
  SUBSCRIPTION_CYCLES,
  SUBSCRIPTION_STATUSES,
} from '../constants';
import { normalizeUrl } from '../lib/format';
import type {
  Subscription,
  SubscriptionBillingCycle,
  SubscriptionInput,
  SubscriptionPaymentArrangement,
  SubscriptionStatus,
} from '../types';
import { Modal } from './Modal';

interface SubscriptionFormModalProps {
  open: boolean;
  editingItem: Subscription | null;
  onClose: () => void;
  onSubmit: (input: SubscriptionInput, editingId?: string) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
}

export function SubscriptionFormModal({
  open,
  editingItem,
  onClose,
  onSubmit,
  onDelete,
}: SubscriptionFormModalProps) {
  const [name, setName] = useState('');
  const [billingCycle, setBillingCycle] = useState<SubscriptionBillingCycle>('รายเดือน');
  const [priceStr, setPriceStr] = useState('');
  const [nextBillingDate, setNextBillingDate] = useState('');
  const [paymentArrangement, setPaymentArrangement] =
    useState<SubscriptionPaymentArrangement>('จ่ายเอง');
  const [status, setStatus] = useState<SubscriptionStatus>('ต่ออายุอยู่');
  const [paymentMethod, setPaymentMethod] = useState('');
  const [accountEmail, setAccountEmail] = useState('');
  const [manageUrl, setManageUrl] = useState('');
  const [notes, setNotes] = useState('');

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setName(editingItem.name);
      setBillingCycle(editingItem.billingCycle);
      setPriceStr(editingItem.price > 0 ? String(editingItem.price) : '');
      setNextBillingDate(editingItem.nextBillingDate);
      setPaymentArrangement(editingItem.paymentArrangement);
      setStatus(editingItem.status);
      setPaymentMethod(editingItem.paymentMethod);
      setAccountEmail(editingItem.accountEmail);
      setManageUrl(editingItem.manageUrl);
      setNotes(editingItem.notes);
    } else {
      setName('');
      setBillingCycle('รายเดือน');
      setPriceStr('');
      setNextBillingDate('');
      setPaymentArrangement('จ่ายเอง');
      setStatus('ต่ออายุอยู่');
      setPaymentMethod('');
      setAccountEmail('');
      setManageUrl('');
      setNotes('');
    }
    setError('');
    setConfirmingDelete(false);
  }, [open, editingItem]);

  const isOneTime = billingCycle === 'รายครั้ง';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const trimmedName = name.trim();
    if (!trimmedName) {
      setError('กรุณาระบุชื่อบริการ');
      return;
    }

    const parsedPrice = priceStr.trim() === '' ? 0 : Number(priceStr);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      setError('กรุณาระบุราคาที่ถูกต้อง');
      return;
    }

    const payload: SubscriptionInput = {
      name: trimmedName,
      billingCycle,
      price: parsedPrice,
      nextBillingDate: isOneTime ? '' : nextBillingDate,
      paymentArrangement,
      status,
      paymentMethod: paymentMethod.trim(),
      accountEmail: accountEmail.trim(),
      manageUrl: normalizeUrl(manageUrl),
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

  const handleDelete = async () => {
    if (!editingItem || !onDelete) return;
    setDeleting(true);
    try {
      await onDelete(editingItem.id);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editingItem ? 'แก้ไข Subscription' : 'เพิ่ม Subscription ใหม่'}
      subtitle="จัดการรอบบิล การหารค่าใช้จ่าย และช่องทางตัดเงิน"
      maxWidthClass="max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-5">
        {/* Section 1: ข้อมูลบริการ */}
        <div className="p-4 rounded-lg bg-[#171719] border border-[#2C2C2E] space-y-4">
          <h3 className="text-xs font-semibold text-[#F5F5F7] tracking-wide">
            1. ข้อมูลบริการ
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                ชื่อบริการ <span className="text-rose-400">*</span>
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="เช่น iCloud+ 2TB, YouTube Premium, ChatGPT Plus"
                className="w-full h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">รอบบิล</label>
              <div className="grid grid-cols-3 gap-1 p-1 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
                {SUBSCRIPTION_CYCLES.map((cycle) => {
                  const active = billingCycle === cycle;
                  return (
                    <button
                      key={cycle}
                      type="button"
                      onClick={() => {
                        setBillingCycle(cycle);
                        if (cycle === 'รายครั้ง') setNextBillingDate('');
                      }}
                      className={`h-7 rounded-sm text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#1E3A8A] text-[#F5F5F7] border border-blue-400/30'
                          : 'text-[#8E8E93] hover:text-[#F5F5F7]'
                      }`}
                    >
                      {cycle}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                ราคา (บาท)
              </label>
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
                  placeholder="เช่น 349 หรือ 199.50"
                  className="w-full h-9 pl-7 pr-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366] tabular-nums"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                วันหมดอายุ / ตัดรอบถัดไป
                {isOneTime && (
                  <span className="text-[#636366] ml-1.5">(ไม่จำเป็นสำหรับรายการจ่ายรายครั้ง)</span>
                )}
              </label>
              <input
                type="date"
                value={isOneTime ? '' : nextBillingDate}
                disabled={isOneTime}
                onChange={(e) => setNextBillingDate(e.target.value)}
                className="w-full h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none disabled:opacity-40 disabled:cursor-not-allowed text-sm text-[#F5F5F7]"
              />
            </div>
          </div>
        </div>

        {/* Section 2: รูปแบบการจ่าย & สถานะ */}
        <div className="p-4 rounded-lg bg-[#171719] border border-[#2C2C2E] space-y-4">
          <h3 className="text-xs font-semibold text-[#F5F5F7] tracking-wide">
            2. รูปแบบการจ่าย & สถานะ
          </h3>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
              รูปแบบการจ่าย
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
              {SUBSCRIPTION_ARRANGEMENTS.map((arr) => {
                const active = paymentArrangement === arr;
                return (
                  <button
                    key={arr}
                    type="button"
                    onClick={() => setPaymentArrangement(arr)}
                    className={`h-8 rounded-sm text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3A8A] text-[#F5F5F7] border border-blue-400/30'
                        : 'text-[#8E8E93] hover:text-[#F5F5F7]'
                    }`}
                  >
                    {arr}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">สถานะ</label>
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-md bg-[#1C1C1E] border border-[#2C2C2E]">
              {SUBSCRIPTION_STATUSES.map((st) => {
                const active = status === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatus(st)}
                    className={`h-8 rounded-sm text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#1E3A8A] text-[#F5F5F7] border border-blue-400/30'
                        : 'text-[#8E8E93] hover:text-[#F5F5F7]'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Section 3: การจ่ายเงิน & รายละเอียดเพิ่มเติม */}
        <div className="p-4 rounded-lg bg-[#171719] border border-[#2C2C2E] space-y-3.5">
          <h3 className="text-xs font-semibold text-[#F5F5F7] tracking-wide">
            3. การจ่ายเงิน & รายละเอียดเพิ่มเติม
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                ช่องทางตัดเงิน / บัตร
              </label>
              <input
                type="text"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                placeholder="เช่น KBank Visa ••4219, TrueMoney"
                className="w-full h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                อีเมลบัญชีที่สมัคร
              </label>
              <input
                type="email"
                value={accountEmail}
                onChange={(e) => setAccountEmail(e.target.value)}
                placeholder="เช่น name@example.com"
                className="w-full h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                ลิงก์หน้าจัดการบริการ{' '}
                <span className="text-[#8E8E93]">(เติม https:// ให้อัตโนมัติ)</span>
              </label>
              <input
                type="text"
                value={manageUrl}
                onChange={(e) => setManageUrl(e.target.value)}
                onBlur={() => {
                  if (manageUrl.trim()) {
                    setManageUrl(normalizeUrl(manageUrl));
                  }
                }}
                placeholder="เช่น icloud.com/settings หรือ https://..."
                className="w-full h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">หมายเหตุ</label>
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="รายละเอียดแผนสมาชิก หรือหมายเหตุการหารค่าใช้จ่าย..."
                className="w-full p-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366] resize-none"
              />
            </div>
          </div>
        </div>

        {error && (
          <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
            {error}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between gap-2 pt-3 border-t border-[#2C2C2E]">
          <div>
            {editingItem && onDelete && (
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
                    className="h-8 px-2.5 rounded-md bg-[#171719] border border-[#2C2C2E] text-xs text-[#A1A1A6] cursor-pointer"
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
              )
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-3.5 rounded-md bg-[#171719] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] transition-colors cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 text-xs font-medium transition-colors cursor-pointer"
            >
              {submitting
                ? 'กำลังบันทึก...'
                : editingItem
                  ? 'บันทึกการแก้ไข'
                  : 'เพิ่ม Subscription'}
            </button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
