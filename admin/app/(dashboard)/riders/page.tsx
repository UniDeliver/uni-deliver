'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { AccountStatus, AdminRiderDetailsDto, Role, UserDto } from '@unideliver/shared';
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
import { AdminApiError } from '../../../src/lib/api';
import { formatDate } from '../../../src/lib/format';

const PAGE_SIZE = 8;

export default function AdminRidersPage() {
  const { token } = useAdminAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);
  const [selectedRider, setSelectedRider] = useState<UserDto | null>(null);
  const [statusTarget, setStatusTarget] = useState<UserDto | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('+9477');
  const [vehicleNo, setVehicleNo] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const query = useAdminQuery(
    `users:rider:${statusFilter}`,
    t =>
      usersApi.list(t, {
        role: Role.RIDER,
        status: (statusFilter || undefined) as AccountStatus | undefined,
      }),
  );
  const selectedRiderId = selectedRider?.id ?? null;
  const riderDetailsQuery = useAdminQuery(
    selectedRiderId ? `rider:detail:${selectedRiderId}` : null,
    t => selectedRiderId
      ? usersApi.getRiderDetails(t, selectedRiderId).then(response => response.rider)
      : Promise.resolve(null),
  );

  const riders = useMemo(() => {
    const items = query.data?.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      user =>
        user.name.toLowerCase().includes(q) ||
        user.phone.toLowerCase().includes(q) ||
        (user.rider?.vehicleNo ?? '').toLowerCase().includes(q),
    );
  }, [query.data, search]);

  const pageCount = Math.max(1, Math.ceil(riders.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visibleRiders = riders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  useEffect(() => {
    if (!actionNotice) return;
    const timer = window.setTimeout(() => setActionNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [actionNotice]);

  const handleStatusChange = async () => {
    if (!statusTarget) return;
    const rider = statusTarget;
    setActionError(null);
    setActionNotice(null);
    setBusyId(rider.id);
    try {
      const next = rider.status === AccountStatus.ACTIVE ? AccountStatus.SUSPENDED : AccountStatus.ACTIVE;
      await usersApi.updateStatus(token, rider.id, next);
      setActionNotice(`${rider.name || 'Rider'} was ${next === AccountStatus.ACTIVE ? 'activated' : 'deactivated'}.`);
      setStatusTarget(null);
      query.reload();
      if (selectedRider?.id === rider.id) riderDetailsQuery.reload();
    } catch (error: unknown) {
      if (error instanceof AdminApiError && error.code === 'RIDER_HAS_ACTIVE_DELIVERIES') {
        setActionError('This rider has active deliveries and cannot be deactivated until they are complete.');
      } else {
        setActionError(error instanceof Error ? error.message : 'Failed to update rider status.');
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRider = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    setCreating(true);
    try {
      await usersApi.createRider(token, {
        name: name.trim(),
        phone: phone.trim(),
        vehicleNo: vehicleNo.trim(),
        ...(password.trim() ? { password: password.trim() } : {}),
      });
      setName('');
      setPhone('+9477');
      setVehicleNo('');
      setPassword('');
      setShowCreate(false);
      setActionNotice('Rider account created.');
      setPage(1);
      query.reload();
    } catch (error: unknown) {
      setFormError(error instanceof Error ? error.message : 'Could not create rider.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Riders" subtitle="Pre-create campus rider partners and manage account access.">
        <Button onClick={query.reload}>↻ Refresh</Button>
        <Button variant="primary" onClick={() => setShowCreate(true)}>+ Add Rider</Button>
      </PageHeader>

      {query.error && <ErrorState error={query.error} onRetry={query.reload} what="riders" />}
      {actionNotice && (
        <div role="status" className="rounded-xl bg-secondary-container px-4 py-3 text-label font-semibold text-on-secondary-container">
          {actionNotice}
        </div>
      )}
      {actionError && (
        <div role="alert" className="rounded-xl bg-danger-container px-4 py-3 text-label text-on-danger-container">
          {actionError}
        </div>
      )}

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <TextInput
            placeholder="Search name, phone, or vehicle…"
            value={search}
            onChange={event => {
              setSearch(event.target.value);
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
          <span className="sm:ml-auto text-label text-outline">{riders.length} rider(s)</span>
        </div>

        {query.loading && !query.data ? (
          <SkeletonRows rows={5} />
        ) : riders.length === 0 ? (
          <EmptyState>No riders found. Click &ldquo;+ Add Rider&rdquo; to pre-create a delivery partner.</EmptyState>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {visibleRiders.map(rider => (
                <RiderCard
                  key={rider.id}
                  rider={rider}
                  busy={busyId === rider.id}
                  onDetails={() => setSelectedRider(rider)}
                  onStatus={() => {
                    setActionError(null);
                    setStatusTarget(rider);
                  }}
                />
              ))}
            </div>
            <div className="hidden md:block">
              <Table head={['Name', 'Phone', 'Vehicle', 'Availability', 'Status', 'Actions']}>
                {visibleRiders.map(rider => {
                  const active = rider.status === AccountStatus.ACTIVE;
                  return (
                    <tr key={rider.id} className="hover:bg-surface-low">
                      <Td className="font-semibold text-ink">{rider.name || 'Unnamed Rider'}</Td>
                      <Td className="tabular-nums">{rider.phone}</Td>
                      <Td>{rider.rider?.vehicleNo || '–'}</Td>
                      <Td>
                        <Badge tone={rider.rider?.isAvailable ? 'green' : 'slate'}>
                          {rider.rider?.isAvailable ? 'Available' : 'Offline'}
                        </Badge>
                      </Td>
                      <Td><AccountStatusBadge status={rider.status} /></Td>
                      <Td>
                        <div className="flex gap-2">
                          <Button onClick={() => setSelectedRider(rider)}>Details</Button>
                          <Button
                            variant={active ? 'danger' : 'secondary'}
                            disabled={busyId === rider.id}
                            onClick={() => {
                              setActionError(null);
                              setStatusTarget(rider);
                            }}
                          >
                            {busyId === rider.id ? 'Updating…' : active ? 'Deactivate' : 'Activate'}
                          </Button>
                        </div>
                      </Td>
                    </tr>
                  );
                })}
              </Table>
            </div>
            <Pagination page={currentPage} limit={PAGE_SIZE} total={riders.length} onPage={setPage} />
          </>
        )}
      </Card>

      {showCreate && (
        <Modal title="Pre-create Rider Partner" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreateRider} className="space-y-3">
            {formError && (
              <div role="alert" className="rounded-lg bg-danger-container px-3 py-2 text-label text-on-danger-container">
                {formError}
              </div>
            )}
            <label className="block space-y-1 text-label text-ink">
              <span>Full Name</span>
              <TextInput required minLength={2} placeholder="e.g. Kamal Perera" value={name} onChange={event => setName(event.target.value)} className="w-full" />
            </label>
            <label className="block space-y-1 text-label text-ink">
              <span>Phone (E.164 format)</span>
              <TextInput required pattern="^\+[1-9]\d{7,14}$" placeholder="+94771234567" value={phone} onChange={event => setPhone(event.target.value)} className="w-full" />
            </label>
            <label className="block space-y-1 text-label text-ink">
              <span>Vehicle Number</span>
              <TextInput required minLength={2} placeholder="e.g. BAA-1234" value={vehicleNo} onChange={event => setVehicleNo(event.target.value)} className="w-full" />
            </label>
            <label className="block space-y-1 text-label text-ink">
              <span>Initial Password (optional, min 8 chars)</span>
              <TextInput type="password" minLength={8} placeholder="Leave blank to let rider reset password" value={password} onChange={event => setPassword(event.target.value)} className="w-full" />
            </label>
            <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
              <Button onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={creating}>
                {creating ? 'Creating…' : 'Create Rider'}
              </Button>
            </div>
          </form>
        </Modal>
      )}

      {selectedRider && (
        <Modal title={selectedRider.name || 'Rider details'} onClose={() => setSelectedRider(null)}>
          {riderDetailsQuery.loading ? (
            <SkeletonRows rows={4} />
          ) : riderDetailsQuery.error ? (
            <ErrorState error={riderDetailsQuery.error} onRetry={riderDetailsQuery.reload} what="rider details" />
          ) : riderDetailsQuery.data ? (
            <RiderDetails rider={riderDetailsQuery.data} />
          ) : (
            <EmptyState>Rider details are not available.</EmptyState>
          )}
          <div className="mt-5 flex justify-end">
            <Button onClick={() => setSelectedRider(null)}>Close</Button>
          </div>
        </Modal>
      )}

      {statusTarget && (
        <Modal
          title={`${statusTarget.status === AccountStatus.ACTIVE ? 'Deactivate' : 'Activate'} rider?`}
          onClose={() => setStatusTarget(null)}
        >
          {actionError && (
            <div role="alert" className="mb-3 rounded-xl bg-danger-container px-3 py-2 text-label text-on-danger-container">
              {actionError}
            </div>
          )}
          <p className="text-sm leading-6 text-ink-soft">
            {statusTarget.status === AccountStatus.ACTIVE
              ? `${statusTarget.name || 'This rider'} will be deactivated. The server will block this action while active deliveries remain, and deactivated riders cannot log in.`
              : `${statusTarget.name || 'This rider'} will be activated and can log in again.`}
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

function RiderCard({
  rider,
  busy,
  onDetails,
  onStatus,
}: {
  rider: UserDto;
  busy: boolean;
  onDetails: () => void;
  onStatus: () => void;
}) {
  const active = rider.status === AccountStatus.ACTIVE;
  return (
    <article className="rounded-2xl border border-line bg-card p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-bold text-ink">{rider.name || 'Unnamed Rider'}</h3>
          <p className="mt-1 text-sm text-ink-soft">{rider.phone}</p>
          <p className="text-xs text-outline">{rider.rider?.vehicleNo || 'No vehicle number'}</p>
        </div>
        <AccountStatusBadge status={rider.status} />
      </div>
      <div className="mt-3">
        <Badge tone={rider.rider?.isAvailable ? 'green' : 'slate'}>
          {rider.rider?.isAvailable ? 'Available' : 'Offline'}
        </Badge>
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

function RiderDetails({ rider }: { rider: AdminRiderDetailsDto }) {
  return (
    <dl className="grid gap-4 text-sm sm:grid-cols-2">
      <Detail label="Phone" value={rider.phone} />
      <Detail label="Email" value={rider.email || 'Not provided'} />
      <Detail label="Vehicle number" value={rider.rider?.vehicleNo || 'Not provided'} />
      <div>
        <dt className="text-xs font-bold uppercase tracking-wider text-outline">Availability</dt>
        <dd className="mt-1">
          <Badge tone={rider.rider?.isAvailable ? 'green' : 'slate'}>
            {rider.rider?.isAvailable ? 'Available' : 'Offline'}
          </Badge>
        </dd>
      </div>
      <div>
        <dt className="text-xs font-bold uppercase tracking-wider text-outline">Account status</dt>
        <dd className="mt-1"><AccountStatusBadge status={rider.status} /></dd>
      </div>
      <Detail label="Joined" value={formatDate(rider.createdAt)} />
    </dl>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs font-bold uppercase tracking-wider text-outline">{label}</dt>
      <dd className="mt-1 break-words font-medium text-ink">{value}</dd>
    </div>
  );
}
