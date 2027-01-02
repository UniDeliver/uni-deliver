'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useAdminAuth } from '../../src/context/AdminAuthContext';
import { Role } from '@unideliver/shared';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { AdminRealtimeProvider, useAdminRealtime } from '../../src/context/AdminRealtimeContext';
import { Icon } from '../../src/components/icons';
import { LiveAlerts } from '../../src/components/LiveAlerts';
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
    <DashboardShell adminUser={adminUser} token={token} logout={logout}>
      {children}
    </DashboardShell>
  );
}

function DashboardShell({
  adminUser,
  token,
  logout,
  children,
}: {
  adminUser: NonNullable<ReturnType<typeof useAdminAuth>['adminUser']>;
  token: string | null;
  logout: ReturnType<typeof useAdminAuth>['logout'];
  children: React.ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [menuOpen]);

  return (
    <div className="min-h-screen flex bg-surface text-ink">
      {menuOpen && (
        <button
          type="button"
          aria-label="Close navigation menu"
          className="fixed inset-0 z-20 bg-primary/40 lg:hidden"
          onClick={() => setMenuOpen(false)}
        />
      )}
      <aside
        id="admin-navigation"
        className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col justify-between overflow-y-auto bg-surface-low px-4 py-6 transition-transform lg:visible lg:translate-x-0 ${
          menuOpen ? 'visible translate-x-0' : 'invisible -translate-x-full'
        }`}
      >
        <div className="space-y-6">
          <div className="px-2 flex items-center gap-3">
            <span className="w-10 h-10 rounded-xl bg-brand text-white flex items-center justify-center">
              <Icon name="truck" className="w-6 h-6" />
            </span>
            <div>
              <h1 className="font-bold text-[17px] leading-tight text-primary">Uni Deliver</h1>
              <p className="text-[11px] uppercase font-semibold tracking-wider text-ink-soft">Operations Hub</p>
            </div>
            <button
              type="button"
              aria-label="Close navigation menu"
              className="ml-auto rounded-lg p-2 text-ink-soft hover:bg-surface-container lg:hidden"
              onClick={() => setMenuOpen(false)}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>

          {/* usePathname suspends on dynamic routes (cacheComponents), so the links sit in Suspense. */}
          <Suspense fallback={<NavLinks pathname={null} />}>
            <ActiveNavLinks onNavigate={() => setMenuOpen(false)} />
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
      <main className="min-w-0 flex-1 p-4 sm:p-6 lg:ml-64 lg:p-8">
        <div className="mb-4 flex items-center justify-between lg:hidden">
          <div className="flex items-center gap-2 font-bold text-primary">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
              <Icon name="truck" className="h-5 w-5" />
            </span>
            Uni Deliver
          </div>
          <button
            type="button"
            aria-controls="admin-navigation"
            aria-expanded={menuOpen}
            className="rounded-full bg-card px-4 py-2 text-label font-semibold text-ink shadow-card"
            onClick={() => setMenuOpen(true)}
          >
            Menu
          </button>
        </div>
        <Suspense fallback={<span className="block w-6 h-6 border-4 border-orange-500/20 border-t-orange-500 rounded-full animate-spin" />}>
          <DashboardRouteContent token={token} role={adminUser.role}>
            {children}
          </DashboardRouteContent>
        </Suspense>
      </main>
    </div>
  );
}

function DashboardRouteContent({
  token,
  role,
  children,
}: {
  token: string | null;
  role: Role;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  if (pathname.startsWith('/restaurants') || pathname.startsWith('/menu')) return children;

  return (
    <AdminRealtimeProvider token={token} role={role}>
      <RealtimeStatus />
      {children}
      <LiveAlerts />
    </AdminRealtimeProvider>
  );
}

function RealtimeStatus() {
  const { connectionStatus } = useAdminRealtime();
  if (connectionStatus === 'connected') return null;

  return (
    <div role="status" className="mb-4 rounded-lg border border-warn/20 bg-warn-container/60 px-4 py-2 text-xs text-warn">
      Live order updates are {connectionStatus === 'connecting' ? 'connecting' : 'disconnected'}; use the page refresh controls if needed.
    </div>
  );
}

const navItems = [
  { label: 'Overview', href: '/', icon: 'dashboard' },
  { label: 'Orders', href: '/orders', icon: 'orders' },
  { label: 'Reconciliation', href: '/reconciliation', icon: 'cash' },
  { label: 'Restaurants', href: '/restaurants', icon: 'store' },
  { label: 'Menu Management', href: '/menu', icon: 'bag' },
  { label: 'Riders', href: '/riders', icon: 'bike' },
  { label: 'Customers', href: '/customers', icon: 'users' },
  { label: 'Settings & Fees', href: '/settings', icon: 'settings' },
  { label: 'Reports', href: '/reports', icon: 'chart' },
  { label: 'Feedback', href: '/feedback', icon: 'chat' },
] as const;

function ActiveNavLinks({ onNavigate }: { onNavigate: () => void }) {
  return <NavLinks pathname={usePathname()} onNavigate={onNavigate} />;
}

function NavLinks({ pathname, onNavigate }: { pathname: string | null; onNavigate?: () => void }) {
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
            onClick={onNavigate}
          >
            <Icon name={item.icon} />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
