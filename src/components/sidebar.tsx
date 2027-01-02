'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Boxes,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  ReceiptText,
  Store,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/auth-context';
import { getRoleLabel } from '@/lib/format';
import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { AuthUser } from '@/server/types';

interface NavItem {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  adminOnly?: boolean;
  primary?: boolean;
  isActive: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: '/',
    label: 'Tổng quan',
    icon: LayoutDashboard,
    isActive: (p) => p === '/',
  },
  {
    href: '/orders/new',
    label: 'Tạo đơn hàng',
    icon: PlusCircle,
    primary: true,
    isActive: (p) => p === '/orders/new',
  },
  {
    href: '/orders',
    label: 'Đơn hàng',
    icon: ReceiptText,
    isActive: (p) => p === '/orders' || (p.startsWith('/orders/') && !p.startsWith('/orders/new')),
  },
  {
    href: '/inventory',
    label: 'Tồn kho',
    icon: Boxes,
    isActive: (p) => p.startsWith('/inventory'),
  },
  {
    href: '/reports',
    label: 'Báo cáo',
    icon: BarChart3,
    isActive: (p) => p.startsWith('/reports'),
  },
  {
    href: '/users',
    label: 'Nhân viên',
    icon: Users,
    adminOnly: true,
    isActive: (p) => p.startsWith('/users'),
  },
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function SidebarBody({
  user,
  onNavigate,
  onLogout,
}: {
  user: AuthUser;
  onNavigate?: () => void;
  onLogout: () => void;
}) {
  const pathname = usePathname() || '/';
  const items = NAV_ITEMS.filter((item) => !item.adminOnly || user.role === 'admin');

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border px-5">
        <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-white">
          <Store className="size-4" />
        </div>
        <span className="text-[15px] leading-tight font-bold tracking-tight">
          Quản Lý Cửa Hàng
        </span>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Menu chính">
        <p className="mb-2 px-3 text-[11px] font-semibold tracking-wider text-sidebar-muted uppercase">
          Điều hướng
        </p>
        <div className="flex flex-col gap-1">
          {items.map((item, index) => {
            const Icon = item.icon;
            const active = item.isActive(pathname);
            if (item.primary) {
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'mt-1 mb-2 flex min-h-12 items-center gap-3 rounded-lg bg-primary px-3.5 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-teal-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50',
                    active && 'ring-2 ring-white/70'
                  )}
                >
                  <Icon className="size-5 shrink-0" />
                  <span className="flex-1">{item.label}</span>
                  <span className="rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-medium">
                    {index + 1}
                  </span>
                </Link>
              );
            }
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-white/10 text-white'
                    : 'text-sidebar-muted hover:bg-white/5 hover:text-white'
                )}
              >
                <Icon className="size-[18px] shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      <Separator className="bg-sidebar-border" />
      <div className="p-4">
        <div className="mb-3 flex items-center gap-3">
          <Avatar className="size-9 border border-white/10">
            <AvatarFallback className="bg-teal-800 text-white">
              {initials(user.name)}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{user.name}</p>
            <p className="truncate text-xs text-sidebar-muted">
              {user.username} · {getRoleLabel(user.role)}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          onClick={onLogout}
          className="w-full border-white/15 bg-white/5 text-slate-100 hover:bg-white/10 hover:text-white"
        >
          <LogOut className="size-4" />
          Đăng xuất
        </Button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    if (!loading && !user) {
      router.replace('/login');
    }
  }, [loading, user, router]);

  const handleLogout = async () => {
    await logout();
    router.replace('/login');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-slate-500">
        Đang kiểm tra đăng nhập...
      </div>
    );
  }
  if (!user) return null;

  return (
    <div className="min-h-screen bg-background lg:flex">
      <aside className="sticky top-0 hidden h-screen w-[260px] shrink-0 border-r border-sidebar-border lg:flex lg:flex-col">
        <SidebarBody user={user} onLogout={handleLogout} />
      </aside>

      <div className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-white px-4 lg:hidden">
        <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Mở menu điều hướng">
              <Menu className="size-5" />
            </Button>
          </SheetTrigger>
          <SheetContent
            side="left"
            showCloseButton={false}
            className="w-[280px] max-w-[85vw] border-r border-sidebar-border bg-sidebar p-0 text-sidebar-foreground"
          >
            <SheetTitle className="sr-only">Menu điều hướng</SheetTitle>
            <div className="absolute top-4 right-3 z-10">
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setMobileOpen(false)}
                aria-label="Đóng menu"
                className="text-slate-300 hover:bg-white/10 hover:text-white"
              >
                <X className="size-4" />
              </Button>
            </div>
            <SidebarBody
              user={user}
              onNavigate={() => setMobileOpen(false)}
              onLogout={handleLogout}
            />
          </SheetContent>
        </Sheet>
        <span className="text-sm font-bold text-slate-900">Quản Lý Cửa Hàng</span>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleLogout}
              aria-label="Đăng xuất"
            >
              <LogOut className="size-5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Đăng xuất</TooltipContent>
        </Tooltip>
      </div>

      <main className="min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
