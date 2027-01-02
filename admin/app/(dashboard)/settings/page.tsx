'use client';

import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, SkeletonRows, Table, Td } from '../../../src/components/ui';
import { settingsApi } from '../../../src/features/settings/api';
import { useAdminQuery } from '../../../src/hooks/useAdminQuery';
import { formatLkr } from '../../../src/lib/format';

export default function SettingsPage() {
  const query = useAdminQuery('settings:global', token => settingsApi.get(token));

  return (
    <div className="space-y-6">
      <PageHeader title="Settings & Fees" subtitle="Review delivery zones, fees, and service rules.">
        <Button onClick={query.reload}>↻ Refresh</Button>
      </PageHeader>

      {query.error && <ErrorState error={query.error} onRetry={query.reload} what="service settings" />}

      <div role="status" className="rounded-2xl border border-warn/15 bg-warn-container/50 px-4 py-3 text-label text-warn">
        Settings are read-only here for now. The architecture describes a PUT endpoint, but the backend currently exposes only GET /admin/settings.
      </div>

      <div role="note" className="rounded-2xl border border-line bg-surface-low px-4 py-3 text-label text-ink-soft">
        Delivery fees remain server-owned. The current order adapter still uses its fixture fee; the shared fee calculator contract is not wired into the backend yet.
      </div>

      {query.loading && !query.data ? (
        <div className="space-y-4">
          <SkeletonRows rows={4} />
          <SkeletonRows rows={3} />
        </div>
      ) : query.data ? (
        <>
          <Card
            title="Delivery zones"
            action={
              <Button type="button" variant="primary" disabled title="Zone writes are not available in the backend API yet">
                + Add zone
              </Button>
            }
          >
            <p className="text-sm text-ink-soft">
              Fees are displayed in LKR. Updating a zone requires a backend settings write contract.
            </p>
            {query.data.deliveryZones.length === 0 ? (
              <EmptyState>No delivery zones are configured.</EmptyState>
            ) : (
              <>
                <div className="space-y-3 md:hidden">
                  {query.data.deliveryZones.map(zone => (
                    <article key={zone._id ?? zone.name} className="rounded-2xl border border-line bg-card p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-bold text-ink">{zone.name}</h3>
                          <p className="mt-1 text-sm font-semibold tabular-nums text-brand">{formatLkr(zone.fee)}</p>
                        </div>
                        <ZoneStatus active={zone.isActive} />
                      </div>
                      <Button type="button" className="mt-3" disabled title="Zone writes are not available in the backend API yet">
                        Edit zone
                      </Button>
                    </article>
                  ))}
                </div>
                <div className="hidden md:block">
                  <Table head={['Zone', 'Delivery fee', 'Status', 'Actions']}>
                    {query.data.deliveryZones.map(zone => (
                      <tr key={zone._id ?? zone.name} className="hover:bg-surface-low">
                        <Td className="font-semibold text-ink">{zone.name}</Td>
                        <Td className="font-semibold tabular-nums">{formatLkr(zone.fee)}</Td>
                        <Td><ZoneStatus active={zone.isActive} /></Td>
                        <Td>
                          <Button type="button" disabled title="Zone writes are not available in the backend API yet">
                            Edit
                          </Button>
                        </Td>
                      </tr>
                    ))}
                  </Table>
                </div>
              </>
            )}
          </Card>

          <Card
            title="Service configuration"
            action={
              <Button type="button" disabled title="Settings writes are not available in the backend API yet">
                Edit settings
              </Button>
            }
          >
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Setting label="Order acceptance" value={<Badge tone={query.data.isAcceptingOrders ? 'green' : 'amber'}>{query.data.isAcceptingOrders ? 'Accepting orders' : 'Paused'}</Badge>} />
              <Setting label="Service hours" value={`${query.data.serviceHours.open}–${query.data.serviceHours.close} (${query.data.serviceHours.timezone})`} />
              <Setting label="Cancellation window" value={`${query.data.cancellationWindowMinutes} minutes`} />
              <Setting label="Minimum order amount" value={query.data.minOrderAmount === undefined ? 'Not configured' : formatLkr(query.data.minOrderAmount)} />
              <Setting label="Rider share of delivery fee" value={`${query.data.riderEarningPercentOfFee}%`} />
            </dl>
            <p className="border-t border-line pt-4 text-xs leading-5 text-outline">
              The backend snapshots delivery fees into orders when they are created, so future fee changes should not alter existing orders.
            </p>
          </Card>
        </>
      ) : !query.error ? (
        <Card><EmptyState>Service settings are not available.</EmptyState></Card>
      ) : null}
    </div>
  );
}

function ZoneStatus({ active }: { active: boolean }) {
  return <Badge tone={active ? 'green' : 'slate'}>{active ? 'Active' : 'Inactive'}</Badge>;
}

function Setting({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface-low p-4">
      <dt className="text-xs font-bold uppercase tracking-wider text-outline">{label}</dt>
      <dd className="mt-2 text-sm font-semibold text-ink">{value}</dd>
    </div>
  );
}
