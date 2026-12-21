import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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

  // Refs for Desktop/iPad Sliding Pill indicator
  const navTrackRef = useRef<HTMLDivElement | null>(null);
  const tabBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [pillStyle, setPillStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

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
      pillBg: 'bg-sky-500/18 border-sky-400/40 shadow-[0_2px_10px_-2px_rgba(56,189,248,0.35)]',
      activeText: 'text-sky-200',
      activeIcon: 'text-sky-300',
      activeBadge: 'bg-sky-500/25 text-sky-100',
      dockActiveBg: 'bg-sky-500/20 border-sky-400/45 text-sky-200',
    },
    canViewSubscriptions && {
      key: 'subscriptions' as AppSection,
      label: 'Subscription',
      mobileLabel: 'Sub',
      count: subscriptionCount,
      Icon: CreditCard,
      pillBg: 'bg-violet-500/18 border-violet-400/40 shadow-[0_2px_10px_-2px_rgba(167,139,250,0.35)]',
      activeText: 'text-violet-200',
      activeIcon: 'text-violet-300',
      activeBadge: 'bg-violet-500/25 text-violet-100',
      dockActiveBg: 'bg-violet-500/20 border-violet-400/45 text-violet-200',
    },
    canViewBills && {
      key: 'bills' as AppSection,
      label: 'บิล / รายจ่าย',
      mobileLabel: 'บิล',
      count: billCount,
      Icon: Receipt,
      pillBg: 'bg-emerald-500/18 border-emerald-400/40 shadow-[0_2px_10px_-2px_rgba(52,211,153,0.35)]',
      activeText: 'text-emerald-200',
      activeIcon: 'text-emerald-300',
      activeBadge: 'bg-emerald-500/25 text-emerald-100',
      dockActiveBg: 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200',
    },
  ].filter(Boolean) as Array<{
    key: AppSection;
    label: string;
    mobileLabel: string;
    count: number;
    Icon: typeof Laptop;
    pillBg: string;
    activeText: string;
    activeIcon: string;
    activeBadge: string;
    dockActiveBg: string;
  }>;

  const activeTabMeta = visibleTabs.find((t) => t.key === activeSection) ?? visibleTabs[0];

  const updateSlidingPill = () => {
    const activeBtn = tabBtnRefs.current[activeSection];
    if (!activeBtn) return;
    setPillStyle({
      left: activeBtn.offsetLeft,
      width: activeBtn.offsetWidth,
      ready: true,
    });
  };

  useLayoutEffect(() => {
    updateSlidingPill();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, equipmentCount, subscriptionCount, billCount, visibleTabs.length]);

  useEffect(() => {
    window.addEventListener('resize', updateSlidingPill);
    return () => window.removeEventListener('resize', updateSlidingPill);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection]);

  const initials = (user?.displayName || user?.username || 'BX').slice(0, 2).toUpperCase();

  return (
    <>
      <header className="sticky top-0 z-30 pt-[env(safe-area-inset-top)] bg-[#121212]/95 border-b border-[#2C2C2E]">
        <div className="max-w-7xl mx-auto px-3.5 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Brand + iPad/Desktop Sliding-Pill Tab Bar */}
          <div className="flex items-center gap-3 lg:gap-5 min-w-0">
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

            {/* 01 · SLIDING PILL TAB BAR (iPad & Desktop md+) */}
            {visibleTabs.length > 0 && (
              <nav
                ref={navTrackRef}
                className="hidden md:flex relative items-center gap-0.5 p-1 rounded-full bg-[#18181B] border border-[#2C2C2E] shadow-inner shadow-black/40"
                aria-label="หมวดหลัก"
              >
                {/* Animated Sliding Pill */}
                {pillStyle.ready && activeTabMeta && (
                  <span
                    aria-hidden="true"
                    className={`pointer-events-none absolute top-1 bottom-1 rounded-full border transition-spring ${activeTabMeta.pillBg}`}
                    style={{
                      transform: `translateX(${pillStyle.left - 4}px)`,
                      width: `${pillStyle.width}px`,
                    }}
                  />
                )}

                {visibleTabs.map((t) => {
                  const active = activeSection === t.key;
                  const Icon = t.Icon;
                  return (
                    <button
                      key={t.key}
                      ref={(el) => {
                        tabBtnRefs.current[t.key] = el;
                      }}
                      type="button"
                      onClick={() => onSelectSection(t.key)}
                      className={`relative z-10 flex items-center gap-1.5 h-8 px-3.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors duration-200 cursor-pointer ${
                        active ? t.activeText : 'text-[#98989D] hover:text-[#F5F5F7]'
                      }`}
                    >
                      <Icon
                        className={`w-3.5 h-3.5 transition-transform duration-200 ${
                          active ? `${t.activeIcon} scale-105` : 'text-[#8E8E93]'
                        }`}
                      />
                      <span>{t.label}</span>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full tabular-nums transition-colors ${
                          active ? t.activeBadge : 'text-[#6E6E73] bg-[#222225]/70'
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

          {/* Right: Desktop Toolbar Actions */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <span
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium border border-[#2C2C2E] bg-[#18181B] text-[#98989D]"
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
                className="h-9 px-3 rounded-full bg-[#1C1C1E] border border-[#2C2C2E] hover:border-blue-400/45 hover:bg-[#222225] text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-blue-300" />
                <span>จัดการผู้ใช้</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenSecurity}
              className="h-9 pl-1.5 pr-3 rounded-full bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] hover:bg-[#222225] text-xs font-medium text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-2 transition-colors cursor-pointer"
              title="เปลี่ยนรหัสผ่าน / MFA / ตั้งค่าบัญชี"
            >
              <span className="w-6 h-6 rounded-full bg-[#1E3A8A] border border-blue-400/35 text-[10px] font-bold text-[#F5F5F7] flex items-center justify-center">
                {initials}
              </span>
              <span className="max-w-[110px] truncate">{user?.displayName || 'บัญชี / MFA'}</span>
              <KeyRound className="w-3 h-3 text-[#8E8E93]" />
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="h-9 w-9 lg:w-auto lg:px-3 rounded-full bg-[#1C1C1E] border border-[#2C2C2E] hover:border-rose-500/45 hover:bg-rose-500/10 text-xs font-medium text-[#98989D] hover:text-rose-300 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              title="ล็อก / ออกจากระบบ"
              aria-label="ล็อก / ออกจากระบบ"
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
              <span className="w-6 h-6 rounded-full bg-[#1E3A8A] border border-blue-400/35 text-[10px] font-bold text-[#F5F5F7] flex items-center justify-center">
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
                <div className="w-10 h-10 rounded-full bg-[#1E3A8A] border border-blue-400/35 flex items-center justify-center text-sm font-bold text-[#F5F5F7] shrink-0">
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
                className="w-9 h-9 rounded-full bg-[#121212] border border-[#2C2C2E] text-[#98989D] flex items-center justify-center cursor-pointer"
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
                  className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#121212] border border-[#2C2C2E] active:bg-[#222225] flex items-center justify-between text-sm font-medium text-[#F5F5F7] cursor-pointer"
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
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-[#121212] border border-[#2C2C2E] active:bg-[#222225] flex items-center justify-between text-sm font-medium text-[#F5F5F7] cursor-pointer"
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
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-rose-500/10 border border-rose-500/25 active:bg-rose-500/20 flex items-center justify-between text-sm font-medium text-rose-300 cursor-pointer"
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

      {/* 05 · EXPANDING LABEL FLOATING PILL DOCK (Mobile < md) */}
      {visibleTabs.length > 0 && (
        <div className="md:hidden fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] inset-x-0 z-30 flex justify-center px-4 pointer-events-none">
          <nav
            className="pointer-events-auto inline-flex items-center gap-1.5 p-1.5 rounded-full bg-[#1C1C1E]/95 border border-[#343438] shadow-[0_12px_32px_-4px_rgba(0,0,0,0.75)]"
            aria-label="แถบนำทางด้านล่าง"
          >
            {visibleTabs.map((t) => {
              const active = activeSection === t.key;
              const Icon = t.Icon;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => onSelectSection(t.key)}
                  aria-label={t.label}
                  className={`h-11 rounded-full inline-flex items-center justify-center gap-2 border transition-spring cursor-pointer active:scale-95 ${
                    active
                      ? `px-4 ${t.dockActiveBg} shadow-sm`
                      : 'px-3.5 border-transparent text-[#8E8E93] hover:text-[#F5F5F7]'
                  }`}
                >
                  <div className="relative shrink-0">
                    <Icon className={`w-[18px] h-[18px] ${active ? t.activeIcon : ''}`} />
                    {!active && t.count > 0 && (
                      <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-[#48484A] ring-2 ring-[#1C1C1E]" />
                    )}
                  </div>
                  {active && (
                    <span className="text-xs font-semibold whitespace-nowrap animate-fade-in">
                      {t.mobileLabel}
                    </span>
                  )}
                  {active && t.count > 0 && (
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-black/25 tabular-nums">
                      {formatBadgeCount(t.count)}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      )}
    </>
  );
}
