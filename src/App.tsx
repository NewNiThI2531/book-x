import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { BillsSection } from './components/BillsSection';
import { EquipmentSection } from './components/EquipmentSection';
import { Header } from './components/Header';
import { LockScreen } from './components/LockScreen';
import { SecuritySettingsModal } from './components/SecuritySettingsModal';
import { StatusPage, type HttpStatusCode } from './components/StatusPage';
import { SubscriptionSection } from './components/SubscriptionSection';
import { UserManagementModal } from './components/UserManagementModal';
import { IDLE_TIMEOUT_MS, useIdleTimeout } from './hooks/useIdleTimeout';
import { usePullToRefresh } from './hooks/usePullToRefresh';
import { checkSiteMaintenance, type SiteMaintenanceStatus } from './lib/maintenance';
import {
  FULL_ADMIN_PERMISSIONS,
  UnauthorizedError,
  changePassword,
  createBill,
  createEquipment,
  createSubscription,
  createUser,
  deleteBill,
  deleteEquipment,
  deleteSubscription,
  deleteUser,
  disableMfa,
  getAuthStatus,
  listBills,
  listEquipment,
  listSubscriptions,
  listUsers,
  login,
  logout,
  requestMfaSetup,
  setupPassword,
  skipMfaSetup,
  triggerLineNotify,
  updateBill,
  updateEquipment,
  updateSubscription,
  updateUser,
  verifyMfaChallenge,
  verifyMfaSetup,
} from './lib/api';
import type {
  AppSection,
  AuthStatus,
  Bill,
  BillInput,
  Equipment,
  EquipmentInput,
  Subscription,
  SubscriptionInput,
  UserPermissions,
} from './types';

const KNOWN_STATUS_CODES = new Set<HttpStatusCode>([400, 401, 403, 404, 500, 503]);

type RouteView =
  | { kind: 'app'; initialSection?: AppSection }
  | { kind: 'maintenance' }
  | { kind: 'status'; code: HttpStatusCode };

function resolveRoute(pathname: string): RouteView {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  if (normalized === '/' || normalized === '/index.html') {
    return { kind: 'app' };
  }
  if (normalized === '/equipment') return { kind: 'app', initialSection: 'equipment' };
  if (normalized === '/subscriptions') return { kind: 'app', initialSection: 'subscriptions' };
  if (normalized === '/bills') return { kind: 'app', initialSection: 'bills' };
  if (normalized === '/maintenance') return { kind: 'maintenance' };

  const statusMatch = /^\/status\/(\d{3})$/.exec(normalized);
  if (statusMatch) {
    const parsed = Number(statusMatch[1]) as HttpStatusCode;
    if (KNOWN_STATUS_CODES.has(parsed)) {
      return { kind: 'status', code: parsed };
    }
  }
  return { kind: 'status', code: 404 };
}

export function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const route = resolveRoute(pathname);

  const [maintenanceStatus, setMaintenanceStatus] = useState<SiteMaintenanceStatus | null>(null);
  const [checkingMaintenance, setCheckingMaintenance] = useState(false);

  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [lockNotice, setLockNotice] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<AppSection>(() =>
    route.kind === 'app' && route.initialSection ? route.initialSection : 'equipment'
  );
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [securityModalOpen, setSecurityModalOpen] = useState(false);
  const [usersModalOpen, setUsersModalOpen] = useState(false);
  const [toast, setToast] = useState<{
    message: string;
    onUndo?: () => void;
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string, onUndo?: () => void) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, onUndo });
    toastTimerRef.current = window.setTimeout(
      () => {
        setToast(null);
        toastTimerRef.current = null;
      },
      onUndo ? 4500 : 2600
    );
  }, []);

  const handleUnauthorized = useCallback((notice?: string) => {
    setAuthStatus((prev) =>
      prev ? { ...prev, authenticated: false, mfaPending: false, user: null } : prev
    );
    setEquipment([]);
    setSubscriptions([]);
    setBills([]);
    setSecurityModalOpen(false);
    setUsersModalOpen(false);
    if (notice) setLockNotice(notice);
  }, []);

  const loadAllData = useCallback(
    async (perms?: UserPermissions) => {
      const p = perms ?? FULL_ADMIN_PERMISSIONS;
      setLoadingData(true);
      try {
        const [eqList, subList, billList] = await Promise.all([
          p.viewEquipment ? listEquipment() : Promise.resolve([]),
          p.viewSubscriptions ? listSubscriptions() : Promise.resolve([]),
          p.viewBills ? listBills() : Promise.resolve([]),
        ]);
        setEquipment(eqList);
        setSubscriptions(subList);
        setBills(billList);
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          handleUnauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
        } else {
          console.error('Failed to load data:', err);
        }
      } finally {
        setLoadingData(false);
      }
    },
    [handleUnauthorized]
  );

  const navigateHome = useCallback(() => {
    if (window.location.pathname !== '/') {
      window.history.pushState({}, '', '/');
      setPathname('/');
    }
  }, []);

  const handleRecheckMaintenance = useCallback(async () => {
    setCheckingMaintenance(true);
    try {
      const next = await checkSiteMaintenance({ forceRefresh: true });
      setMaintenanceStatus(next);
      if (!next.maintenance && window.location.pathname === '/maintenance') {
        navigateHome();
      }
    } finally {
      setCheckingMaintenance(false);
    }
  }, [navigateHome]);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const [siteStatus, status] = await Promise.all([
        checkSiteMaintenance(),
        getAuthStatus(),
      ]);
      if (!active) return;
      setMaintenanceStatus(siteStatus);
      setAuthStatus(status);
      if (!siteStatus.maintenance && status.authenticated) {
        await loadAllData(status.user?.permissions);
      }
    })();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkSiteMaintenance().then((siteStatus) => {
          if (active) setMaintenanceStatus(siteStatus);
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [loadAllData]);

  const handleCompleteAuth = useCallback(async () => {
    setLockNotice(null);
    const refreshed = await getAuthStatus();
    setAuthStatus(refreshed);
    if (refreshed.authenticated) {
      const perms = refreshed.user?.permissions;
      if (perms) {
        if (!perms.viewEquipment && activeSection === 'equipment') {
          if (perms.viewSubscriptions) setActiveSection('subscriptions');
          else if (perms.viewBills) setActiveSection('bills');
        }
      }
      await loadAllData(perms);
    }
  }, [activeSection, loadAllData]);

  const handleSignOut = useCallback(
    async (reason: 'manual' | 'timeout' = 'manual') => {
      try {
        await logout();
      } catch {
        // ignore network error during sign out
      }
      handleUnauthorized(
        reason === 'timeout'
          ? 'ออกจากระบบอัตโนมัติเนื่องจากไม่มีการใช้งานหรือพับหน้าจอนานเกิน 20 นาที'
          : 'ออกจากระบบเรียบร้อยแล้ว'
      );
    },
    [handleUnauthorized]
  );

  // Auto Sign Out after 20 minutes of inactivity or hidden tab/screen
  useIdleTimeout({
    enabled: Boolean(authStatus?.authenticated),
    timeoutMs: IDLE_TIMEOUT_MS,
    onTimeout: () => {
      void handleSignOut('timeout');
    },
  });

  // Security Settings handlers
  const handleChangePassword = async (oldPassword: string, newPassword: string) => {
    try {
      await changePassword(oldPassword, newPassword);
      showToast('เปลี่ยนรหัสผ่านเรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      }
      throw err;
    }
  };

  const handleRequestMfaReset = async (currentPassword?: string) => {
    try {
      return await requestMfaSetup(currentPassword);
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      }
      throw err;
    }
  };

  const handleVerifyMfaReset = async (code: string) => {
    try {
      const res = await verifyMfaSetup(code);
      setAuthStatus((prev) =>
        prev && prev.user
          ? { ...prev, user: { ...prev.user, totpEnabled: true } }
          : prev
      );
      showToast('เปิดใช้งาน / อัปเดต MFA เรียบร้อยแล้ว');
      return res;
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      }
      throw err;
    }
  };

  const handleDisableMfa = async (currentPassword: string) => {
    try {
      await disableMfa(currentPassword);
      setAuthStatus((prev) =>
        prev && prev.user
          ? { ...prev, user: { ...prev.user, totpEnabled: false } }
          : prev
      );
      showToast('ปิดการใช้งาน MFA เรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      }
      throw err;
    }
  };

  const handleTriggerLineNotify = async (mode: 'test' | 'summary') => {
    try {
      const res = await triggerLineNotify(mode);
      if (res.sent) {
        showToast('ส่งแจ้งเตือนเข้า LINE เรียบร้อยแล้ว');
      }
      return res;
    } catch (err) {
      if (err instanceof UnauthorizedError) {
        handleUnauthorized('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
      }
      throw err;
    }
  };

  // Equipment CRUD
  const handleCreateEquipment = async (input: EquipmentInput) => {
    try {
      const created = await createEquipment(input);
      setEquipment((prev) => [created, ...prev]);
      showToast('เพิ่มอุปกรณ์เรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const handleUpdateEquipment = async (id: string, input: EquipmentInput) => {
    try {
      const updated = await updateEquipment(id, input);
      setEquipment((prev) => prev.map((item) => (item.id === id ? updated : item)));
      showToast('บันทึกการแก้ไขอุปกรณ์แล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const handleDeleteEquipment = async (id: string) => {
    try {
      await deleteEquipment(id);
      setEquipment((prev) => prev.filter((item) => item.id !== id));
      showToast('ลบอุปกรณ์เรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  // Subscriptions CRUD
  const handleCreateSubscription = async (input: SubscriptionInput) => {
    try {
      const created = await createSubscription(input);
      setSubscriptions((prev) => [created, ...prev]);
      showToast('เพิ่ม Subscription เรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const handleUpdateSubscription = async (id: string, input: SubscriptionInput) => {
    try {
      const updated = await updateSubscription(id, input);
      setSubscriptions((prev) => prev.map((item) => (item.id === id ? updated : item)));
      showToast('บันทึกการแก้ไข Subscription แล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const handleDeleteSubscription = async (id: string) => {
    try {
      await deleteSubscription(id);
      setSubscriptions((prev) => prev.filter((item) => item.id !== id));
      showToast('ลบ Subscription เรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  // Bills CRUD
  const handleCreateBill = async (input: BillInput) => {
    try {
      const created = await createBill(input);
      setBills((prev) => [created, ...prev]);
      showToast('เพิ่มบิล / รายจ่ายเรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const handleCreateManyBills = async (inputs: BillInput[]) => {
    try {
      const createdList: Bill[] = [];
      for (const input of inputs) {
        const created = await createBill(input);
        createdList.push(created);
      }
      setBills((prev) => [...createdList.reverse(), ...prev]);
      showToast(`เพิ่มบิลเรียบร้อยแล้ว ${createdList.length} รายการ`);
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const handleUpdateBill = async (id: string, input: BillInput) => {
    const previousBill = bills.find((item) => item.id === id) ?? null;
    // Optimistic UI: reflect changes immediately, roll back on failure
    if (previousBill) {
      setBills((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, ...input, updatedAt: new Date().toISOString() } : item
        )
      );
    }
    try {
      const updated = await updateBill(id, input);
      setBills((prev) => prev.map((item) => (item.id === id ? updated : item)));
      showToast(
        'บันทึกข้อมูลบิลแล้ว',
        previousBill
          ? () => {
              const revertPayload: BillInput = {
                title: previousBill.title,
                provider: previousBill.provider,
                billingMonth: previousBill.billingMonth,
                cycleStartDate: previousBill.cycleStartDate,
                statementDate: previousBill.statementDate,
                dueDate: previousBill.dueDate,
                totalAmount: previousBill.totalAmount,
                status: previousBill.status,
                splits: previousBill.splits,
                notes: previousBill.notes,
              };
              setBills((prev) => prev.map((b) => (b.id === id ? previousBill : b)));
              void updateBill(id, revertPayload)
                .then((reverted) => {
                  setBills((prev) => prev.map((b) => (b.id === id ? reverted : b)));
                  showToast('ย้อนคืนสถานะเดิมแล้ว');
                })
                .catch(() => {
                  void loadAllData(authStatus?.user?.permissions);
                });
            }
          : undefined
      );
    } catch (err) {
      if (previousBill) {
        setBills((prev) => prev.map((item) => (item.id === id ? previousBill : item)));
      }
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const handleDeleteBill = async (id: string) => {
    try {
      await deleteBill(id);
      setBills((prev) => prev.filter((item) => item.id !== id));
      showToast('ลบบิลเรียบร้อยแล้ว');
    } catch (err) {
      if (err instanceof UnauthorizedError) handleUnauthorized();
      throw err;
    }
  };

  const { pullDistance, refreshing, readyToRelease } = usePullToRefresh({
    enabled: Boolean(authStatus?.authenticated && !securityModalOpen && !usersModalOpen),
    onRefresh: async () => {
      await loadAllData(authStatus?.user?.permissions);
      showToast('อัปเดตข้อมูลล่าสุดแล้ว');
    },
  });

  // 1. Remote Maintenance Mode (Console Center) or explicit /maintenance route
  if (maintenanceStatus?.maintenance || route.kind === 'maintenance') {
    return (
      <StatusPage
        code={503}
        siteName={maintenanceStatus?.siteName}
        updatedAt={maintenanceStatus?.updatedAt}
        checking={checkingMaintenance}
        onRetry={() => void handleRecheckMaintenance()}
      />
    );
  }

  // 2. Catch-all 404 or explicit /status/:code preview route
  if (route.kind === 'status') {
    return (
      <StatusPage
        code={route.code}
        onGoHome={navigateHome}
        onSignIn={navigateHome}
        onRetry={() => window.location.reload()}
      />
    );
  }

  if (!authStatus || !maintenanceStatus) {
    return (
      <div className="min-h-screen bg-[#121212] flex flex-col items-center justify-center px-4 animate-fade-in">
        <img
          src="/icon.svg"
          alt="BookX"
          className="animate-logo-pulse h-12 w-12 rounded-xl shadow-lg"
        />
        <div className="mt-4 h-1 w-36 overflow-hidden rounded-full bg-[#2A2A2D]">
          <div className="animate-loading-bar h-full w-1/2 rounded-full bg-gradient-to-r from-sky-400 via-indigo-400 to-purple-400" />
        </div>
        <p className="mt-3 text-xs font-medium text-[#98989D]">กำลังตรวจสอบสถานะระบบ...</p>
      </div>
    );
  }

  if (!authStatus.authenticated) {
    return (
      <LockScreen
        mode={authStatus.mode}
        needsPasswordSetup={authStatus.needsPasswordSetup}
        needsMfaSetup={authStatus.needsMfaSetup}
        initialMfaPending={authStatus.mfaPending}
        notice={lockNotice}
        onLogin={login}
        onSetupPassword={setupPassword}
        onSkipMfa={skipMfaSetup}
        onRequestMfaSetup={() => requestMfaSetup()}
        onVerifyMfaSetup={verifyMfaSetup}
        onVerifyMfaChallenge={async (code, useBackup) => {
          await verifyMfaChallenge(code, useBackup);
        }}
        onCompleteAuth={handleCompleteAuth}
      />
    );
  }

  const currentUser = authStatus.user ?? null;
  const perms: UserPermissions = currentUser?.permissions ?? FULL_ADMIN_PERMISSIONS;

  const effectiveSection: AppSection | null =
    activeSection === 'equipment' && perms.viewEquipment
      ? 'equipment'
      : activeSection === 'subscriptions' && perms.viewSubscriptions
        ? 'subscriptions'
        : activeSection === 'bills' && perms.viewBills
          ? 'bills'
          : perms.viewEquipment
            ? 'equipment'
            : perms.viewSubscriptions
              ? 'subscriptions'
              : perms.viewBills
                ? 'bills'
                : null;

  return (
    <div className="min-h-screen bg-[#121212] text-[#F5F5F7] flex flex-col">
      <Header
        activeSection={effectiveSection ?? activeSection}
        onSelectSection={setActiveSection}
        mode={authStatus.mode}
        user={currentUser}
        equipmentCount={equipment.length}
        subscriptionCount={subscriptions.length}
        billCount={bills.length}
        onOpenSecurity={() => setSecurityModalOpen(true)}
        onOpenUsers={() => setUsersModalOpen(true)}
        onSignOut={() => void handleSignOut('manual')}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 pt-4 sm:pt-6 pb-[calc(7.5rem+env(safe-area-inset-bottom))] md:pb-8">
        {/* Mobile Pull-to-Refresh Indicator */}
        {(pullDistance > 10 || refreshing) && (
          <div
            className="md:hidden flex items-center justify-center overflow-hidden transition-all duration-150 mb-2"
            style={{ height: `${Math.max(refreshing ? 40 : pullDistance * 0.65, 0)}px` }}
          >
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#1C1C1E] border border-[#2C2C2E] text-[11px] font-medium text-[#D1D1D6]">
              {refreshing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                  <span>กำลังรีเฟรชข้อมูล...</span>
                </>
              ) : (
                <>
                  <ArrowDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      readyToRelease ? 'rotate-180 text-emerald-400' : 'text-[#8E8E93]'
                    }`}
                  />
                  <span>{readyToRelease ? 'ปล่อยเพื่อโหลดใหม่' : 'ดึงลงเพื่อรีเฟรช'}</span>
                </>
              )}
            </div>
          </div>
        )}

        {effectiveSection === null ? (
          <div className="py-16 px-4 text-center rounded-lg bg-[#1C1C1E] border border-[#2C2C2E] max-w-md mx-auto">
            <p className="text-sm font-semibold text-[#F5F5F7]">ยังไม่ได้รับสิทธิ์เข้าดูหน้าข้อมูล</p>
            <p className="text-xs text-[#98989D] mt-1.5">
              กรุณาติดต่อผู้ดูแลระบบ (Admin) เพื่อเปิดสิทธิ์การเข้าดูหน้าอุปกรณ์, Subscription หรือบิลรายจ่าย
            </p>
          </div>
        ) : effectiveSection === 'equipment' ? (
          <EquipmentSection
            items={equipment}
            loading={loadingData}
            canCreate={perms.createData}
            canEdit={perms.editData}
            canDelete={perms.deleteData}
            onCreate={handleCreateEquipment}
            onUpdate={handleUpdateEquipment}
            onDelete={handleDeleteEquipment}
          />
        ) : effectiveSection === 'subscriptions' ? (
          <SubscriptionSection
            items={subscriptions}
            loading={loadingData}
            canCreate={perms.createData}
            canEdit={perms.editData}
            canDelete={perms.deleteData}
            onCreate={handleCreateSubscription}
            onUpdate={handleUpdateSubscription}
            onDelete={handleDeleteSubscription}
          />
        ) : (
          <BillsSection
            items={bills}
            loading={loadingData}
            canCreate={perms.createData}
            canEdit={perms.editData}
            canDelete={perms.deleteData}
            onCreate={handleCreateBill}
            onCreateMany={handleCreateManyBills}
            onUpdate={handleUpdateBill}
            onDelete={handleDeleteBill}
          />
        )}
      </main>

      <SecuritySettingsModal
        open={securityModalOpen}
        user={currentUser}
        lineConfigured={Boolean(authStatus.lineConfigured)}
        canTestLine={perms.testLineNotify}
        onClose={() => setSecurityModalOpen(false)}
        onChangePassword={handleChangePassword}
        onRequestMfaReset={handleRequestMfaReset}
        onVerifyMfaReset={handleVerifyMfaReset}
        onDisableMfa={handleDisableMfa}
        onTriggerLineNotify={handleTriggerLineNotify}
      />

      {currentUser && perms.manageUsersView && (
        <UserManagementModal
          open={usersModalOpen}
          currentUser={currentUser}
          onClose={() => setUsersModalOpen(false)}
          onListUsers={listUsers}
          onCreateUser={async (input) => {
            const created = await createUser(input);
            showToast(`สร้างผู้ใช้ @${created.username} เรียบร้อยแล้ว`);
            return created;
          }}
          onUpdateUser={async (input) => {
            const updated = await updateUser(input);
            if (updated.id === currentUser.id) {
              setAuthStatus((prev) => (prev ? { ...prev, user: updated } : prev));
            }
            showToast(`อัปเดตผู้ใช้ @${updated.username} เรียบร้อยแล้ว`);
            return updated;
          }}
          onDeleteUser={async (id) => {
            await deleteUser(id);
            showToast('ลบผู้ใช้เรียบร้อยแล้ว');
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 flex items-center justify-between sm:justify-start gap-3 px-3.5 py-2.5 rounded-full bg-[#222225] border border-[#48484A] text-xs font-medium text-[#F5F5F7] shadow-xl animate-modal-panel">
          <span className="inline-flex items-center gap-2 min-w-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{toast.message}</span>
          </span>
          {toast.onUndo && (
            <button
              type="button"
              onClick={() => {
                const fn = toast.onUndo;
                setToast(null);
                fn?.();
              }}
              className="px-2.5 py-1 rounded-full bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>เลิกทำ</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export default App;
