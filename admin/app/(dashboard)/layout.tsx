'use client';

import React, { Suspense, useEffect } from 'react';
import { useAdminAuth } from '../../src/context/AdminAuthContext';
import { Role } from '@unideliver/shared';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { AdminRealtimeProvider, useAdminRealtime } from '../../src/context/AdminRealtimeContext';
import { Icon } from '../../src/components/icons';
import { Avatar } from '../../src/components/ui';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { adminUser, token, isLoading, logout } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (!adminUser || adminUser.role !== Role.ADMIN) {
        router.replace('/login');
      }
    }
  }, [adminUser, isLoading, router]);

  if (isLoading || !adminUser || adminUser.role !== Role.ADMIN) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <span className="w-8 h-8 border-4 border-brand/20 border-t-brand rounded-full animate-spin" />
          <p className="text-ink-soft text-sm font-medium">Verifying admin credentials...</p>
        </div>
      </div>
    );
  }

  return (
    <AdminRealtimeProvider token={token} role={adminUser.role}>
      <DashboardShell adminUser={adminUser} logout={logout}>
        {children}
      </DashboardShell>
    </AdminRealtimeProvider>
  );
}

function DashboardShell({
  adminUser,
  logout,
  children,
}: {
  adminUser: NonNullable<ReturnType<typeof useAdminAuth>['adminUser']>;
  logout: ReturnType<typeof useAdminAuth>['logout'];
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex bg-surface text-ink">
      {/* Sidebar */}
      <aside className="w-64 bg-surface-low flex flex-col justify-between py-6 px-4 fixed h-full z-20 overflow-y-auto">
        <div className="space-y-6">
          <div className="px-2 flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center">
              <Icon name="truck" className="w-6 h-6" />
            </span>
            <div>
              <h1 className="font-bold text-[17px] leading-tight text-primary">Uni Deliver</h1>
              <p className="text-[11px] uppercase font-semibold tracking-wider text-ink-soft">Operations Hub</p>
            </div>
          </div>

          {/* usePathname suspends on dynamic routes (cacheComponents), so the links sit in Suspense. */}
          <Suspense fallback={<NavLinks pathname={null} />}>
            <ActiveNavLinks />
          </Suspense>
        </div>

        {/* Signed-in admin and logout */}
        <div className="mt-6 p-3 bg-surface-container rounded-2xl space-y-3">
          <div className="flex items-center gap-3">
            <Avatar name={adminUser.name || 'Administrator'} />
            <div className="overflow-hidden">
              <p className="text-label font-bold text-ink truncate">{adminUser.name || 'Administrator'}</p>
              <p className="text-xs text-ink-soft truncate">{adminUser.email || adminUser.phone}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={logout}
            className="w-full py-2 px-3 rounded-full bg-card hover:bg-danger-container hover:text-on-danger-container text-ink-soft text-label font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Icon name="logout" className="w-4 h-4" /> Sign out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 ml-64 p-8 overflow-y-auto">
        <RealtimeStatus />
        <Suspense fallback={<span className="block w-6 h-6 border-4 border-orange-500/20 border-t-orange-500 rounded-full animate-spin" />}>
          {children}
        </Suspense>
      </main>
    </div>
  );
}

function RealtimeStatus() {
  const { connectionStatus } = useAdminRealtime();
  if (connectionStatus === 'connected') return null;

  return (
    <div role="status" className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
      Live order updates are {connectionStatus === 'connecting' ? 'connecting' : 'disconnected'}; use the page refresh controls if needed.
    </div>
  );
}

const navItems = [
  { label: 'Overview', href: '/', icon: 'dashboard' },
  { label: 'Orders', href: '/orders', icon: 'orders' },
  { label: 'Restaurants', href: '/restaurants', icon: 'store' },
  { label: 'Riders', href: '/riders', icon: 'bike' },
  { label: 'Customers', href: '/customers', icon: 'users' },
  { label: 'Settings & Fees', href: '/settings', icon: 'settings' },
  { label: 'Reports', href: '/reports', icon: 'chart' },
  { label: 'Feedback', href: '/feedback', icon: 'chat' },
] as const;

function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

function NavLinks({ pathname }: { pathname: string | null }) {
  return (
    <nav className="space-y-1">
      {navItems.map((item) => {
        const isActive = pathname !== null && (item.href === '/' ? pathname === '/' : pathname.startsWith(item.href));
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={isActive ? 'page' : undefined}
            className={`flex items-center gap-3 px-4 py-3 rounded-xl text-label font-semibold transition-colors ${
              isActive
                ? 'bg-brand text-white'
                : 'text-ink-soft hover:text-ink hover:bg-surface-container'
            }`}
          >
            <Icon name={item.icon} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
