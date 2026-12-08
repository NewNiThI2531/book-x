import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CheckCircle2, Clock, LogOut } from 'lucide-react';
import { BillsSection } from './components/BillsSection';
import { EquipmentSection } from './components/EquipmentSection';
import { Header } from './components/Header';
import { SubscriptionSection } from './components/SubscriptionSection';
import { IDLE_TIMEOUT_MS, useIdleTimeout } from './hooks/useIdleTimeout';
import {
  createBill,
  createEquipment,
  createSubscription,
  deleteBill,
  deleteEquipment,
  deleteSubscription,
  getAuthStatus,
  listBills,
  listEquipment,
  listSubscriptions,
  logout,
  updateBill,
  updateEquipment,
  updateSubscription,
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
} from './types';

type SignedOutReason = null | 'manual' | 'timeout';

export function App() {
  const [authStatus, setAuthStatus] = useState<AuthStatus | null>(null);
  const [signedOutReason, setSignedOutReason] = useState<SignedOutReason>(null);
  const [activeSection, setActiveSection] = useState<AppSection>('equipment');
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [loadingData, setLoadingData] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 2600);
  }, []);

  const loadAllData = useCallback(async () => {
    setLoadingData(true);
    try {
      const [eqList, subList, billList] = await Promise.all([
        listEquipment(),
        listSubscriptions(),
        listBills(),
      ]);
      setEquipment(eqList);
      setSubscriptions(subList);
      setBills(billList);
    } catch (err) {
      console.error('Failed to load data:', err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      const status = await getAuthStatus();
      if (!active) return;
      setAuthStatus(status);
      await loadAllData();
    })();
    return () => {
      active = false;
    };
  }, [loadAllData]);

  const handleSignOut = useCallback(async (reason: 'manual' | 'timeout' = 'manual') => {
    try {
      await logout();
    } catch {
      // ignore network error during sign out
    }
    setEquipment([]);
    setSubscriptions([]);
    setBills([]);
    setSignedOutReason(reason);
  }, []);

  const handleResumeDemo = async () => {
    setSignedOutReason(null);
    await loadAllData();
  };

  // Auto Sign Out after 20 minutes of inactivity or backgrounded tab/screen
  useIdleTimeout({
    enabled: Boolean(authStatus) && signedOutReason === null,
    timeoutMs: IDLE_TIMEOUT_MS,
    onTimeout: () => {
      void handleSignOut('timeout');
    },
  });

  // Equipment CRUD
  const handleCreateEquipment = async (input: EquipmentInput) => {
    const created = await createEquipment(input);
    setEquipment((prev) => [created, ...prev]);
    showToast('เพิ่มอุปกรณ์เรียบร้อยแล้ว');
  };

  const handleUpdateEquipment = async (id: string, input: EquipmentInput) => {
    const updated = await updateEquipment(id, input);
    setEquipment((prev) => prev.map((item) => (item.id === id ? updated : item)));
    showToast('บันทึกการแก้ไขอุปกรณ์แล้ว');
  };

  const handleDeleteEquipment = async (id: string) => {
    await deleteEquipment(id);
    setEquipment((prev) => prev.filter((item) => item.id !== id));
    showToast('ลบอุปกรณ์เรียบร้อยแล้ว');
  };

  // Subscriptions CRUD
  const handleCreateSubscription = async (input: SubscriptionInput) => {
    const created = await createSubscription(input);
    setSubscriptions((prev) => [created, ...prev]);
    showToast('เพิ่ม Subscription เรียบร้อยแล้ว');
  };

  const handleUpdateSubscription = async (id: string, input: SubscriptionInput) => {
    const updated = await updateSubscription(id, input);
    setSubscriptions((prev) => prev.map((item) => (item.id === id ? updated : item)));
    showToast('บันทึกการแก้ไข Subscription แล้ว');
  };

  const handleDeleteSubscription = async (id: string) => {
    await deleteSubscription(id);
    setSubscriptions((prev) => prev.filter((item) => item.id !== id));
    showToast('ลบ Subscription เรียบร้อยแล้ว');
  };

  // Bills CRUD
  const handleCreateBill = async (input: BillInput) => {
    const created = await createBill(input);
    setBills((prev) => [created, ...prev]);
    showToast('เพิ่มบิล / รายจ่ายเรียบร้อยแล้ว');
  };

  const handleCreateManyBills = async (inputs: BillInput[]) => {
    const createdList: Bill[] = [];
    for (const input of inputs) {
      const created = await createBill(input);
      createdList.push(created);
    }
    setBills((prev) => [...createdList.reverse(), ...prev]);
    showToast(`เพิ่มบิลเรียบร้อยแล้ว ${createdList.length} รายการ`);
  };

  const handleUpdateBill = async (id: string, input: BillInput) => {
    const updated = await updateBill(id, input);
    setBills((prev) => prev.map((item) => (item.id === id ? updated : item)));
    showToast('บันทึกข้อมูลบิลแล้ว');
  };

  const handleDeleteBill = async (id: string) => {
    await deleteBill(id);
    setBills((prev) => prev.filter((item) => item.id !== id));
    showToast('ลบบิลเรียบร้อยแล้ว');
  };

  if (!authStatus) {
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
        <p className="mt-3 text-xs font-medium text-[#98989D]">กำลังจัดเรียงรายการของคุณ...</p>
      </div>
    );
  }

  if (signedOutReason) {
    return (
      <div className="min-h-screen bg-[#121212] text-[#F5F5F7] flex flex-col items-center justify-center px-4 py-12 animate-fade-in">
        <div className="w-full max-w-sm bg-[#1C1C1E] border border-[#2C2C2E] rounded-lg p-6 text-center shadow-xl">
          <img
            src="/icon.svg"
            alt="BookX"
            className="w-12 h-12 rounded-xl shadow-lg mx-auto mb-3.5"
          />
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm text-xs font-medium mb-3 border bg-[#171719] border-[#2C2C2E] text-[#D1D1D6]">
            {signedOutReason === 'timeout' ? (
              <>
                <Clock className="w-3.5 h-3.5 text-amber-400" />
                <span>หมดเวลาการใช้งาน (Auto Sign Out)</span>
              </>
            ) : (
              <>
                <LogOut className="w-3.5 h-3.5 text-indigo-400" />
                <span>ออกจากระบบแล้ว</span>
              </>
            )}
          </div>

          <h1 className="text-base font-semibold text-[#F5F5F7]">
            {signedOutReason === 'timeout'
              ? 'ออกจากระบบอัตโนมัติแล้ว'
              : 'ออกจากระบบเรียบร้อยแล้ว'}
          </h1>
          <p className="text-xs text-[#98989D] mt-1.5 leading-relaxed">
            {signedOutReason === 'timeout'
              ? 'มีการเปิดหน้าทิ้งไว้หรือสลับไปหน้าอื่นนานเกิน 20 นาที ระบบจึงออกจากระบบเพื่อความปลอดภัย'
              : 'ซ่อนข้อมูลในหน้าจอเรียบร้อยแล้ว คุณสามารถกลับเข้าใช้งานได้ทุกเมื่อ'}
          </p>

          <button
            type="button"
            onClick={handleResumeDemo}
            className="mt-5 w-full h-10 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/30 font-medium text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <span>กลับเข้าใช้งาน BookX</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#121212] text-[#F5F5F7] flex flex-col">
      <Header
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        mode={authStatus.mode}
        equipmentCount={equipment.length}
        subscriptionCount={subscriptions.length}
        billCount={bills.length}
        onSignOut={() => void handleSignOut('manual')}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {activeSection === 'equipment' ? (
          <EquipmentSection
            items={equipment}
            loading={loadingData}
            onCreate={handleCreateEquipment}
            onUpdate={handleUpdateEquipment}
            onDelete={handleDeleteEquipment}
          />
        ) : activeSection === 'subscriptions' ? (
          <SubscriptionSection
            items={subscriptions}
            loading={loadingData}
            onCreate={handleCreateSubscription}
            onUpdate={handleUpdateSubscription}
            onDelete={handleDeleteSubscription}
          />
        ) : (
          <BillsSection
            items={bills}
            loading={loadingData}
            onCreate={handleCreateBill}
            onCreateMany={handleCreateManyBills}
            onUpdate={handleUpdateBill}
            onDelete={handleDeleteBill}
          />
        )}
      </main>

      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 px-3.5 py-2.5 rounded-md bg-[#222225] border border-[#48484A] text-xs font-medium text-[#F5F5F7] shadow-xl animate-modal-panel">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
