import { useState } from 'react';
import {
  ChevronDown,
  CreditCard,
  Database,
  HardDrive,
  KeyRound,
  Laptop,
  LogOut,
  Receipt,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import type { AppMode, AppSection, UserProfile } from '../types';

interface HeaderProps {
  activeSection: AppSection;
  onSelectSection: (section: AppSection) => void;
  mode: AppMode;
  user: UserProfile | null;
  equipmentCount: number;
  subscriptionCount: number;
  billCount: number;
  onOpenSecurity: () => void;
  onOpenUsers: () => void;
  onSignOut: () => void;
}

function formatBadgeCount(n: number): string {
  return n > 99 ? '99+' : String(n);
}

export function Header({
  activeSection,
  onSelectSection,
  mode,
  user,
  equipmentCount,
  subscriptionCount,
  billCount,
  onOpenSecurity,
  onOpenUsers,
  onSignOut,
}: HeaderProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const perms = user?.permissions;
  const canViewEquipment = perms ? perms.viewEquipment : true;
  const canViewSubscriptions = perms ? perms.viewSubscriptions : true;
  const canViewBills = perms ? perms.viewBills : true;
  const canManageUsers = Boolean(perms?.manageUsersView);

  const visibleTabs = [
    canViewEquipment && {
      key: 'equipment' as AppSection,
      label: 'อุปกรณ์',
      mobileLabel: 'อุปกรณ์',
      count: equipmentCount,
      Icon: Laptop,
      activeNav: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
      activeIcon: 'text-sky-400',
      activeBadge: 'bg-sky-500/20 text-sky-200',
      mobileActive: 'text-sky-300 bg-sky-500/12',
    },
    canViewSubscriptions && {
      key: 'subscriptions' as AppSection,
      label: 'Subscription',
      mobileLabel: 'Sub',
      count: subscriptionCount,
      Icon: CreditCard,
      activeNav: 'bg-violet-500/15 text-violet-300 border-violet-400/30',
      activeIcon: 'text-violet-400',
      activeBadge: 'bg-violet-500/20 text-violet-200',
      mobileActive: 'text-violet-300 bg-violet-500/12',
    },
    canViewBills && {
      key: 'bills' as AppSection,
      label: 'บิล / รายจ่าย',
      mobileLabel: 'บิล',
      count: billCount,
      Icon: Receipt,
      activeNav: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30',
      activeIcon: 'text-emerald-400',
      activeBadge: 'bg-emerald-500/20 text-emerald-200',
      mobileActive: 'text-emerald-300 bg-emerald-500/12',
    },
  ].filter(Boolean) as Array<{
    key: AppSection;
    label: string;
    mobileLabel: string;
    count: number;
    Icon: typeof Laptop;
    activeNav: string;
    activeIcon: string;
    activeBadge: string;
    mobileActive: string;
  }>;

  const initials = (user?.displayName || user?.username || 'BX').slice(0, 2).toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-[#121212]/95 border-b border-[#2C2C2E]">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Brand + iPad/Desktop Section Switcher */}
          <div className="flex items-center gap-3 lg:gap-4 min-w-0">
            <div className="flex items-center gap-2 shrink-0 select-none">
              <img
                src="/icon.svg"
                alt="BookX"
                className="w-8 h-8 rounded-lg shadow-sm shrink-0"
              />
              <span className="font-brand font-bold text-lg tracking-[-0.03em] text-[#F5F5F7] leading-none">
                Book
                <span className="bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400 bg-clip-text text-transparent">
                  X
                </span>
              </span>
            </div>

            {visibleTabs.length > 0 && (
              <nav
                className="hidden md:flex items-center gap-1 p-0.5 rounded-md bg-[#1A1A1C] border border-[#2C2C2E]"
                aria-label="หมวดหลัก"
              >
                {visibleTabs.map((t) => {
                  const active = activeSection === t.key;
                  const Icon = t.Icon;
                  return (
                    <button
                      key={t.key}
                      type="button"
                      onClick={() => onSelectSection(t.key)}
                      className={`flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-sm text-xs font-medium whitespace-nowrap transition-colors cursor-pointer border ${
                        active
                          ? t.activeNav
                          : 'border-transparent text-[#98989D] hover:text-[#F5F5F7] hover:bg-[#222225]/60'
                      }`}
                    >
                      <Icon className={`w-3.5 h-3.5 ${active ? t.activeIcon : 'text-[#98989D]'}`} />
                      <span>{t.label}</span>
                      <span
                        className={`text-[11px] px-1.5 rounded tabular-nums ${
                          active ? t.activeBadge : 'text-[#6E6E73]'
                        }`}
                      >
                        {formatBadgeCount(t.count)}
                      </span>
                    </button>
                  );
                })}
              </nav>
            )}
          </div>

          {/* Right: Desktop Actions */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <span
              className="hidden xl:inline-flex items-center gap-1.5 px-2 py-1 rounded-sm text-[11px] font-medium border border-[#2C2C2E] bg-[#1C1C1E] text-[#98989D]"
              title={
                mode === 'postgres'
                  ? 'เชื่อมต่อฐานข้อมูล Neon Postgres'
                  : 'โหมดสาธิต (LocalStorage)'
              }
            >
              {mode === 'postgres' ? (
                <>
                  <Database className="w-3 h-3 text-emerald-400" />
                  <span>Neon</span>
                </>
              ) : (
                <>
                  <HardDrive className="w-3 h-3 text-[#98989D]" />
                  <span>Demo</span>
                </>
              )}
            </span>

            {canManageUsers && (
              <button
                type="button"
                onClick={onOpenUsers}
                className="h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-blue-400/45 text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-blue-300" />
                <span>จัดการผู้ใช้</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSecurity}
              className="h-9 px-3 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="เปลี่ยนรหัสผ่าน / MFA / ตั้งค่าบัญชี"
            >
              <KeyRound className="w-3.5 h-3.5 text-[#98989D]" />
              <span className="max-w-[110px] truncate">{user?.displayName || 'บัญชี / MFA'}</span>
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="h-9 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-rose-500/45 text-xs font-medium text-[#98989D] hover:text-rose-300 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              title="ล็อก / ออกจากระบบ"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden lg:inline">ออก</span>
            </button>
          </div>

          {/* Right: Clean Mobile Account Pill (< md) */}
          <div className="flex md:hidden items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="h-9 pl-1.5 pr-2.5 rounded-full bg-[#1C1C1E] border border-[#2C2C2E] active:scale-95 text-xs font-medium text-[#F5F5F7] inline-flex items-center gap-1.5 transition-transform cursor-pointer"
              aria-label="เปิดเมนูบัญชีและการตั้งค่า"
            >
              <span className="w-6 h-6 rounded-full bg-[#1E3A8A] text-[10px] font-bold text-[#F5F5F7] flex items-center justify-center">
                {initials}
              </span>
              <span className="max-w-[96px] truncate">{user?.displayName || 'บัญชี'}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#8E8E93]" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Account & Admin Action Sheet (< md) */}
      {mobileMenuOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 bg-black/70 flex items-end animate-modal-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="w-full rounded-t-2xl bg-[#1C1C1E] border-t border-[#2C2C2E] p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-3 animate-modal-panel"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-[#2C2C2E]">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[#1E3A8A] border border-blue-400/35 flex items-center justify-center text-sm font-bold text-[#F5F5F7] shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F5F5F7] truncate">
                    {user?.displayName || 'BookX User'}
                  </p>
                  <div className="flex items-center gap-1.5 text-[11px] text-[#8E8E93]">
                    <span>@{user?.username || 'user'}</span>
                    <span>·</span>
                    <span className={user?.totpEnabled ? 'text-emerald-400' : 'text-amber-300'}>
                      {user?.totpEnabled ? 'MFA เปิดอยู่' : 'ยังไม่มี MFA'}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="w-9 h-9 rounded-full bg-[#121212] border border-[#2C2C2E] text-[#98989D] flex items-center justify-center"
                aria-label="ปิดเมนู"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              {canManageUsers && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenUsers();
                  }}
                  className="w-full min-h-[48px] px-3.5 rounded-lg bg-[#121212] border border-[#2C2C2E] active:bg-[#222225] flex items-center justify-between text-sm font-medium text-[#F5F5F7]"
                >
                  <span className="inline-flex items-center gap-2.5">
                    <Users className="w-4 h-4 text-blue-300" />
                    <span>จัดการผู้ใช้และสิทธิ์ (Admin)</span>
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenSecurity();
                }}
                className="w-full min-h-[48px] px-3.5 rounded-lg bg-[#121212] border border-[#2C2C2E] active:bg-[#222225] flex items-center justify-between text-sm font-medium text-[#F5F5F7]"
              >
                <span className="inline-flex items-center gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <span>เปลี่ยนรหัสผ่าน &amp; ตั้งค่า MFA</span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full min-h-[48px] px-3.5 rounded-lg bg-rose-500/10 border border-rose-500/25 active:bg-rose-500/20 flex items-center justify-between text-sm font-medium text-rose-300"
              >
                <span className="inline-flex items-center gap-2.5">
                  <LogOut className="w-4 h-4" />
                  <span>ล็อก / ออกจากระบบ</span>
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* iPhone / Mobile Bottom Tab Bar (< md) */}
      {visibleTabs.length > 0 && (
        <nav
          className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-[#121212]/96 border-t border-[#2C2C2E] px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
          aria-label="แถบนำทางด้านล่าง"
        >
          <div
            className="grid gap-1 max-w-md mx-auto"
            style={{ gridTemplateColumns: `repeat(${visibleTabs.length}, minmax(0, 1fr))` }}
          >
            {visibleTabs.map((t) => {
              const active = activeSection === t.key;
              const Icon = t.Icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => onSelectSection(t.key)}
                  className={`min-h-[48px] rounded-lg flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                    active ? t.mobileActive : 'text-[#8E8E93]'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-4 h-4" />
                    {t.count > 0 && (
                      <span className="absolute -top-1.5 -right-3 text-[9px] font-semibold px-1 rounded-full bg-[#222225] border border-[#2C2C2E] text-[#D1D1D6] tabular-nums">
                        {formatBadgeCount(t.count)}
                      </span>
                    )}
                  </div>
                  <span>{t.mobileLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </>
  );
}
