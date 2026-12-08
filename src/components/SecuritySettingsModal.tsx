import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Shield,
  Smartphone,
} from 'lucide-react';
import type { MfaSetupPayload } from '../types';
import { Modal } from './Modal';

interface SecuritySettingsModalProps {
  open: boolean;
  onClose: () => void;
  onChangePassword: (oldPassword: string, newPassword: string) => Promise<void>;
  onRequestMfaReset: (currentPassword: string) => Promise<MfaSetupPayload>;
  onVerifyMfaReset: (code: string) => Promise<{ backupCodes: string[] }>;
}

export function SecuritySettingsModal({
  open,
  onClose,
  onChangePassword,
  onRequestMfaReset,
  onVerifyMfaReset,
}: SecuritySettingsModalProps) {
  const [tab, setTab] = useState<'password' | 'mfa'>('password');

  // Password tab state
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // MFA reset tab state
  const [mfaCurrentPassword, setMfaCurrentPassword] = useState('');
  const [mfaSetup, setMfaSetup] = useState<MfaSetupPayload | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [newBackupCodes, setNewBackupCodes] = useState<string[]>([]);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const resetAndClose = () => {
    setOldPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPasswords(false);
    setMfaCurrentPassword('');
    setMfaSetup(null);
    setOtpCode('');
    setNewBackupCodes([]);
    setError('');
    setTab('password');
    onClose();
  };

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!oldPassword) {
      setError('กรุณากรอกรหัสผ่านเดิม');
      return;
    }
    if (newPassword.length < 8) {
      setError('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('ยืนยันรหัสผ่านใหม่ไม่ตรงกัน');
      return;
    }

    setSubmitting(true);
    try {
      await onChangePassword(oldPassword, newPassword);
      resetAndClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนรหัสผ่านได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestMfa = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!mfaCurrentPassword) {
      setError('กรุณากรอกรหัสผ่านปัจจุบันเพื่อยืนยันตัวตน');
      return;
    }
    setSubmitting(true);
    try {
      const payload = await onRequestMfaReset(mfaCurrentPassword);
      setMfaSetup(payload);
      setMfaCurrentPassword('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถสร้างรหัส MFA ใหม่ได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const cleaned = otpCode.replace(/\s|-/g, '');
    if (!/^\d{6}$/.test(cleaned)) {
      setError('กรุณากรอกรหัส OTP 6 หลัก');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onVerifyMfaReset(cleaned);
      setNewBackupCodes(res.backupCodes);
      setMfaSetup(null);
      setOtpCode('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'รหัส OTP 6 หลักไม่ถูกต้อง');
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = async (text: string, type: 'secret' | 'backup') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'secret') {
        setCopiedSecret(true);
        setTimeout(() => setCopiedSecret(false), 1800);
      } else {
        setCopiedBackup(true);
        setTimeout(() => setCopiedBackup(false), 1800);
      }
    } catch {
      // ignore
    }
  };

  return (
    <Modal
      open={open}
      onClose={resetAndClose}
      title="ตั้งค่าความปลอดภัย"
      subtitle="จัดการรหัสผ่านหลักและการยืนยันตัวตนสองชั้น (MFA TOTP)"
      maxWidthClass="max-w-md"
    >
      <div className="p-5 space-y-4">
        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-md bg-[#121212] border border-[#2C2C2E]">
          <button
            type="button"
            onClick={() => {
              setTab('password');
              setError('');
            }}
            className={`h-8 rounded-sm text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'password'
                ? 'bg-[#1E3A8A] text-[#F5F5F7] border border-blue-400/30'
                : 'text-[#8E8E93] hover:text-[#F5F5F7]'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>เปลี่ยนรหัสผ่าน</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('mfa');
              setError('');
            }}
            className={`h-8 rounded-sm text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
              tab === 'mfa'
                ? 'bg-[#1E3A8A] text-[#F5F5F7] border border-blue-400/30'
                : 'text-[#8E8E93] hover:text-[#F5F5F7]'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>ตั้งค่า / รีเซ็ต MFA</span>
          </button>
        </div>

        {/* Tab 1: Change Password */}
        {tab === 'password' && (
          <form onSubmit={handlePasswordSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                รหัสผ่านเดิม
              </label>
              <div className="relative">
                <input
                  type={showPasswords ? 'text' : 'password'}
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="กรอกรหัสผ่านเดิม"
                  className="w-full h-9 pl-3 pr-9 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
                />
                <button
                  type="button"
                  onClick={() => setShowPasswords((v) => !v)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#F5F5F7] p-1 cursor-pointer"
                  aria-label={showPasswords ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                >
                  {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                รหัสผ่านใหม่ <span className="text-[#8E8E93]">(อย่างน้อย 8 ตัวอักษร)</span>
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="อย่างน้อย 8 ตัวอักษร"
                className="w-full h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                ยืนยันรหัสผ่านใหม่
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="กรอกรหัสผ่านใหม่อีกครั้ง"
                className="w-full h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
              />
            </div>

            {error && (
              <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                {error}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2C2C2E]">
              <button
                type="button"
                onClick={resetAndClose}
                className="h-9 px-3.5 rounded-md bg-[#121212] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#A1A1A6] hover:text-[#F5F5F7] cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 px-4 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>{submitting ? 'กำลังบันทึก...' : 'อัปเดตรหัสผ่าน'}</span>
              </button>
            </div>
          </form>
        )}

        {/* Tab 2: Reset MFA TOTP */}
        {tab === 'mfa' && (
          <div className="space-y-4">
            {newBackupCodes.length > 0 ? (
              <div className="space-y-3.5">
                <p className="text-xs text-emerald-400 font-medium">
                  รีเซ็ต MFA TOTP เรียบร้อยแล้ว กรุณาเก็บรหัสกู้คืนชุดใหม่นี้ไว้ในที่ปลอดภัย:
                </p>
                <div className="grid grid-cols-2 gap-2 p-3 rounded-md bg-[#121212] border border-[#2C2C2E] font-mono text-xs text-[#F5F5F7]">
                  {newBackupCodes.map((c) => (
                    <div
                      key={c}
                      className="px-2 py-1.5 rounded-sm bg-[#1C1C1E] border border-[#2C2C2E] text-center"
                    >
                      {c}
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => copyText(newBackupCodes.join('\n'), 'backup')}
                    className="flex-1 h-9 rounded-md bg-[#121212] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#F5F5F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedBackup ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                        <span className="text-emerald-400">คัดลอกแล้ว</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>คัดลอกรหัสกู้คืน</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="flex-1 h-9 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 text-xs font-medium cursor-pointer"
                  >
                    เสร็จสิ้น
                  </button>
                </div>
              </div>
            ) : mfaSetup ? (
              <form onSubmit={handleVerifyMfa} className="space-y-3.5">
                <p className="text-xs text-[#8E8E93]">
                  สแกน QR Code ใหม่ด้วยแอป Authenticator แล้วกรอกรหัส 6 หลักเพื่อยืนยันการเปลี่ยน MFA
                </p>
                <div className="flex justify-center p-3 rounded-md bg-[#121212] border border-[#2C2C2E]">
                  <img src={mfaSetup.qrDataUrl} alt="New MFA QR" className="w-40 h-40 rounded-sm" />
                </div>
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#121212] border border-[#2C2C2E]">
                  <span className="text-xs font-mono text-[#F5F5F7] truncate">{mfaSetup.secret}</span>
                  <button
                    type="button"
                    onClick={() => copyText(mfaSetup.secret, 'secret')}
                    className="text-xs text-[#A1A1A6] hover:text-[#F5F5F7] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    {copiedSecret ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedSecret ? 'คัดลอกแล้ว' : 'คัดลอก'}</span>
                  </button>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                    รหัส OTP 6 หลักเพื่อยืนยัน
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={7}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="000000"
                    className="w-full h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-center font-mono tracking-[0.25em] text-sm text-[#F5F5F7]"
                  />
                </div>

                {error && (
                  <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2C2C2E]">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaSetup(null);
                      setOtpCode('');
                      setError('');
                    }}
                    className="h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] text-xs text-[#A1A1A6] cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-9 px-4 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 text-xs font-medium cursor-pointer"
                  >
                    {submitting ? 'กำลังยืนยัน...' : 'ยืนยัน MFA ใหม่'}
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRequestMfa} className="space-y-4">
                <p className="text-xs text-[#8E8E93] leading-relaxed">
                  การรีเซ็ต MFA จะสร้าง Secret Key และรหัสกู้คืนฉุกเฉินชุดใหม่ (รหัสเก่าจะถูกยกเลิกเมื่อยืนยันสำเร็จ)
                </p>

                <div>
                  <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                    ยืนยันรหัสผ่านปัจจุบัน
                  </label>
                  <input
                    type="password"
                    value={mfaCurrentPassword}
                    onChange={(e) => setMfaCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    placeholder="กรอกรหัสผ่านปัจจุบัน"
                    className="w-full h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
                  />
                </div>

                {error && (
                  <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                    {error}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2C2C2E]">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="h-9 px-3.5 rounded-md bg-[#121212] border border-[#2C2C2E] text-xs text-[#A1A1A6] cursor-pointer"
                  >
                    ปิด
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="h-9 px-4 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{submitting ? 'กำลังสร้าง...' : 'สร้าง QR Code ใหม่'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
