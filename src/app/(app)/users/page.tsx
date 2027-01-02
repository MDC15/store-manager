'use client';

import * as React from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  KeyRound,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { apiFetch, getErrorMessage } from '@/lib/client-api';
import { formatVnDateTime } from '@/lib/timezone';
import type { UserDto } from '@/server/types';
import { ConfirmActionDialog } from '@/components/confirm-action-dialog';
import { EmptyState, PageHeader } from '@/components/empty-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export default function UsersPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [users, setUsers] = React.useState<UserDto[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState('');
  const [createOpen, setCreateOpen] = React.useState(false);
  const [toggleTarget, setToggleTarget] = React.useState<UserDto | null>(null);
  const [resetTarget, setResetTarget] = React.useState<UserDto | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ items: UserDto[] }>('/api/users');
      setUsers(res.items);
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể tải danh sách nhân viên');
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (isAdmin) void load();
    else setLoading(false);
  }, [isAdmin, load]);

  if (!isAdmin) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Không có quyền truy cập"
        description="Chức năng quản lý nhân viên chỉ dành cho tài khoản quản trị."
      />
    );
  }

  const handleToggle = async () => {
    if (!toggleTarget) return;
    try {
      await apiFetch(`/api/users/${toggleTarget.id}/active`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !toggleTarget.isActive }),
      });
      toast.success(
        toggleTarget.isActive
          ? `Đã vô hiệu hóa tài khoản ${toggleTarget.username}`
          : `Đã kích hoạt tài khoản ${toggleTarget.username}`
      );
      await load();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Không thể cập nhật tài khoản'));
      throw err;
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Nhân viên"
        description="Quản lý tài khoản đăng nhập và phân quyền quản trị / nhân viên"
        actions={
          <Button size="sm" onClick={() => setCreateOpen(true)}>
            <Plus className="size-4" /> Thêm nhân viên
          </Button>
        }
      />

      {loading ? (
        <Card className="py-0">
          <CardContent className="space-y-3 px-0 py-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-4 px-5">
                <Skeleton className="h-10 w-44" />
                <Skeleton className="h-9 flex-1" />
                <Skeleton className="h-9 w-24" />
              </div>
            ))}
          </CardContent>
        </Card>
      ) : error && users.length === 0 ? (
        <EmptyState
          icon={AlertTriangle}
          title="Không thể tải danh sách nhân viên"
          description={error}
          action={
            <Button onClick={() => void load()}>
              <RotateCcw className="size-4" /> Thử lại
            </Button>
          }
        />
      ) : users.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Chưa có nhân viên nào"
          description="Thêm tài khoản nhân viên để họ có thể tạo đơn và xem báo cáo."
          action={
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> Thêm nhân viên
            </Button>
          }
        />
      ) : (
        <Card className="gap-0 overflow-hidden py-0">
          <CardContent className="px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-5">Nhân viên</TableHead>
                  <TableHead>Tên đăng nhập</TableHead>
                  <TableHead>Vai trò</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead>Ngày tạo</TableHead>
                  <TableHead className="pr-5 text-right">Thao tác</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((u) => {
                  const isSelf = user?.id === u.id;
                  return (
                    <TableRow key={u.id} className={!u.isActive ? 'opacity-60' : undefined}>
                      <TableCell className="pl-5">
                        <div className="flex items-center gap-3">
                          <div className="flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-600">
                            {u.role === 'admin' ? (
                              <ShieldCheck className="size-4" />
                            ) : (
                              <Users className="size-4" />
                            )}
                          </div>
                          <div>
                            <p className="font-medium text-slate-900">
                              {u.name}
                              {isSelf ? (
                                <span className="ml-2 text-xs font-normal text-slate-400">
                                  (Bạn)
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell className="font-mono text-xs text-slate-600">
                        {u.username}
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.role === 'admin' ? 'default' : 'secondary'}>
                          {u.role === 'admin' ? 'Quản trị' : 'Nhân viên'}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={u.isActive ? 'payment-paid' : 'status-cancelled'}>
                          {u.isActive ? 'Đang hoạt động' : 'Đã vô hiệu hóa'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs text-slate-500">
                        {formatVnDateTime(u.createdAt)}
                      </TableCell>
                      <TableCell className="pr-5">
                        <div className="flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setResetTarget(u)}
                          >
                            <KeyRound className="size-3.5" /> Đặt lại mật khẩu
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isSelf}
                            onClick={() => setToggleTarget(u)}
                          >
                            {u.isActive ? (
                              <>
                                <UserX className="size-3.5" /> Vô hiệu hóa
                              </>
                            ) : (
                              <>
                                <UserCheck className="size-3.5" /> Kích hoạt
                              </>
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <CreateUserDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => {
          setCreateOpen(false);
          void load();
        }}
      />
      <ResetPasswordDialog
        user={resetTarget}
        onClose={() => setResetTarget(null)}
      />
      <ConfirmActionDialog
        open={!!toggleTarget}
        onOpenChange={(open) => {
          if (!open) setToggleTarget(null);
        }}
        title={
          toggleTarget?.isActive
            ? `Vô hiệu hóa tài khoản ${toggleTarget?.username}?`
            : `Kích hoạt tài khoản ${toggleTarget?.username}?`
        }
        description={
          toggleTarget?.isActive
            ? 'Người dùng sẽ bị đăng xuất và không thể đăng nhập cho đến khi được kích hoạt lại.'
            : 'Người dùng sẽ có thể đăng nhập lại bằng mật khẩu hiện tại.'
        }
        confirmLabel={toggleTarget?.isActive ? 'Vô hiệu hóa' : 'Kích hoạt'}
        destructive={!!toggleTarget?.isActive}
        onConfirm={handleToggle}
      />
    </div>
  );
}

function CreateUserDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  const [name, setName] = React.useState('');
  const [username, setUsername] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [role, setRole] = React.useState<'staff' | 'admin'>('staff');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (open) {
      setName('');
      setUsername('');
      setPassword('');
      setRole('staff');
      setError('');
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!name.trim()) return setError('Vui lòng nhập họ tên');
    if (!/^[a-zA-Z0-9._-]{3,50}$/.test(username.trim())) {
      return setError('Tên đăng nhập 3-50 ký tự, chỉ gồm chữ, số, dấu chấm, gạch dưới, gạch nối');
    }
    if (password.length < 6) return setError('Mật khẩu tối thiểu 6 ký tự');
    setSubmitting(true);
    try {
      await apiFetch('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          username: username.trim(),
          password,
          role,
        }),
      });
      toast.success(`Đã tạo tài khoản ${username.trim()}`);
      onCreated();
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể tạo tài khoản');
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !submitting && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Thêm nhân viên</DialogTitle>
          <DialogDescription>Tạo tài khoản đăng nhập mới cho nhân viên hoặc quản trị viên.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="new-user-name">Họ tên *</Label>
            <Input
              id="new-user-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="VD: Nguyễn Văn A"
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-user-username">Tên đăng nhập *</Label>
            <Input
              id="new-user-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="VD: nhanvien2"
              autoComplete="off"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="new-user-password">Mật khẩu *</Label>
            <Input
              id="new-user-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              autoComplete="new-password"
            />
          </div>
          <div className="space-y-2">
            <Label>Vai trò *</Label>
            <Select value={role} onValueChange={(v) => setRole(v as 'staff' | 'admin')}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="staff">Nhân viên - tạo đơn, xem kho và báo cáo</SelectItem>
                <SelectItem value="admin">Quản trị - toàn quyền</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Đang tạo...' : 'Tạo tài khoản'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({
  user,
  onClose,
}: {
  user: UserDto | null;
  onClose: () => void;
}) {
  const [password, setPassword] = React.useState('');
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState('');

  React.useEffect(() => {
    if (user) {
      setPassword('');
      setError('');
    }
  }, [user]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (password.length < 6) {
      setError('Mật khẩu mới tối thiểu 6 ký tự');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      await apiFetch(`/api/users/${user.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      toast.success(`Đã đặt lại mật khẩu cho ${user.username}`);
      onClose();
    } catch (err) {
      const message = getErrorMessage(err, 'Không thể đặt lại mật khẩu');
      setError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && !submitting && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Đặt lại mật khẩu</DialogTitle>
          <DialogDescription>
            {user ? `Tài khoản ${user.username} (${user.name})` : ''}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="reset-password">Mật khẩu mới *</Label>
            <Input
              id="reset-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Tối thiểu 6 ký tự"
              autoComplete="new-password"
            />
          </div>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Đang lưu...' : 'Đặt lại mật khẩu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
