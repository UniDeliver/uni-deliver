'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAdminAuth } from '../src/context/AdminAuthContext';
import { Role } from '@unideliver/shared';
import AdminOverviewPage from './(dashboard)/page';
import DashboardLayout from './(dashboard)/layout';

export default function AdminRootRedirect() {
  const { adminUser, isLoading } = useAdminAuth();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (adminUser && adminUser.role === Role.ADMIN) {
        // Already on dashboard group
      } else {
        router.replace('/login');
      }
    }
  }, [adminUser, isLoading, router]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center">
        <span className="w-8 h-8 border-4 border-brand/20 border-t-brand rounded-full animate-spin" />
      </div>
    );
  }

  if (adminUser && adminUser.role === Role.ADMIN) {
    return (
      <DashboardLayout>
        <AdminOverviewPage />
      </DashboardLayout>
    );
  }

  return null;
}
