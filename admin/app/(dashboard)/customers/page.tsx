'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AccountStatus, Role, UserDto } from '@unideliver/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Modal,
  PageHeader,
  Pagination,
  Select,
  SkeletonRows,
  Table,
  Td,
  TextInput,
} from '../../../src/components/ui';
import { useAdminAuth } from '../../../src/context/AdminAuthContext';
import { usersApi } from '../../../src/features/users/api';
import { useAdminQuery } from '../../../src/hooks/useAdminQuery';

const PAGE_SIZE = 8;

export default function AdminCustomersPage() {
  const { token } = useAdminAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [selectedCustomer, setSelectedCustomer] = useState<UserDto | null>(null);
  const [statusTarget, setStatusTarget] = useState<UserDto | null>(null);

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

  const pageCount = Math.max(1, Math.ceil(customers.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleCustomers = customers.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    if (!actionNotice) return;
    const timer = window.setTimeout(() => setActionNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [actionNotice]);

  const handleStatusChange = async () => {
    if (!statusTarget) return;
    const user = statusTarget;
    setActionError(null);
    setActionNotice(null);
    setBusyId(user.id);
    try {
      const next = user.status === AccountStatus.ACTIVE ? AccountStatus.SUSPENDED : AccountStatus.ACTIVE;
      await usersApi.updateStatus(token, user.id, next);
      setActionNotice(`${user.name || 'Customer'} was ${next === AccountStatus.ACTIVE ? 'activated' : 'deactivated'}.`);
      setStatusTarget(null);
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
      {actionNotice && (
        <div role="status" className="rounded-xl bg-secondary-container px-4 py-3 text-label font-semibold text-on-secondary-container">
          {actionNotice}
        </div>
      )}
      {actionError && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-danger-container text-on-danger-container text-label">
          {actionError}
        </div>
      )}

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <TextInput
            placeholder="Search name, email, phone, or drop-off…"
            value={search}
            onChange={e => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="w-full sm:max-w-sm"
          />
          <Select
            label="Status"
            value={statusFilter}
            onChange={value => {
              setStatusFilter(value);
              setPage(1);
            }}
            options={[
              { value: '', label: 'All' },
              { value: AccountStatus.ACTIVE, label: 'Active' },
              { value: AccountStatus.SUSPENDED, label: 'Deactivated' },
            ]}
          />
          <span className="sm:ml-auto text-label text-outline">{customers.length} customer(s)</span>
        </div>

        {query.loading && !query.data ? (
          <SkeletonRows rows={5} />
        ) : customers.length === 0 ? (
          <EmptyState>No customer accounts found yet.</EmptyState>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {visibleCustomers.map(customer => (
                <CustomerCard
                  key={customer.id}
                  customer={customer}
                  busy={busyId === customer.id}
                  onDetails={() => setSelectedCustomer(customer)}
                  onStatus={() => {
                    setActionError(null);
                    setStatusTarget(customer);
                  }}
                />
              ))}
            </div>
            <div className="hidden md:block">
              <Table head={['Name', 'Phone', 'Email', 'Drop-off Point', 'Status', 'Actions']}>
                {visibleCustomers.map(customer => {
                  const isActive = customer.status === AccountStatus.ACTIVE;
                  return (
                    <tr key={customer.id} className="hover:bg-surface-low">
                      <Td className="font-semibold text-ink">{customer.name || 'Incomplete profile'}</Td>
                      <Td className="tabular-nums">{customer.phone}</Td>
                      <Td className="text-ink-soft">{customer.email || '–'}</Td>
                      <Td>{customer.dropOffPoint || '–'}</Td>
                      <Td><AccountStatusBadge status={customer.status} /></Td>
                      <Td>
                        <div className="flex gap-2">
                          <Button onClick={() => setSelectedCustomer(customer)}>Details</Button>
                          <Button
                            variant={isActive ? 'danger' : 'secondary'}
                            disabled={busyId === customer.id}
                            onClick={() => {
                              setActionError(null);
                              setStatusTarget(customer);
                            }}
                          >
                            {busyId === customer.id ? 'Updating…' : isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </Table>
            </div>
            <Pagination page={currentPage} limit={PAGE_SIZE} total={customers.length} onPage={setPage} />
          </>
        )}
      </Card>

      {selectedCustomer && (
        <Modal title={selectedCustomer.name || 'Customer details'} onClose={() => setSelectedCustomer(null)}>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <Detail label="Phone" value={selectedCustomer.phone} />
            <Detail label="Email" value={selectedCustomer.email || 'Not provided'} />
            <Detail label="Drop-off point" value={selectedCustomer.dropOffPoint || 'Not provided'} />
            <div>
              <dt className="text-xs font-bold uppercase tracking-wider text-outline">Account status</dt>
              <dd className="mt-1"><AccountStatusBadge status={selectedCustomer.status} /></dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-xs font-bold uppercase tracking-wider text-outline">Saved addresses</dt>
              {selectedCustomer.addresses?.length ? (
                <ul className="mt-2 space-y-2">
                  {selectedCustomer.addresses.map((address, index) => (
                    <li key={address.id ?? address._id ?? `${address.label}-${index}`} className="rounded-xl bg-surface-low p-3">
                      <p className="font-semibold text-ink">{address.label}{address.isDefault ? ' · Default' : ''}</p>
                      <p className="mt-1 text-ink-soft">
                        {[address.addressLine1, address.addressLine2, address.landmark].filter(Boolean).join(', ')}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-ink-soft">No saved addresses.</p>
              )}
            </div>
          </dl>
          <div className="mt-5 flex justify-end">
            <Button onClick={() => setSelectedCustomer(null)}>Close</Button>
          </div>
        </Modal>
      )}

      {statusTarget && (
        <Modal
          title={`${statusTarget.status === AccountStatus.ACTIVE ? 'Deactivate' : 'Activate'} customer?`}
          onClose={() => setStatusTarget(null)}
        >
          {actionError && (
            <div role="alert" className="mb-3 rounded-xl bg-danger-container px-3 py-2 text-label text-on-danger-container">
              {actionError}
            </div>
          )}
          <p className="text-sm leading-6 text-ink-soft">
            {statusTarget.status === AccountStatus.ACTIVE
              ? `${statusTarget.name || 'This customer'} will be deactivated and won’t be able to log in.`
              : `${statusTarget.name || 'This customer'} will be able to log in again.`}
          </p>
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button onClick={() => setStatusTarget(null)}>Cancel</Button>
            <Button
              variant={statusTarget.status === AccountStatus.ACTIVE ? 'danger' : 'primary'}
              disabled={busyId === statusTarget.id}
              onClick={handleStatusChange}
            >
              {busyId === statusTarget.id ? 'Updating…' : 'Confirm'}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function CustomerCard({
  customer,
  busy,
  onDetails,
  onStatus,
}: {
  customer: UserDto;
  busy: boolean;
  onDetails: () => void;
  onStatus: () => void;
}) {
  const active = customer.status === AccountStatus.ACTIVE;
  return (
    <article className="rounded-2xl border border-line bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-ink">{customer.name || 'Incomplete profile'}</h3>
          <p className="mt-1 text-sm text-ink-soft">{customer.phone}</p>
          <p className="text-xs text-outline">{customer.email || customer.dropOffPoint || 'No email or drop-off point'}</p>
        </div>
        <AccountStatusBadge status={customer.status} />
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
        <Button onClick={onDetails}>Details</Button>
        <Button variant={active ? 'danger' : 'secondary'} disabled={busy} onClick={onStatus}>
          {busy ? 'Updating…' : active ? 'Deactivate' : 'Activate'}
        </Button>
      </div>
    </article>
  );
}

function AccountStatusBadge({ status }: { status: AccountStatus }) {
  const active = status === AccountStatus.ACTIVE;
  return <Badge tone={active ? 'green' : 'red'}>{active ? 'Active' : 'Deactivated'}</Badge>;
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-wider text-outline">{label}</dt>
      <dd className="mt-1 break-words font-medium text-ink">{value}</dd>
    </div>
  );
}
