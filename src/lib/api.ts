import type {
  AppMode,
  AuthStatus,
  Bill,
  BillInput,
  Equipment,
  EquipmentInput,
  MfaSetupPayload,
  Subscription,
  SubscriptionInput,
} from '../types';
import {
  demoChangePassword,
  demoCreateBill,
  demoCreateEquipment,
  demoCreateSubscription,
  demoDeleteBill,
  demoDeleteEquipment,
  demoDeleteSubscription,
  demoHasMfa,
  demoHasPassword,
  demoIsAuthenticated,
  demoIsMfaPending,
  demoListBills,
  demoListEquipment,
  demoListSubscriptions,
  demoLogin,
  demoLogout,
  demoRequestMfaSetup,
  demoSetupPassword,
  demoUpdateBill,
  demoUpdateEquipment,
  demoUpdateSubscription,
  demoVerifyMfaChallenge,
  demoVerifyMfaSetup,
} from './storage';

let currentMode: AppMode = 'demo';

export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (res.status === 401) {
    const data = await res.json().catch(() => ({}));
    throw new UnauthorizedError(data.error || 'เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `เกิดข้อผิดพลาด (${res.status})`);
  }
  return data as T;
}

export async function getAuthStatus(): Promise<AuthStatus> {
  try {
    const res = await fetch('/api/auth/status', { credentials: 'include' });
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      throw new Error('Backend unavailable');
    }
    const data = (await res.json()) as AuthStatus;
    if (data.mode === 'postgres') {
      currentMode = 'postgres';
      return data;
    }
  } catch {
    // Graceful fallback to LocalStorage Demo Mode
  }

  currentMode = 'demo';
  return {
    mode: 'demo',
    authenticated: demoIsAuthenticated(),
    needsPasswordSetup: !demoHasPassword(),
    needsMfaSetup: !demoHasMfa(),
    mfaPending: demoIsMfaPending(),
    cloudinaryConfigured: false,
    lineConfigured: false,
  };
}

export async function setupPassword(password: string): Promise<{ needsMfaSetup: boolean }> {
  if (currentMode === 'demo') {
    return demoSetupPassword(password);
  }
  const res = await fetch('/api/auth/setup', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'ไม่สามารถตั้งรหัสผ่านเริ่มต้นได้');
  }
  return { needsMfaSetup: Boolean(data.needsMfaSetup ?? true) };
}

export async function login(password: string): Promise<{ needsMfaSetup: boolean }> {
  if (currentMode === 'demo') {
    return demoLogin(password);
  }
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'รหัสผ่านไม่ถูกต้อง');
  }
  return { needsMfaSetup: Boolean(data.needsMfaSetup) };
}

export async function requestMfaSetup(currentPassword?: string): Promise<MfaSetupPayload> {
  if (currentMode === 'demo') {
    return demoRequestMfaSetup(currentPassword);
  }
  const res = await fetch('/api/auth/mfa/setup', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(currentPassword ? { currentPassword } : {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'ไม่สามารถสร้างรหัส MFA ได้');
  }
  return data as MfaSetupPayload;
}

export async function verifyMfaSetup(code: string): Promise<{ backupCodes: string[] }> {
  if (currentMode === 'demo') {
    return demoVerifyMfaSetup(code);
  }
  const res = await fetch('/api/auth/mfa/verify', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'รหัส OTP ไม่ถูกต้อง');
  }
  return { backupCodes: Array.isArray(data.backupCodes) ? data.backupCodes : [] };
}

export async function verifyMfaChallenge(
  code: string,
  useBackupCode = false
): Promise<{ remainingBackupCodes?: number }> {
  if (currentMode === 'demo') {
    return demoVerifyMfaChallenge(code, useBackupCode);
  }
  const res = await fetch('/api/auth/mfa/challenge', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, useBackupCode }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'รหัสยืนยันไม่ถูกต้อง');
  }
  return { remainingBackupCodes: data.remainingBackupCodes };
}

export async function logout(): Promise<void> {
  if (currentMode === 'demo') {
    demoLogout();
    return;
  }
  await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
}

export async function changePassword(oldPassword: string, newPassword: string): Promise<void> {
  if (currentMode === 'demo') {
    await demoChangePassword(oldPassword, newPassword);
    return;
  }
  await fetchJson('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ oldPassword, newPassword }),
  });
}

// Equipment CRUD
export async function listEquipment(): Promise<Equipment[]> {
  if (currentMode === 'demo') return demoListEquipment();
  const data = await fetchJson<{ items: Equipment[] }>('/api/equipment');
  return data.items;
}

export async function createEquipment(input: EquipmentInput): Promise<Equipment> {
  if (currentMode === 'demo') return demoCreateEquipment(input);
  const data = await fetchJson<{ item: Equipment }>('/api/equipment', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.item;
}

export async function updateEquipment(id: string, input: EquipmentInput): Promise<Equipment> {
  if (currentMode === 'demo') return demoUpdateEquipment(id, input);
  const data = await fetchJson<{ item: Equipment }>(`/api/equipment/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.item;
}

export async function deleteEquipment(id: string): Promise<void> {
  if (currentMode === 'demo') {
    demoDeleteEquipment(id);
    return;
  }
  await fetchJson(`/api/equipment/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Subscriptions CRUD
export async function listSubscriptions(): Promise<Subscription[]> {
  if (currentMode === 'demo') return demoListSubscriptions();
  const data = await fetchJson<{ items: Subscription[] }>('/api/subscriptions');
  return data.items;
}

export async function createSubscription(input: SubscriptionInput): Promise<Subscription> {
  if (currentMode === 'demo') return demoCreateSubscription(input);
  const data = await fetchJson<{ item: Subscription }>('/api/subscriptions', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.item;
}

export async function updateSubscription(
  id: string,
  input: SubscriptionInput
): Promise<Subscription> {
  if (currentMode === 'demo') return demoUpdateSubscription(id, input);
  const data = await fetchJson<{ item: Subscription }>(
    `/api/subscriptions/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(input),
    }
  );
  return data.item;
}

export async function deleteSubscription(id: string): Promise<void> {
  if (currentMode === 'demo') {
    demoDeleteSubscription(id);
    return;
  }
  await fetchJson(`/api/subscriptions/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// Bills CRUD
export async function listBills(): Promise<Bill[]> {
  if (currentMode === 'demo') return demoListBills();
  const data = await fetchJson<{ items: Bill[] }>('/api/bills');
  return data.items;
}

export async function createBill(input: BillInput): Promise<Bill> {
  if (currentMode === 'demo') return demoCreateBill(input);
  const data = await fetchJson<{ item: Bill }>('/api/bills', {
    method: 'POST',
    body: JSON.stringify(input),
  });
  return data.item;
}

export async function updateBill(id: string, input: BillInput): Promise<Bill> {
  if (currentMode === 'demo') return demoUpdateBill(id, input);
  const data = await fetchJson<{ item: Bill }>(`/api/bills/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
  return data.item;
}

export async function deleteBill(id: string): Promise<void> {
  if (currentMode === 'demo') {
    demoDeleteBill(id);
    return;
  }
  await fetchJson(`/api/bills/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export async function triggerLineNotify(mode: 'test' | 'summary'): Promise<{
  ok: boolean;
  sent: boolean;
  totalCount: number;
  message?: string;
}> {
  if (currentMode === 'demo') {
    throw new Error('ฟีเจอร์ส่งแจ้งเตือน LINE ใช้งานได้เมื่อเชื่อมต่อเซิร์ฟเวอร์ (Neon DB / Vercel)');
  }
  return await fetchJson('/api/notify', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.readAsDataURL(file);
  });
}

export async function uploadEquipmentImage(file: File): Promise<{
  url: string;
  source: 'cloudinary' | 'local';
}> {
  if (currentMode === 'postgres') {
    try {
      const signRes = await fetch('/api/cloudinary/sign', {
        method: 'POST',
        credentials: 'include',
      });

      if (signRes.status === 401) {
        throw new UnauthorizedError('เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่');
      }

      if (signRes.ok) {
        const sig = (await signRes.json()) as {
          signature: string;
          timestamp: number;
          folder: string;
          cloudName: string;
          apiKey: string;
        };

        const formData = new FormData();
        formData.append('file', file);
        formData.append('api_key', sig.apiKey);
        formData.append('timestamp', String(sig.timestamp));
        formData.append('signature', sig.signature);
        formData.append('folder', sig.folder);

        const uploadRes = await fetch(
          `https://api.cloudinary.com/v1_1/${encodeURIComponent(sig.cloudName)}/image/upload`,
          { method: 'POST', body: formData }
        );

        if (!uploadRes.ok) {
          throw new Error('อัปโหลดไปยัง Cloudinary ไม่สำเร็จ');
        }

        const uploaded = (await uploadRes.json()) as { secure_url?: string };
        if (uploaded.secure_url) {
          return { url: uploaded.secure_url, source: 'cloudinary' };
        }
      }
    } catch (err) {
      if (err instanceof UnauthorizedError) throw err;
    }
  }

  const dataUrl = await fileToDataUrl(file);
  return { url: dataUrl, source: 'local' };
}
