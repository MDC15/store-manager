import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { KeyRound, Plus, UserCheck, UserX } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { apiRequest, ApiError } from '../lib/api';
import { getRoleLabel } from '../lib/format';
import { formatVnDateTime } from '../lib/timezone';
import type { UserDto } from '../server/types';

export function UsersPage() {
  const { user: currentUser } = useAuth();
  const { showSuccess, showError } = useToast();
  const [users, setUsers] = useState<UserDto[]>([]);
  const [loading, setLoading] = useState(true);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'staff' | 'admin'>('staff');
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [resetTarget, setResetTarget] = useState<UserDto | null>(null);
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetError, setResetError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ items: UserDto[] }>('/api/users');
      setUsers(res.items);
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không tải được danh sách tài khoản');
    } finally {
      setLoading(false);
    }
  }, [showError]);

  useEffect(() => {
    void load();
  }, [load]);

  if (currentUser?.role !== 'admin') {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-8 text-center">
        <p className="text-base font-semibold text-slate-900">Không có quyền truy cập</p>
        <p className="mt-1 text-sm text-slate-500">
          Trang này chỉ dành cho tài khoản quản trị.
        </p>
      </div>
    );
  }

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!newName.trim() || !newUsername.trim() || newPassword.length < 6) {
      setFormError('Vui lòng nhập họ tên, tên đăng nhập và mật khẩu tối thiểu 6 ký tự');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newName.trim(),
          username: newUsername.trim(),
          password: newPassword,
          role: newRole,
        }),
      });
      showSuccess(`Đã tạo tài khoản "${newUsername.trim()}"`);
      setCreateOpen(false);
      setNewName('');
      setNewUsername('');
      setNewPassword('');
      setNewRole('staff');
      await load();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Không thể tạo tài khoản');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleActive = async (target: UserDto) => {
    try {
      await apiRequest(`/api/users/${target.id}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !target.isActive }),
      });
      showSuccess(
        target.isActive
          ? `Đã vô hiệu hóa tài khoản ${target.username}`
          : `Đã kích hoạt lại tài khoản ${target.username}`
      );
      await load();
    } catch (err) {
      showError(err instanceof ApiError ? err.message : 'Không cập nhật được trạng thái');
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetError('');
    if (resetPasswordVal.length < 6) {
      setResetError('Mật khẩu mới tối thiểu 6 ký tự');
      return;
    }
    setSubmitting(true);
    try {
      await apiRequest(`/api/users/${resetTarget.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: resetPasswordVal }),
      });
      showSuccess(`Đã đặt lại mật khẩu cho ${resetTarget.username}`);
      setResetTarget(null);
      setResetPasswordVal('');
    } catch (err) {
      setResetError(err instanceof ApiError ? err.message : 'Không đặt lại được mật khẩu');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Quản lý tài khoản
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Tạo tài khoản nhân viên, khóa/mở khóa và đặt lại mật khẩu.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setFormError('');
            setCreateOpen(true);
          }}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          <span>Tạo tài khoản</span>
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500">Đang tải...</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-5 py-3">Họ tên</th>
                  <th className="px-4 py-3">Tên đăng nhập</th>
                  <th className="px-4 py-3">Vai trò</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3">Ngày tạo</th>
                  <th className="px-5 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5 font-medium text-slate-900">{u.name}</td>
                    <td className="px-4 py-3.5 font-data text-slate-700">{u.username}</td>
                    <td className="px-4 py-3.5 text-slate-700">{getRoleLabel(u.role)}</td>
                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-xs font-medium ${
                          u.isActive
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                            : 'border-red-200 bg-red-50 text-red-700'
                        }`}
                      >
                        {u.isActive ? 'Đang hoạt động' : 'Đã khóa'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 font-data text-xs text-slate-500 whitespace-nowrap">
                      {formatVnDateTime(u.createdAt)}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(u);
                            setResetPasswordVal('');
                            setResetError('');
                          }}
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap"
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Đặt lại MK</span>
                        </button>
                        {u.id !== currentUser.id && (
                          <button
                            type="button"
                            onClick={() => void handleToggleActive(u)}
                            className={`inline-flex min-h-[36px] items-center gap-1 rounded-lg border px-2.5 text-xs font-medium whitespace-nowrap ${
                              u.isActive
                                ? 'border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
                                : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                            }`}
                          >
                            {u.isActive ? (
                              <>
                                <UserX className="h-3.5 w-3.5" />
                                <span>Khóa</span>
                              </>
                            ) : (
                              <>
                                <UserCheck className="h-3.5 w-3.5" />
                                <span>Mở khóa</span>
                              </>
                            )}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create User Modal */}
      <Modal
        open={createOpen}
        title="Tạo tài khoản nhân viên"
        onClose={() => setCreateOpen(false)}
      >
        <form onSubmit={handleCreate} className="space-y-4">
          {formError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {formError}
            </div>
          )}
          <div>
            <label htmlFor="u-name" className="mb-1.5 block text-sm font-medium text-slate-700">
              Họ và tên
            </label>
            <input
              id="u-name"
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="u-username" className="mb-1.5 block text-sm font-medium text-slate-700">
              Tên đăng nhập
            </label>
            <input
              id="u-username"
              type="text"
              value={newUsername}
              onChange={(e) => setNewUsername(e.target.value)}
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 font-data text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="u-pass" className="mb-1.5 block text-sm font-medium text-slate-700">
              Mật khẩu (tối thiểu 6 ký tự)
            </label>
            <input
              id="u-pass"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="u-role" className="mb-1.5 block text-sm font-medium text-slate-700">
              Vai trò
            </label>
            <select
              id="u-role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as 'staff' | 'admin')}
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-teal-600 focus:outline-none"
            >
              <option value="staff">Nhân viên</option>
              <option value="admin">Quản trị</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? 'Đang tạo...' : 'Tạo tài khoản'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Reset password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        title={`Đặt lại mật khẩu — ${resetTarget?.username ?? ''}`}
        onClose={() => setResetTarget(null)}
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          {resetError && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {resetError}
            </div>
          )}
          <div>
            <label htmlFor="reset-pass" className="mb-1.5 block text-sm font-medium text-slate-700">
              Mật khẩu mới (tối thiểu 6 ký tự)
            </label>
            <input
              id="reset-pass"
              type="password"
              value={resetPasswordVal}
              onChange={(e) => setResetPasswordVal(e.target.value)}
              className="block min-h-[44px] w-full rounded-lg border border-slate-300 px-3.5 text-sm focus:border-teal-600 focus:outline-none"
              autoFocus
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="min-h-[42px] rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="min-h-[42px] rounded-lg bg-teal-700 px-5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {submitting ? 'Đang lưu...' : 'Lưu mật khẩu mới'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
