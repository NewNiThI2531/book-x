import {
  AlertTriangle,
  ArrowLeft,
  FileQuestion,
  Home,
  Lock,
  LogIn,
  RefreshCw,
  ServerCrash,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import type { ComponentType } from 'react';

export type HttpStatusCode = 400 | 401 | 403 | 404 | 500 | 503;

interface StatusMeta {
  label: string;
  title: string;
  description: string;
  badgeClass: string;
  iconBoxClass: string;
  iconClass: string;
  Icon: ComponentType<{ className?: string }>;
}

const STATUS_META: Record<HttpStatusCode, StatusMeta> = {
  400: {
    label: 'Bad Request',
    title: 'คำขอไม่ถูกต้อง',
    description:
      'รูปแบบข้อมูลหรือลิงก์ที่ส่งเข้ามาไม่ถูกต้อง กรุณาตรวจสอบอีกครั้งแล้วลองใหม่อีกครั้ง',
    badgeClass: 'bg-amber-500/12 text-amber-300 border-amber-400/30',
    iconBoxClass: 'bg-amber-500/12 border-amber-400/25',
    iconClass: 'text-amber-300',
    Icon: AlertTriangle,
  },
  401: {
    label: 'Unauthorized',
    title: 'กรุณาเข้าสู่ระบบก่อนใช้งาน',
    description:
      'เซสชันของคุณหมดอายุหรือยังไม่ได้ยืนยันตัวตน กรุณาเข้าสู่ระบบด้วยรหัสผ่านและ MFA เพื่อดำเนินการต่อ',
    badgeClass: 'bg-sky-500/12 text-sky-300 border-sky-400/30',
    iconBoxClass: 'bg-sky-500/12 border-sky-400/25',
    iconClass: 'text-sky-300',
    Icon: Lock,
  },
  403: {
    label: 'Forbidden',
    title: 'ไม่มีสิทธิ์เข้าถึงหน้านี้',
    description:
      'บัญชีหรือเซสชันปัจจุบันไม่ได้รับอนุญาตให้เข้าถึงข้อมูลส่วนนี้ กรุณาเข้าสู่ระบบใหม่หรือกลับสู่หน้าหลัก',
    badgeClass: 'bg-rose-500/12 text-rose-300 border-rose-400/30',
    iconBoxClass: 'bg-rose-500/12 border-rose-400/25',
    iconClass: 'text-rose-300',
    Icon: ShieldAlert,
  },
  404: {
    label: 'Not Found',
    title: 'ไม่พบหน้าที่คุณต้องการ',
    description:
      'เส้นทางหรือรายการนี้อาจถูกย้าย ลบออก หรือพิมพ์ URL ไม่ถูกต้อง กรุณากลับไปยังหน้าหลักของ BookX',
    badgeClass: 'bg-indigo-500/12 text-indigo-300 border-indigo-400/30',
    iconBoxClass: 'bg-indigo-500/12 border-indigo-400/25',
    iconClass: 'text-indigo-300',
    Icon: FileQuestion,
  },
  500: {
    label: 'Internal Server Error',
    title: 'เกิดข้อผิดพลาดภายในระบบ',
    description:
      'ระบบพบข้อผิดพลาดที่ไม่คาดคิดระหว่างประมวลผล กรุณาลองโหลดใหม่อีกครั้ง หรือกลับไปยังหน้าหลัก',
    badgeClass: 'bg-rose-500/12 text-rose-300 border-rose-400/30',
    iconBoxClass: 'bg-rose-500/12 border-rose-400/25',
    iconClass: 'text-rose-300',
    Icon: ServerCrash,
  },
  503: {
    label: 'Maintenance Mode',
    title: 'ระบบกำลังปิดปรับปรุงชั่วคราว',
    description:
      'BookX กำลังอยู่ระหว่างการบำรุงรักษาและอัปเดตระบบชั่วคราว ข้อมูลของคุณยังคงปลอดภัย กรุณากลับมาลองใหม่อีกครั้งในภายหลัง',
    badgeClass: 'bg-amber-500/12 text-amber-300 border-amber-400/30',
    iconBoxClass: 'bg-amber-500/12 border-amber-400/25',
    iconClass: 'text-amber-300',
    Icon: Wrench,
  },
};

export interface StatusPageProps {
  code: HttpStatusCode;
  title?: string;
  description?: string;
  detail?: string;
  siteName?: string;
  updatedAt?: string;
  checking?: boolean;
  onRetry?: () => void;
  onGoHome?: () => void;
  onSignIn?: () => void;
}

function formatUpdatedAt(iso?: string): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('th-TH', {
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function StatusPage({
  code,
  title,
  description,
  detail,
  siteName,
  updatedAt,
  checking = false,
  onRetry,
  onGoHome,
  onSignIn,
}: StatusPageProps) {
  const meta = STATUS_META[code];
  const Icon = meta.Icon;
  const formattedUpdated = formatUpdatedAt(updatedAt);
  const displayBrand = siteName?.trim() || 'BookX';

  const handleDefaultHome = () => {
    if (onGoHome) {
      onGoHome();
      return;
    }
    window.location.href = '/';
  };

  const handleDefaultRetry = () => {
    if (onRetry) {
      onRetry();
      return;
    }
    window.location.reload();
  };

  const handleDefaultSignIn = () => {
    if (onSignIn) {
      onSignIn();
      return;
    }
    window.location.href = '/';
  };

  const isAuthError = code === 401 || code === 403;
  const isMaintenance = code === 503;

  return (
    <div className="min-h-dvh bg-[#121212] text-[#F5F5F7] flex flex-col">
      {/* Minimal Cohesive Brand Header */}
      <header className="border-b border-[#2C2C2E] bg-[#121212]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <button
            type="button"
            onClick={isMaintenance ? handleDefaultRetry : handleDefaultHome}
            className="inline-flex items-center gap-2.5 text-left cursor-pointer group"
          >
            <img
              src="/icon.svg"
              alt={displayBrand}
              className="w-8 h-8 rounded-lg shrink-0"
            />
            <span className="font-brand text-lg font-bold tracking-tight text-[#F5F5F7] group-hover:text-blue-200 transition-colors">
              {displayBrand}
            </span>
          </button>

          <span
            className={`px-2 py-0.5 rounded-sm text-[11px] font-medium border tabular-nums ${meta.badgeClass}`}
          >
            HTTP {code} · {meta.label}
          </span>
        </div>
      </header>

      {/* Main Centered Status Card */}
      <main className="flex-1 flex items-center justify-center px-4 py-10 sm:py-16">
        <div className="w-full max-w-lg animate-fade-in">
          <div className="rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] shadow-xl shadow-black/40 overflow-hidden">
            {/* Top Accent Header Strip */}
            <div className="px-6 py-5 bg-[#171719] border-b border-[#2C2C2E] flex items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`w-11 h-11 rounded-lg border flex items-center justify-center shrink-0 ${meta.iconBoxClass}`}
                >
                  <Icon className={`w-5 h-5 ${meta.iconClass}`} />
                </div>
                <div className="min-w-0">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-sm text-[10px] font-semibold border uppercase tracking-wider ${meta.badgeClass}`}
                  >
                    {meta.label}
                  </span>
                  <p className="text-xs text-[#98989D] mt-1 truncate">
                    {typeof window !== 'undefined' ? window.location.hostname : 'BookX'}
                  </p>
                </div>
              </div>

              <div className="font-brand text-4xl sm:text-5xl font-bold tracking-tight text-[#F5F5F7] tabular-nums leading-none select-none shrink-0">
                {code}
              </div>
            </div>

            {/* Body */}
            <div className="p-6 space-y-4">
              <div className="space-y-2">
                <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-[#F5F5F7]">
                  {title ?? meta.title}
                </h1>
                <p className="text-xs sm:text-sm text-[#98989D] leading-relaxed">
                  {description ?? meta.description}
                </p>
              </div>

              {detail && (
                <div className="px-3 py-2.5 rounded-md bg-[#121212] border border-[#2C2C2E] font-mono text-[11px] text-[#A1A1A6] break-words">
                  {detail}
                </div>
              )}

              {isMaintenance && (
                <div className="px-3.5 py-2.5 rounded-md bg-[#121212] border border-[#2C2C2E] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="inline-flex items-center gap-1.5 text-amber-300 font-medium">
                    <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                    <span>สถานะ: ปิดปรับปรุงชั่วคราว</span>
                  </span>
                  {formattedUpdated && (
                    <span className="text-[#8E8E93] tabular-nums">
                      อัปเดตล่าสุด {formattedUpdated}
                    </span>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {isMaintenance ? (
                  <button
                    type="button"
                    disabled={checking}
                    onClick={handleDefaultRetry}
                    className="h-11 sm:h-9 px-4 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] disabled:opacity-60 text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
                    <span>{checking ? 'กำลังตรวจสอบสถานะ...' : 'ตรวจสอบสถานะอีกครั้ง'}</span>
                  </button>
                ) : isAuthError ? (
                  <>
                    <button
                      type="button"
                      onClick={handleDefaultSignIn}
                      className="h-11 sm:h-9 px-4 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <LogIn className="w-3.5 h-3.5" />
                      <span>เข้าสู่ระบบ</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDefaultHome}
                      className="h-11 sm:h-9 px-4 rounded-md bg-[#171719] hover:bg-[#222225] text-[#D1D1D6] hover:text-[#F5F5F7] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>กลับหน้าหลัก</span>
                    </button>
                  </>
                ) : code === 500 || code === 400 ? (
                  <>
                    <button
                      type="button"
                      onClick={handleDefaultRetry}
                      className="h-11 sm:h-9 px-4 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>ลองใหม่อีกครั้ง</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleDefaultHome}
                      className="h-11 sm:h-9 px-4 rounded-md bg-[#171719] hover:bg-[#222225] text-[#D1D1D6] hover:text-[#F5F5F7] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>กลับหน้าหลัก</span>
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={handleDefaultHome}
                      className="h-11 sm:h-9 px-4 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <Home className="w-3.5 h-3.5" />
                      <span>กลับหน้าหลัก</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => window.history.back()}
                      className="h-11 sm:h-9 px-4 rounded-md bg-[#171719] hover:bg-[#222225] text-[#D1D1D6] hover:text-[#F5F5F7] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5" />
                      <span>ย้อนกลับ</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          <p className="text-center text-[11px] text-[#6E6E73] mt-4">
            {displayBrand} · บัญชีอุปกรณ์ Subscription และบิลรายจ่าย
          </p>
        </div>
      </main>
    </div>
  );
}
