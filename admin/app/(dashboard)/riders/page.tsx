'use client';

import React, { useMemo, useState } from 'react';
import { AccountStatus, Role, UserDto } from '@unideliver/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Modal,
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

export default function AdminRidersPage() {
  const { token } = useAdminAuth();
  const [statusFilter, setStatusFilter] = useState('');
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Create rider form state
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

  const riders = useMemo(() => {
    const items = query.data?.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      u =>
        u.name.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        (u.rider?.vehicleNo ?? '').toLowerCase().includes(q),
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
      setActionError(err instanceof Error ? err.message : 'Failed to update rider status');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRider = async (e: React.FormEvent) => {
    e.preventDefault();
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
      query.reload();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Could not create rider');
    } finally {
      setCreating(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Riders" subtitle="Pre-create campus rider partners and manage account access.">
        <Button onClick={query.reload}>↻ Refresh</Button>
        <Button variant="primary" onClick={() => setShowCreate(true)}>
          + Add Rider
        </Button>
      </PageHeader>

      {query.error && <ErrorState error={query.error} onRetry={query.reload} what="riders" />}
      {actionError && (
        <div role="alert" className="px-4 py-3 rounded-xl bg-danger-container text-on-danger-container text-label">
          {actionError}
        </div>
      )}

      <Card>
        <div className="flex flex-wrap items-center gap-3">
          <TextInput
            placeholder="Search name, phone, or vehicle…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-64"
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
          <span className="ml-auto text-label text-outline">{riders.length} rider(s)</span>
        </div>

        {query.loading && !query.data ? (
          <SkeletonRows rows={5} />
        ) : riders.length === 0 ? (
          <EmptyState>No riders found. Click &ldquo;+ Add Rider&rdquo; to pre-create a delivery partner.</EmptyState>
        ) : (
          <Table head={['Name', 'Phone', 'Vehicle', 'Availability', 'Status', 'Actions']}>
            {riders.map(rider => {
              const isActive = rider.status === AccountStatus.ACTIVE;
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
                  <Td>
                    <Badge tone={isActive ? 'green' : 'red'}>{rider.status}</Badge>
                  </Td>
                  <Td>
                    <Button
                      variant={isActive ? 'danger' : 'secondary'}
                      disabled={busyId === rider.id}
                      onClick={() => handleToggleStatus(rider)}
                    >
                      {busyId === rider.id ? 'Updating…' : isActive ? 'Suspend' : 'Activate'}
                    </Button>
                  </Td>
                </tr>
              );
            })}
          </Table>
        )}
      </Card>

      {showCreate && (
        <Modal title="Pre-create Rider Partner" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreateRider} className="space-y-3">
            {formError && (
              <div className="px-3 py-2 rounded-lg bg-danger-container text-on-danger-container text-label">
                {formError}
              </div>
            )}
            <label className="block space-y-1 text-label text-ink">
              <span>Full Name</span>
              <TextInput
                required
                placeholder="e.g. Kamal Perera"
                value={name}
                onChange={e => setName(e.target.value)}
                className="w-full"
              />
            </label>
            <label className="block space-y-1 text-label text-ink">
              <span>Phone (E.164 format)</span>
              <TextInput
                required
                placeholder="+94771234567"
                value={phone}
                onChange={e => setPhone(e.target.value)}
                className="w-full"
              />
            </label>
            <label className="block space-y-1 text-label text-ink">
              <span>Vehicle Number</span>
              <TextInput
                required
                placeholder="e.g. BAA-1234"
                value={vehicleNo}
                onChange={e => setVehicleNo(e.target.value)}
                className="w-full"
              />
            </label>
            <label className="block space-y-1 text-label text-ink">
              <span>Initial Password (optional, min 8 chars)</span>
              <TextInput
                type="password"
                placeholder="Leave blank to let rider reset password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                className="w-full"
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button type="submit" variant="primary" disabled={creating}>
                {creating ? 'Creating…' : 'Create Rider'}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
