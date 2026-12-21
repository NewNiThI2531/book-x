import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Database,
  Eye,
  EyeOff,
  HardDrive,
  KeyRound,
  Lock,
  Loader2,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import type { AppMode, MfaSetupPayload } from '../types';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

interface LockScreenProps {
  mode: AppMode;
  needsPasswordSetup: boolean;
  needsMfaSetup: boolean;
  initialMfaPending: boolean;
  notice?: string | null;
  onLogin: (username: string, password: string) => Promise<{ needsMfaSetup: boolean; mfaRequired: boolean }>;
  onSetupPassword: (password: string, username?: string) => Promise<{ needsMfaSetup: boolean }>;
  onSkipMfa: () => Promise<void>;
  onRequestMfaSetup: () => Promise<MfaSetupPayload>;
  onVerifyMfaSetup: (code: string) => Promise<{ backupCodes: string[] }>;
  onVerifyMfaChallenge: (code: string, useBackupCode: boolean) => Promise<void>;
  onCompleteAuth: () => Promise<void>;
}

type GateStage =
  | 'password'
  | 'mfa_optional_prompt'
  | 'mfa_setup'
  | 'mfa_backup_codes'
  | 'mfa_challenge';

export function LockScreen({
  mode,
  needsPasswordSetup,
  needsMfaSetup,
  initialMfaPending,
  notice,
  onLogin,
  onSetupPassword,
  onSkipMfa,
  onRequestMfaSetup,
  onVerifyMfaSetup,
  onVerifyMfaChallenge,
  onCompleteAuth,
}: LockScreenProps) {
  const [stage, setStage] = useState<GateStage>(() => {
    if (initialMfaPending) {
      return needsMfaSetup ? 'mfa_optional_prompt' : 'mfa_challenge';
    }
    return 'password';
  });

  const [username, setUsername] = useState(needsPasswordSetup ? 'Administrator' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [mfaSetup, setMfaSetup] = useState<MfaSetupPayload | null>(null);
  const [loadingMfaSetup, setLoadingMfaSetup] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedBackup, setCopiedBackup] = useState(false);

  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (stage !== 'mfa_setup' || mfaSetup) return;
    let active = true;
    setLoadingMfaSetup(true);
    setError('');
    onRequestMfaSetup()
      .then((payload) => {
        if (active) setMfaSetup(payload);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'ไม่สามารถสร้าง QR Code ได้');
      })
      .finally(() => {
        if (active) setLoadingMfaSetup(false);
      });
    return () => {
      active = false;
    };
  }, [stage, mfaSetup, onRequestMfaSetup]);

  const handlePasswordSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (needsPasswordSetup) {
      if (password.length < 8) {
        setError('รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร');
        return;
      }
      if (password !== confirmPassword) {
        setError('ยืนยันรหัสผ่านไม่ตรงกัน');
        return;
      }
      setSubmitting(true);
      try {
        const res = await onSetupPassword(password, username.trim() || 'Administrator');
        setPassword('');
        setConfirmPassword('');
        setStage(res.needsMfaSetup ? 'mfa_optional_prompt' : 'mfa_challenge');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'ไม่สามารถตั้งรหัสผ่านได้');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (mode === 'postgres' && !username.trim()) {
      setError('กรุณากรอกชื่อผู้ใช้ (Username)');
      return;
    }
    if (!password) {
      setError('กรุณากรอกรหัสผ่าน');
      return;
    }

    setSubmitting(true);
    try {
      const res = await onLogin(username.trim() || 'Administrator', password);
      setPassword('');
      setStage(res.needsMfaSetup ? 'mfa_optional_prompt' : 'mfa_challenge');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkipMfaNow = async () => {
    setError('');
    setSubmitting(true);
    try {
      await onSkipMfa();
      await onCompleteAuth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถข้ามขั้นตอน MFA ได้');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaSetupVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    const cleaned = otpCode.replace(/\s|-/g, '');
    if (!/^\d{6}$/.test(cleaned)) {
      setError('กรุณากรอกรหัส OTP 6 หลักจากแอป Authenticator');
      return;
    }
    setSubmitting(true);
    try {
      const res = await onVerifyMfaSetup(cleaned);
      setBackupCodes(res.backupCodes);
      setOtpCode('');
      setStage('mfa_backup_codes');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'รหัส OTP 6 หลักไม่ถูกต้อง');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMfaChallengeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    if (!otpCode.trim()) {
      setError(useBackupCode ? 'กรุณากรอกรหัสกู้คืน (Backup Code)' : 'กรุณากรอกรหัส OTP 6 หลัก');
      return;
    }
    setSubmitting(true);
    try {
      await onVerifyMfaChallenge(otpCode.trim(), useBackupCode);
      setOtpCode('');
      await onCompleteAuth();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'รหัสยืนยันไม่ถูกต้อง');
    } finally {
      setSubmitting(false);
    }
  };

  const copyText = async (text: string, type: 'key' | 'backup') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'key') {
        setCopiedKey(true);
        setTimeout(() => setCopiedKey(false), 1800);
      } else {
        setCopiedBackup(true);
        setTimeout(() => setCopiedBackup(false), 1800);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-[#121212] text-[#F5F5F7] flex flex-col items-center justify-center px-4 py-10">
      <div className={`w-full ${stage === 'mfa_setup' || stage === 'mfa_backup_codes' ? 'max-w-md' : 'max-w-sm'}`}>
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <img
            src="/icon.svg"
            alt="BookX"
            className="w-12 h-12 rounded-xl shadow-lg mb-3"
          />
          <h1 className="font-brand text-2xl font-bold tracking-[-0.03em] text-[#F5F5F7]">
            Book
            <span className="bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
              X
            </span>
          </h1>
          <p className="text-xs text-[#8E8E93] mt-1">
            บัญชีอุปกรณ์ Subscription และบิลรายเดือนส่วนตัว
          </p>
        </div>

        {notice && (
          <div className="mb-4 px-3.5 py-2.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-xs text-amber-300 text-center">
            {notice}
          </div>
        )}

        {/* Auth Card */}
        <div className="bg-[#1C1C1E] border border-[#2C2C2E] rounded-lg p-6">
          <div className="flex items-center justify-between gap-2 mb-5">
            <div className="flex items-center gap-2">
              {stage === 'password' ? (
                needsPasswordSetup ? (
                  <ShieldCheck className="w-4 h-4 text-[#F5F5F7]" />
                ) : (
                  <Lock className="w-4 h-4 text-[#F5F5F7]" />
                )
              ) : stage === 'mfa_backup_codes' ? (
                <KeyRound className="w-4 h-4 text-emerald-400" />
              ) : (
                <Smartphone className="w-4 h-4 text-[#F5F5F7]" />
              )}
              <h2 className="text-sm font-medium text-[#F5F5F7]">
                {stage === 'password'
                  ? needsPasswordSetup
                    ? 'ตั้งค่าบัญชีผู้ดูแลระบบเริ่มต้น'
                    : 'เข้าสู่ระบบ BookX'
                  : stage === 'mfa_optional_prompt'
                    ? 'ตั้งค่าความปลอดภัย MFA (เลือกได้)'
                    : stage === 'mfa_setup'
                      ? 'ตั้งค่า MFA (TOTP)'
                      : stage === 'mfa_backup_codes'
                        ? 'บันทึกรหัสกู้คืนฉุกเฉิน'
                        : 'ยืนยันรหัส MFA 6 หลัก'}
              </h2>
            </div>

            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[11px] font-medium border border-[#2C2C2E] bg-[#121212] text-[#A1A1A6]">
              {mode === 'postgres' ? (
                <>
                  <Database className="w-3 h-3 text-emerald-400" />
                  Neon DB
                </>
              ) : (
                <>
                  <HardDrive className="w-3 h-3 text-[#A1A1A6]" />
                  Demo Mode
                </>
              )}
            </span>
          </div>

          {/* Stage 1: Password */}
          {stage === 'password' && (
            <form onSubmit={handlePasswordSubmit} className="space-y-4">
              {needsPasswordSetup && (
                <p className="text-xs text-[#8E8E93] leading-relaxed">
                  {mode === 'demo'
                    ? 'ตั้งรหัสผ่านสำหรับใช้งานในเบราว์เซอร์นี้ (PBKDF2-SHA256) จากนั้นจะเข้าสู่ขั้นตอนตั้งค่า MFA TOTP'
                    : 'สร้างรหัสผ่านหลัก (เข้ารหัสด้วย scrypt พร้อม Salt) จากนั้นตั้งค่า MFA TOTP เพื่อปกป้องข้อมูล'}
                </p>
              )}

              <div>
                <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                  ชื่อผู้ใช้ (Username)
                </label>
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoFocus
                  autoComplete="username"
                  placeholder="Administrator"
                  className="w-full h-10 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                  {needsPasswordSetup ? 'รหัสผ่านใหม่ (อย่างน้อย 8 ตัวอักษร)' : 'รหัสผ่าน'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={needsPasswordSetup ? 'new-password' : 'current-password'}
                    placeholder={needsPasswordSetup ? 'อย่างน้อย 8 ตัวอักษร' : 'กรอกรหัสผ่าน'}
                    className="w-full h-10 pl-3 pr-10 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8E8E93] hover:text-[#F5F5F7] p-1 cursor-pointer"
                    aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                {needsPasswordSetup && <PasswordStrengthMeter password={password} />}
              </div>

              {needsPasswordSetup && (
                <div>
                  <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                    ยืนยันรหัสผ่าน
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    placeholder="กรอกรหัสผ่านอีกครั้ง"
                    className="w-full h-10 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-sm text-[#F5F5F7] placeholder:text-[#636366]"
                  />
                </div>
              )}

              {error && (
                <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{submitting ? 'กำลังตรวจสอบ...' : 'ดำเนินการต่อ (MFA)'}</span>
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>
            </form>
          )}

          {/* Stage 1.5: Optional MFA Prompt (User can set up MFA now or skip) */}
          {stage === 'mfa_optional_prompt' && (
            <div className="space-y-4">
              <div className="p-3.5 rounded-md bg-[#121212] border border-[#2C2C2E] space-y-1.5">
                <p className="text-xs font-medium text-[#F5F5F7]">
                  บัญชีนี้ยังไม่ได้เปิดใช้งาน MFA (Authenticator)
                </p>
                <p className="text-xs text-[#98989D] leading-relaxed">
                  คุณสามารถเปิดใช้งานรหัส OTP 6 หลักเพื่อความปลอดภัยเพิ่มเติมตอนนี้ หรือกดข้ามไปก่อนแล้วค่อยตั้งค่าภายหลังในเมนูตั้งค่าความปลอดภัยได้ครับ
                </p>
              </div>

              {error && (
                <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                  {error}
                </div>
              )}

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setError('');
                    setStage('mfa_setup');
                  }}
                  className="w-full h-10 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>ตั้งค่า MFA ตอนนี้ (แนะนำ)</span>
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleSkipMfaNow()}
                  className="w-full h-10 rounded-md bg-[#121212] hover:bg-[#222225] text-[#D1D1D6] hover:text-[#F5F5F7] border border-[#2C2C2E] hover:border-[#48484A] disabled:opacity-60 font-medium text-xs inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{submitting ? 'กำลังเข้าสู่ระบบ...' : 'ข้ามไปก่อน (เข้าใช้งานเลย)'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Stage 2a: First-time MFA Setup */}
          {stage === 'mfa_setup' && (
            <form onSubmit={handleMfaSetupVerify} className="space-y-4">
              <p className="text-xs text-[#8E8E93] leading-relaxed">
                สแกน QR Code ด้วยแอป Google Authenticator, 1Password หรือ Authy แล้วกรอกรหัส 6 หลักเพื่อเปิดใช้งาน MFA
              </p>

              {loadingMfaSetup ? (
                <div className="h-52 flex items-center justify-center rounded-md bg-[#121212] border border-[#2C2C2E]">
                  <Loader2 className="w-5 h-5 animate-spin text-[#8E8E93]" />
                </div>
              ) : mfaSetup ? (
                <div className="space-y-3">
                  <div className="flex justify-center p-4 rounded-md bg-[#121212] border border-[#2C2C2E]">
                    <img
                      src={mfaSetup.qrDataUrl}
                      alt="BookX MFA QR Code"
                      className="w-44 h-44 rounded-sm"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-md bg-[#121212] border border-[#2C2C2E]">
                    <div className="min-w-0">
                      <p className="text-[11px] text-[#8E8E93]">Secret Key (กรอกเองได้)</p>
                      <p className="text-xs font-mono text-[#F5F5F7] truncate mt-0.5">
                        {mfaSetup.secret}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => copyText(mfaSetup.secret, 'key')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] shrink-0 cursor-pointer"
                    >
                      {copiedKey ? (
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
                </div>
              ) : null}

              <div>
                <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                  รหัส OTP 6 หลักจากแอป Authenticator
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="000000"
                  className="w-full h-10 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-center text-base font-mono tracking-[0.25em] text-[#F5F5F7] placeholder:text-[#636366]"
                />
              </div>

              {error && (
                <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || loadingMfaSetup}
                className="w-full h-10 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{submitting ? 'กำลังยืนยัน...' : 'ยืนยันและเปิดใช้งาน MFA'}</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSkipMfaNow()}
                className="w-full h-9 rounded-md bg-transparent hover:bg-[#222225] text-[#98989D] hover:text-[#F5F5F7] text-xs font-medium transition-colors cursor-pointer"
              >
                ข้ามไปก่อน (ตั้งค่าทีหลังได้)
              </button>
            </form>
          )}

          {/* Stage 2a-done: One-time Backup Codes */}
          {stage === 'mfa_backup_codes' && (
            <div className="space-y-4">
              <p className="text-xs text-[#A1A1A6] leading-relaxed">
                เก็บรหัสกู้คืนทั้ง 8 ชุดนี้ไว้ในที่ปลอดภัย รหัสแต่ละชุดใช้ได้ครั้งเดียวและจะแสดงเพียงครั้งนี้ครั้งเดียวเท่านั้น
              </p>

              <div className="grid grid-cols-2 gap-2 p-3 rounded-md bg-[#121212] border border-[#2C2C2E] font-mono text-xs text-[#F5F5F7]">
                {backupCodes.map((code) => (
                  <div
                    key={code}
                    className="px-2.5 py-1.5 rounded-sm bg-[#1C1C1E] border border-[#2C2C2E] text-center"
                  >
                    {code}
                  </div>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyText(backupCodes.join('\n'), 'backup')}
                  className="flex-1 h-9 rounded-md bg-[#121212] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#F5F5F7] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {copiedBackup ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-400">คัดลอกทั้งหมดแล้ว</span>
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
                  onClick={onCompleteAuth}
                  className="flex-1 h-9 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>เข้าสู่ BookX</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Stage 2b: MFA TOTP Challenge */}
          {stage === 'mfa_challenge' && (
            <form onSubmit={handleMfaChallengeSubmit} className="space-y-4">
              <p className="text-xs text-[#8E8E93] leading-relaxed">
                {useBackupCode
                  ? 'กรอกรหัสกู้คืนฉุกเฉิน 8 หลัก (รูปแบบ XXXX-XXXX) ที่บันทึกไว้ตอนตั้งค่า MFA'
                  : 'กรอกรหัส OTP 6 หลักจากแอป Authenticator ของคุณ (รองรับช่วงเวลา 30 วินาที ±1 ขั้น)'}
              </p>

              <div>
                <label className="block text-xs font-medium text-[#A1A1A6] mb-1.5">
                  {useBackupCode ? 'รหัสกู้คืน (Backup Code)' : 'รหัส OTP 6 หลัก'}
                </label>
                <input
                  type="text"
                  inputMode={useBackupCode ? 'text' : 'numeric'}
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder={useBackupCode ? 'XXXX-XXXX' : '000000'}
                  className="w-full h-10 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-[#48484A] focus:outline-none text-center text-base font-mono tracking-[0.2em] text-[#F5F5F7] placeholder:text-[#636366]"
                />
              </div>

              {error && (
                <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-10 rounded-md bg-[#1E3A8A] text-[#F5F5F7] hover:bg-[#2547A8] border border-blue-400/30 disabled:opacity-60 font-medium text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <span>{submitting ? 'กำลังยืนยัน...' : 'ปลดล็อกเข้าสู่ระบบ'}</span>
                {!submitting && <ArrowRight className="w-4 h-4" />}
              </button>

              <div className="flex items-center justify-between pt-2 border-t border-[#2C2C2E] text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setStage('password');
                    setOtpCode('');
                    setError('');
                  }}
                  className="inline-flex items-center gap-1 text-[#8E8E93] hover:text-[#F5F5F7] cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>กลับ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUseBackupCode((v) => !v);
                    setOtpCode('');
                    setError('');
                  }}
                  className="text-[#A1A1A6] hover:text-[#F5F5F7] cursor-pointer"
                >
                  {useBackupCode ? 'ใช้รหัส OTP 6 หลัก' : 'ใช้รหัสกู้คืน (Backup Code)'}
                </button>
              </div>
            </form>
          )}
        </div>

        <p className="text-[11px] text-[#636366] text-center mt-5">
          {mode === 'demo'
            ? 'โหมดสาธิต: ข้อมูลเก็บใน LocalStorage พร้อมระบบยืนยันตัวตน Password + TOTP จริง'
            : 'ปกป้องด้วย Password (scrypt) + TOTP (AES-256-GCM) + HttpOnly Session Cookie'}
        </p>
      </div>
    </div>
  );
}
