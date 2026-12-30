'use client';

import React, { useMemo, useState } from 'react';
import { AccountStatus, Role, UserDto } from '@unideliver/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  Select,
  SkeletonRows,
  Table,
  Td,
  TextInput,
} from '../../../src/components/ui';
import { useAdminAuth } from '../../../src/context/AdminAuthContext';
import { usersApi } from '../../../src/features/users/api';
import { useAdminQuery } from '../../../src/hooks/useAdminQuery';

export default function AdminCustomersPage() {
  const { token } = useAdminAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const query = useAdminQuery(
    `users:customer:${statusFilter}`,
    t =>
      usersApi.list(t, {
        role: Role.CUSTOMER,
        status: (statusFilter || undefined) as AccountStatus | undefined,
      }),
  );

  const customers = useMemo(() => {
    const items = query.data?.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      u =>
        u.name.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        (u.email ?? '').toLowerCase().includes(q) ||
        (u.dropOffPoint ?? '').toLowerCase().includes(q),
    );
  }, [query.data, search]);

  const handleToggleStatus = async (user: UserDto) => {
    setActionError(null);
    setBusyId(user.id);
    try {
      const next = user.status === AccountStatus.ACTIVE ? AccountStatus.SUSPENDED : AccountStatus.ACTIVE;
      await usersApi.updateStatus(token, user.id, next);
      query.reload();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to update customer status');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Customers" subtitle="View registered student & campus customer accounts and manage access.">
        <Button onClick={query.reload}>↻ Refresh</Button>
      </PageHeader>

      {query.error && <ErrorState error={query.error} onRetry={query.reload} what="customers" />}
      {actionError && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-danger-container text-on-danger-container text-label">
          {actionError}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <TextInput
            placeholder="Search name, email, phone, or drop-off…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-72"
          />
          <Select
            label="Status"
            value={statusFilter}
            onChange={setStatusFilter}
            options={[
              { value: '', label: 'All' },
              { value: AccountStatus.ACTIVE, label: 'Active' },
              { value: AccountStatus.SUSPENDED, label: 'Suspended' },
            ]}
          />
          <span className="ml-auto text-label text-outline">{customers.length} customer(s)</span>
        </div>

        {query.loading && !query.data ? (
          <SkeletonRows rows={5} />
        ) : customers.length === 0 ? (
          <EmptyState>No customer accounts found yet.</EmptyState>
        ) : (
          <Table head={['Name', 'Phone', 'Email', 'Drop-off Point', 'Status', 'Actions']}>
            {customers.map(customer => {
              const isActive = customer.status === AccountStatus.ACTIVE;
              return (
                <tr key={customer.id} className="hover:bg-surface-low">
                  <Td className="font-semibold text-ink">{customer.name || 'Incomplete profile'}</Td>
                  <Td className="tabular-nums">{customer.phone}</Td>
                  <Td className="text-ink-soft">{customer.email || '–'}</Td>
                  <Td>{customer.dropOffPoint || '–'}</Td>
                  <Td>
                    <Badge tone={isActive ? 'green' : 'red'}>{customer.status}</Badge>
                  </Td>
                  <Td>
                    <Button
                      variant={isActive ? 'danger' : 'secondary'}
                      disabled={busyId === customer.id}
                      onClick={() => handleToggleStatus(customer)}
                    >
                      {busyId === customer.id ? 'Updating…' : isActive ? 'Suspend' : 'Activate'}
                    </Button>
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>
    </div>
  );
}
