import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Bell,
  Database,
  Edit3,
  Eye,
  Loader2,
  Plus,
  RefreshCw,
  Shield,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { DEFAULT_USER_PERMISSIONS, FULL_ADMIN_PERMISSIONS } from '../lib/api';
import type {
  CreateUserInput,
  ManagedUser,
  UpdateUserInput,
  UserPermissions,
  UserProfile,
  UserRole,
} from '../types';
import { Modal } from './Modal';
import { PasswordStrengthMeter } from './PasswordStrengthMeter';

interface UserManagementModalProps {
  open: boolean;
  currentUser: UserProfile;
  onClose: () => void;
  onListUsers: () => Promise<ManagedUser[]>;
  onCreateUser: (input: CreateUserInput) => Promise<ManagedUser>;
  onUpdateUser: (input: UpdateUserInput) => Promise<ManagedUser>;
  onDeleteUser: (id: string) => Promise<void>;
}

const VIEW_ONLY_PERMISSIONS: UserPermissions = {
  viewEquipment: true,
  viewSubscriptions: true,
  viewBills: true,
  createData: false,
  editData: false,
  deleteData: false,
  manageUsersView: false,
  manageUsersCreate: false,
  manageUsersEdit: false,
  manageUsersDelete: false,
  testLineNotify: false,
};

interface PermissionGroup {
  title: string;
  items: Array<{ key: keyof UserPermissions; label: string }>;
}

const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    title: 'สิทธิ์การเข้าดูหน้าข้อมูล',
    items: [
      { key: 'viewEquipment', label: 'ดูหน้าอุปกรณ์' },
      { key: 'viewSubscriptions', label: 'ดูหน้า Subscription' },
      { key: 'viewBills', label: 'ดูหน้าบิล / รายจ่าย' },
    ],
  },
  {
    title: 'สิทธิ์จัดการข้อมูล (อุปกรณ์ / Sub / บิล)',
    items: [
      { key: 'createData', label: 'เพิ่มข้อมูลใหม่' },
      { key: 'editData', label: 'แก้ไขข้อมูล / เปลี่ยนสถานะ' },
      { key: 'deleteData', label: 'ลบข้อมูล' },
    ],
  },
  {
    title: 'สิทธิ์จัดการผู้ใช้ (Admin)',
    items: [
      { key: 'manageUsersView', label: 'ดูรายชื่อผู้ใช้' },
      { key: 'manageUsersCreate', label: 'สร้างผู้ใช้ใหม่' },
      { key: 'manageUsersEdit', label: 'แก้ไข / เปิด-ปิด & ปรับสิทธิ์ผู้ใช้' },
      { key: 'manageUsersDelete', label: 'ลบผู้ใช้' },
    ],
  },
  {
    title: 'แจ้งเตือน LINE',
    items: [{ key: 'testLineNotify', label: 'เปิดสิทธิ์ทดสอบส่งข้อความผ่าน LINE' }],
  },
];

function ToggleSwitch({
  checked,
  disabled,
  onChange,
  ariaLabel,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
  ariaLabel: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer disabled:opacity-45 ${
        checked
          ? 'bg-emerald-500/80 border-emerald-400/60'
          : 'bg-[#2C2C2E] border-[#3A3A3C]'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-[#F5F5F7] shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function UserManagementModal({
  open,
  currentUser,
  onClose,
  onListUsers,
  onCreateUser,
  onUpdateUser,
  onDeleteUser,
}: UserManagementModalProps) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'list' | 'create' | 'edit'>('list');
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);

  // Form fields
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('user');
  const [isEnabled, setIsEnabled] = useState(true);
  const [resetMfa, setResetMfa] = useState(false);
  const [permissions, setPermissions] = useState<UserPermissions>({ ...DEFAULT_USER_PERMISSIONS });

  const [busyId, setBusyId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [error, setError] = useState('');

  const canCreate = currentUser.permissions.manageUsersCreate;
  const canEdit = currentUser.permissions.manageUsersEdit;
  const canDelete = currentUser.permissions.manageUsersDelete;

  const loadUsers = async () => {
    setLoading(true);
    setError('');
    try {
      const list = await onListUsers();
      setUsers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถโหลดรายชื่อผู้ใช้ได้');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setView('list');
    setEditingUser(null);
    setConfirmDeleteId(null);
    setError('');
    void loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const openCreateForm = () => {
    setEditingUser(null);
    setUsername('');
    setDisplayName('');
    setPassword('');
    setRole('user');
    setIsEnabled(true);
    setResetMfa(false);
    setPermissions({ ...DEFAULT_USER_PERMISSIONS });
    setError('');
    setView('create');
  };

  const openEditForm = (u: ManagedUser) => {
    setEditingUser(u);
    setUsername(u.username);
    setDisplayName(u.displayName);
    setPassword('');
    setRole(u.role);
    setIsEnabled(u.isEnabled);
    setResetMfa(false);
    setPermissions({ ...u.permissions });
    setError('');
    setView('edit');
  };

  const handleQuickToggleEnabled = async (u: ManagedUser) => {
    if (!canEdit || busyId) return;
    const prevEnabled = u.isEnabled;
    const nextEnabled = !prevEnabled;
    setBusyId(u.id);
    setError('');
    // Optimistic UI: flip toggle immediately, roll back if API fails
    setUsers((prev) =>
      prev.map((item) => (item.id === u.id ? { ...item, isEnabled: nextEnabled } : item))
    );
    try {
      const updated = await onUpdateUser({ id: u.id, isEnabled: nextEnabled });
      setUsers((prev) => prev.map((item) => (item.id === u.id ? updated : item)));
    } catch (err) {
      setUsers((prev) =>
        prev.map((item) => (item.id === u.id ? { ...item, isEnabled: prevEnabled } : item))
      );
      setError(err instanceof Error ? err.message : 'ไม่สามารถเปลี่ยนสถานะผู้ใช้ได้');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async (id: string) => {
    if (!canDelete || busyId) return;
    setBusyId(id);
    setError('');
    try {
      await onDeleteUser(id);
      setUsers((prev) => prev.filter((u) => u.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ไม่สามารถลบผู้ใช้ได้');
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitForm = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (view === 'create') {
      if (!username.trim()) {
        setError('กรุณากรอกชื่อผู้ใช้ (Username)');
        return;
      }
      if (password.length < 8) {
        setError('รหัสผ่านเริ่มต้นต้องมีอย่างน้อย 8 ตัวอักษร');
        return;
      }
      setSubmitting(true);
      try {
        const created = await onCreateUser({
          username: username.trim(),
          displayName: displayName.trim() || username.trim(),
          password,
          role,
          isEnabled,
          permissions,
        });
        setUsers((prev) => [...prev, created]);
        setView('list');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'ไม่สามารถสร้างผู้ใช้ใหม่ได้');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (view === 'edit' && editingUser) {
      if (password && password.length < 8) {
        setError('รหัสผ่านใหม่ต้องมีอย่างน้อย 8 ตัวอักษร');
        return;
      }
      setSubmitting(true);
      try {
        const updated = await onUpdateUser({
          id: editingUser.id,
          displayName: displayName.trim() || editingUser.username,
          role,
          isEnabled,
          permissions,
          ...(password ? { newPassword: password } : {}),
          ...(resetMfa ? { resetMfa: true } : {}),
        });
        setUsers((prev) => prev.map((u) => (u.id === updated.id ? updated : u)));
        setView('list');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'ไม่สามารถบันทึกการแก้ไขได้');
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        view === 'list'
          ? 'จัดการผู้ใช้งานและสิทธิ์ระบบ'
          : view === 'create'
            ? 'สร้างผู้ใช้ใหม่'
            : `แก้ไขผู้ใช้ · ${editingUser?.username ?? ''}`
      }
      maxWidthClass="max-w-2xl"
    >
      {view === 'list' ? (
        <div className="p-5 sm:p-6 space-y-4">
          {/* Top Action Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[#98989D]">
              ทั้งหมด <strong className="text-[#F5F5F7]">{users.length}</strong> บัญชี · เปิดใช้งาน{' '}
              <strong className="text-emerald-300">
                {users.filter((u) => u.isEnabled).length}
              </strong>{' '}
              บัญชี
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loadUsers()}
                disabled={loading}
                className="h-9 px-2.5 rounded-md bg-[#121212] border border-[#2C2C2E] hover:border-[#48484A] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] inline-flex items-center gap-1.5 cursor-pointer"
                title="รีเฟรช"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span className="hidden sm:inline">รีเฟรช</span>
              </button>
              {canCreate && (
                <button
                  type="button"
                  onClick={openCreateForm}
                  className="h-9 px-3.5 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>เพิ่มผู้ใช้</span>
                </button>
              )}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
              {error}
            </div>
          )}

          {/* Users List */}
          {loading ? (
            <div className="py-10 text-center text-xs text-[#8E8E93]">กำลังโหลดรายชื่อผู้ใช้...</div>
          ) : (
            <div className="space-y-2">
              {users.map((u) => {
                const isSelf = u.id === currentUser.id;
                const isBusy = busyId === u.id;
                const permSummary = [
                  u.permissions.viewEquipment && 'อุปกรณ์',
                  u.permissions.viewSubscriptions && 'Sub',
                  u.permissions.viewBills && 'บิล',
                ]
                  .filter(Boolean)
                  .join(' · ');

                return (
                  <div
                    key={u.id}
                    className={`p-3 rounded-lg border transition-colors ${
                      u.isEnabled
                        ? 'bg-[#121212] border-[#2C2C2E]'
                        : 'bg-[#121212]/60 border-rose-500/25 opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0 ${
                            u.role === 'admin'
                              ? 'bg-blue-500/15 border-blue-400/35 text-blue-200'
                              : 'bg-[#1C1C1E] border-[#2C2C2E] text-[#D1D1D6]'
                          }`}
                        >
                          {(u.displayName || u.username).slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-[#F5F5F7] truncate">
                              {u.displayName}
                            </span>
                            <span className="text-xs font-mono text-[#8E8E93]">@{u.username}</span>
                            {isSelf && (
                              <span className="px-1.5 py-0.5 rounded-sm text-[10px] font-medium bg-sky-500/15 text-sky-300 border border-sky-400/30">
                                คุณ
                              </span>
                            )}
                            <span
                              className={`px-1.5 py-0.5 rounded-sm text-[10px] font-semibold border ${
                                u.role === 'admin'
                                  ? 'bg-indigo-500/15 text-indigo-200 border-indigo-400/35'
                                  : 'bg-[#1C1C1E] text-[#A1A1A6] border-[#2C2C2E]'
                              }`}
                            >
                              {u.role === 'admin' ? 'Admin' : 'User'}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded-sm text-[10px] font-medium border ${
                                u.totpEnabled
                                  ? 'bg-emerald-500/12 text-emerald-300 border-emerald-500/25'
                                  : 'bg-[#1C1C1E] text-[#8E8E93] border-[#2C2C2E]'
                              }`}
                            >
                              {u.totpEnabled ? 'MFA เปิด' : 'ไม่มี MFA'}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#8E8E93]">
                            <span className="inline-flex items-center gap-1">
                              <Eye className="w-3 h-3" />
                              {permSummary || 'ไม่มีสิทธิ์ดูหน้าใด'}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Database className="w-3 h-3" />
                              {[
                                u.permissions.createData && 'เพิ่ม',
                                u.permissions.editData && 'แก้',
                                u.permissions.deleteData && 'ลบ',
                              ]
                                .filter(Boolean)
                                .join('/') || 'อ่านอย่างเดียว'}
                            </span>
                            {u.permissions.testLineNotify && (
                              <span className="inline-flex items-center gap-1 text-emerald-300">
                                <Bell className="w-3 h-3" />
                                LINE
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right Controls: Enable/Disable + Edit + Delete */}
                      <div className="flex items-center justify-between sm:justify-end gap-2 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#2C2C2E]">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-[11px] font-medium inline-flex items-center gap-1 ${
                              u.isEnabled ? 'text-emerald-300' : 'text-rose-400'
                            }`}
                          >
                            {u.isEnabled ? (
                              <UserCheck className="w-3.5 h-3.5" />
                            ) : (
                              <UserX className="w-3.5 h-3.5" />
                            )}
                            <span>{u.isEnabled ? 'เปิดใช้งาน' : 'ปิดใช้งาน'}</span>
                          </span>
                          {canEdit && (
                            <ToggleSwitch
                              checked={u.isEnabled}
                              disabled={Boolean(busyId) || isSelf}
                              onChange={() => void handleQuickToggleEnabled(u)}
                              ariaLabel={`เปิดหรือปิดใช้งาน ${u.username}`}
                            />
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {canEdit && (
                            <button
                              type="button"
                              onClick={() => openEditForm(u)}
                              className="h-8 px-2.5 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-[#48484A] text-xs text-[#D1D1D6] hover:text-[#F5F5F7] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>สิทธิ์ / แก้ไข</span>
                            </button>
                          )}
                          {canDelete && !isSelf && (
                            confirmDeleteId === u.id ? (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleConfirmDelete(u.id)}
                                className="h-8 px-2.5 rounded-md bg-rose-500/20 border border-rose-400/50 text-xs font-semibold text-rose-200 cursor-pointer"
                              >
                                ยืนยันลบ
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(u.id)}
                                className="h-8 w-8 rounded-md bg-[#1C1C1E] border border-[#2C2C2E] hover:border-rose-500/45 text-[#98989D] hover:text-rose-400 inline-flex items-center justify-center cursor-pointer"
                                aria-label={`ลบ ${u.username}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Create / Edit User Form */
        <form onSubmit={handleSubmitForm} className="p-5 sm:p-6 space-y-4">
          <button
            type="button"
            onClick={() => {
              setView('list');
              setError('');
            }}
            className="text-xs text-[#98989D] hover:text-[#F5F5F7] inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>กลับไปรายชื่อผู้ใช้</span>
          </button>

          {/* Basic Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1">
                ชื่อผู้ใช้ (Username) {view === 'create' && <span className="text-rose-400">*</span>}
              </label>
              <input
                type="text"
                value={username}
                disabled={view === 'edit'}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="เช่น staff01 หรือ john.doe"
                className="w-full h-10 sm:h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7] disabled:opacity-60"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1">
                ชื่อที่แสดง (Display Name)
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="เช่น นัท / ฟ้า / แม่"
                className="w-full h-10 sm:h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#A1A1A6] mb-1">
                {view === 'create' ? 'รหัสผ่านเริ่มต้น (อย่างน้อย 8 ตัวอักษร)' : 'รีเซ็ตรหัสผ่านใหม่ (เว้นว่างหากไม่เปลี่ยน)'}
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="••••••••"
                className="w-full h-10 sm:h-9 px-3 rounded-md bg-[#121212] border border-[#2C2C2E] focus:border-blue-400/60 focus:outline-none text-sm text-[#F5F5F7]"
              />
              <PasswordStrengthMeter password={password} />
            </div>

            <div className="flex items-end gap-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-[#A1A1A6] mb-1">บทบาท (Role)</label>
                <div className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#121212] border border-[#2C2C2E]">
                  {(['user', 'admin'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setRole(r);
                        if (r === 'admin') setPermissions({ ...FULL_ADMIN_PERMISSIONS });
                      }}
                      className={`h-8 rounded-sm text-xs font-medium cursor-pointer transition-colors ${
                        role === r
                          ? 'bg-[#1E3A8A] text-[#F5F5F7]'
                          : 'text-[#8E8E93] hover:text-[#F5F5F7]'
                      }`}
                    >
                      {r === 'admin' ? 'Admin' : 'User'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col items-center gap-1 pb-1">
                <span className="text-[11px] text-[#A1A1A6]">เปิดใช้งาน</span>
                <ToggleSwitch
                  checked={isEnabled}
                  onChange={setIsEnabled}
                  ariaLabel="สถานะเปิดใช้งานบัญชี"
                />
              </div>
            </div>
          </div>

          {view === 'edit' && editingUser?.totpEnabled && (
            <label className="flex items-center gap-2.5 p-2.5 rounded-md bg-amber-500/10 border border-amber-400/25 text-xs text-amber-200 cursor-pointer">
              <input
                type="checkbox"
                checked={resetMfa}
                onChange={(e) => setResetMfa(e.target.checked)}
                className="rounded border-amber-400/40"
              />
              <span>รีเซ็ต MFA ของผู้ใช้นี้ (ล้าง TOTP เดิมเพื่อให้ตั้งค่าใหม่หรือข้ามได้)</span>
            </label>
          )}

          {/* Granular On/Off Permissions Matrix */}
          <div className="space-y-3 pt-2 border-t border-[#2C2C2E]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#F5F5F7] inline-flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-blue-300" />
                <span>กำหนดสิทธิ์การใช้งาน (On / Off)</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setPermissions({ ...FULL_ADMIN_PERMISSIONS })}
                  className="px-2 py-1 rounded-sm bg-[#121212] border border-[#2C2C2E] hover:border-blue-400/40 text-[#D1D1D6] cursor-pointer"
                >
                  เปิดทั้งหมด
                </button>
                <button
                  type="button"
                  onClick={() => setPermissions({ ...DEFAULT_USER_PERMISSIONS })}
                  className="px-2 py-1 rounded-sm bg-[#121212] border border-[#2C2C2E] hover:border-emerald-400/40 text-[#D1D1D6] cursor-pointer"
                >
                  ผู้ใช้ทั่วไป
                </button>
                <button
                  type="button"
                  onClick={() => setPermissions({ ...VIEW_ONLY_PERMISSIONS })}
                  className="px-2 py-1 rounded-sm bg-[#121212] border border-[#2C2C2E] hover:border-amber-400/40 text-[#D1D1D6] cursor-pointer"
                >
                  ดูอย่างเดียว
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PERMISSION_GROUPS.map((group) => (
                <div
                  key={group.title}
                  className="p-3 rounded-lg bg-[#121212] border border-[#2C2C2E] space-y-2"
                >
                  <p className="text-[11px] font-semibold text-[#A1A1A6]">{group.title}</p>
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div
                        key={item.key}
                        className="flex items-center justify-between gap-2 text-xs"
                      >
                        <span className="text-[#F5F5F7]">{item.label}</span>
                        <ToggleSwitch
                          checked={permissions[item.key]}
                          onChange={(next) =>
                            setPermissions((prev) => ({ ...prev, [item.key]: next }))
                          }
                          ariaLabel={item.label}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-md bg-rose-500/10 border border-rose-500/25 text-xs text-rose-400">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2C2C2E]">
            <button
              type="button"
              onClick={() => setView('list')}
              className="h-9 px-3.5 rounded-md bg-[#121212] border border-[#2C2C2E] text-xs text-[#A1A1A6] hover:text-[#F5F5F7] cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-9 px-4 rounded-md bg-[#1E3A8A] hover:bg-[#2547A8] disabled:opacity-50 text-[#F5F5F7] border border-blue-400/35 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : view === 'create' ? (
                <Users className="w-3.5 h-3.5" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5" />
              )}
              <span>
                {submitting
                  ? 'กำลังบันทึก...'
                  : view === 'create'
                    ? 'สร้างผู้ใช้'
                    : 'บันทึกการแก้ไข'}
              </span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
