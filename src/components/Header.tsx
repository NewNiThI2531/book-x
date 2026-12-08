import {
  CreditCard,
  Database,
  HardDrive,
  KeyRound,
  Laptop,
  LogOut,
  Receipt,
} from 'lucide-react';
import type { AppMode, AppSection } from '../types';

interface HeaderProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  mode: AppMode;
  equipmentCount: number;
  subscriptionCount: number;
  billCount: number;
  onOpenSecurity: () => void;
  onSignOut: () => void;
}

export function Header({
  activeSection,
  onSelectSection,
  mode,
  equipmentCount,
  subscriptionCount,
  billCount,
  onOpenSecurity,
  onSignOut,
}: HeaderProps) {
  return (
    <header className="sticky top-0 z-30 bg-[#121212]/90 backdrop-blur-md border-b border-[#2C2C2E]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Brand + 3-Section Switcher */}
        <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
          <div className="flex items-center gap-2.5 shrink-0 select-none">
            <img src="/icon.svg" alt="BookX" className="w-8 h-8 rounded-lg shadow-sm shrink-0" />
            <span className="font-brand font-bold text-lg tracking-[-0.03em] text-[#F5F5F7] hidden sm:inline leading-none">
              Book
              <span className="bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
                X
              </span>
            </span>
          </div>

          <nav
            className="flex items-center gap-0.5 p-0.5 rounded-md bg-[#1A1A1C] border border-[#2C2C2E] overflow-x-auto"
            aria-label="หมวดหลัก"
          >
            <button
              type="button"
              onClick={() => onSelectSection('equipment')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                activeSection === 'equipment'
                  ? 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7] hover:bg-[#222225]/60'
              }`}
            >
              <Laptop
                className={`w-3.5 h-3.5 ${
                  activeSection === 'equipment' ? 'text-sky-400' : 'text-[#98989D]'
                }`}
              />
              <span>อุปกรณ์</span>
              <span
                className={`text-[11px] px-1.5 rounded hidden sm:inline ${
                  activeSection === 'equipment'
                    ? 'bg-sky-500/20 text-sky-200'
                    : 'text-[#6E6E73]'
                }`}
              >
                {equipmentCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectSection('subscriptions')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                activeSection === 'subscriptions'
                  ? 'bg-violet-500/15 text-violet-300 border-violet-400/30'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7] hover:bg-[#222225]/60'
              }`}
            >
              <CreditCard
                className={`w-3.5 h-3.5 ${
                  activeSection === 'subscriptions' ? 'text-violet-400' : 'text-[#98989D]'
                }`}
              />
              <span>Subscription</span>
              <span
                className={`text-[11px] px-1.5 rounded hidden sm:inline ${
                  activeSection === 'subscriptions'
                    ? 'bg-violet-500/20 text-violet-200'
                    : 'text-[#6E6E73]'
                }`}
              >
                {subscriptionCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onSelectSection('bills')}
              className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                activeSection === 'bills'
                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                  : 'border-transparent text-[#98989D] hover:text-[#F5F5F7] hover:bg-[#222225]/60'
              }`}
            >
              <Receipt
                className={`w-3.5 h-3.5 ${
                  activeSection === 'bills' ? 'text-emerald-400' : 'text-[#98989D]'
                }`}
              />
              <span>บิล / รายจ่าย</span>
              <span
                className={`text-[11px] px-1.5 rounded hidden sm:inline ${
                  activeSection === 'bills'
                    ? 'bg-emerald-500/20 text-emerald-200'
                    : 'text-[#6E6E73]'
                }`}
              >
                {billCount}
              </span>
            </button>
          </nav>
        </div>

        {/* Right: Mode Pill + Security + Sign Out */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <span
            className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-[11px] font-medium border ${
              mode === 'postgres'
                ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                : 'bg-[#1C1C1E] border-[#2C2C2E] text-[#98989D]'
            }`}
            title={mode === 'postgres' ? 'เชื่อมต่อกับ Neon Postgres' : 'โหมดสาธิต (LocalStorage)'}
          >
            {mode === 'postgres' ? (
              <>
                <Database className="w-3 h-3 text-emerald-400" />
                <span>Neon DB</span>
              </>
            ) : (
              <>
                <HardDrive className="w-3 h-3 text-indigo-400" />
                <span>Demo Mode</span>
              </>
            )}
          </span>

          <button
            type="button"
            onClick={onOpenSecurity}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:bg-[#222225] hover:border-[#48484A] text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] transition-colors cursor-pointer"
            title="เปลี่ยนรหัสผ่าน / ตั้งค่า MFA"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">เปลี่ยนรหัสผ่าน</span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:bg-[#222225] hover:border-rose-400/40 text-xs font-medium text-[#D1D1D6] hover:text-rose-300 transition-colors cursor-pointer"
            title="ออกจากระบบ (Sign Out)"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
