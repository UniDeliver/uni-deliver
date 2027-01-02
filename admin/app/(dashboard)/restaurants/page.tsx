'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Kpi,
  PageHeader,
  Pagination,
  Select,
  SkeletonRows,
  Table,
  Td,
  TextInput,
} from '../../../src/components/ui';
import { Icon } from '../../../src/components/icons';
import { DeactivateRestaurantDialog } from '../../../src/features/restaurants/components/DeactivateRestaurantDialog';
import { RestaurantImage } from '../../../src/features/restaurants/components/RestaurantImage';
import { useRestaurantStore } from '../../../src/features/restaurants/restaurant-store';
import type { Restaurant } from '../../../src/features/restaurants/types';

const PAGE_SIZE = 5;

export default function RestaurantListPage() {
  const { restaurants, loading, error, reload, setRestaurantActive, setRestaurantOpen } = useRestaurantStore();
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('');
  const [openFilter, setOpenFilter] = useState('');
  const [page, setPage] = useState(1);
  const [deactivateId, setDeactivateId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...restaurants]
      .filter(restaurant => !query || restaurant.name.toLowerCase().includes(query))
      .filter(restaurant => !activeFilter || String(restaurant.isActive) === activeFilter)
      .filter(restaurant => !openFilter || String(restaurant.isOpen) === openFilter)
      .sort((left, right) => left.sortOrder - right.sortOrder || left.name.localeCompare(right.name));
  }, [restaurants, search, activeFilter, openFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selectedForDeactivation = restaurants.find(item => item.id === deactivateId) ?? null;

  const clearFilters = () => {
    setSearch('');
    setActiveFilter('');
    setOpenFilter('');
    setPage(1);
  };

  const updateFilter = (update: () => void) => {
    update();
    setPage(1);
  };

  const changeActive = (restaurant: Restaurant) => {
    if (restaurant.isActive) setDeactivateId(restaurant.id);
    else setRestaurantActive(restaurant.id, true);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Restaurant Management"
        subtitle="Manage restaurant details and keep ordering availability separate from account status."
      >
        <Link
          href="/restaurants/new"
          className="inline-flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-label font-semibold text-white transition-colors hover:bg-primary"
        >
          <Icon name="store" className="h-4 w-4" /> Add Restaurant
        </Link>
      </PageHeader>

      {error && <ErrorState error={error} onRetry={() => void reload()} what="restaurants" />}

      <div className="grid gap-4 sm:grid-cols-3">
        <Kpi label="Restaurants" value={restaurants.length} icon="store" />
        <Kpi label="Active" value={restaurants.filter(item => item.isActive).length} icon="check" tone="good" />
        <Kpi label="Open for ordering" value={restaurants.filter(item => item.isOpen).length} icon="bag" />
      </div>

      <Card>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end">
          <label className="block min-w-0 flex-1 space-y-1 text-label font-semibold text-ink">
            Search by restaurant name
            <span className="relative block">
              <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-outline" />
              <TextInput
                value={search}
                onChange={event => updateFilter(() => setSearch(event.target.value))}
                placeholder="Search restaurants…"
                aria-label="Search by restaurant name"
                className="w-full pl-9"
              />
            </span>
          </label>
          <Select
            label="Status"
            value={activeFilter}
            onChange={value => updateFilter(() => setActiveFilter(value))}
            options={[
              { value: '', label: 'All statuses' },
              { value: 'true', label: 'Active' },
              { value: 'false', label: 'Inactive' },
            ]}
          />
          <Select
            label="Availability"
            value={openFilter}
            onChange={value => updateFilter(() => setOpenFilter(value))}
            options={[
              { value: '', label: 'Open and closed' },
              { value: 'true', label: 'Open' },
              { value: 'false', label: 'Closed' },
            ]}
          />
          <Button variant="ghost" onClick={clearFilters}>Clear filters</Button>
        </div>

        <div className="flex items-center justify-between text-xs text-outline">
          <span>{filtered.length} restaurant{filtered.length === 1 ? '' : 's'} found</span>
          {(search || activeFilter || openFilter) && <span>Filters are applied locally</span>}
        </div>

        {loading && restaurants.length === 0 ? (
          <SkeletonRows rows={5} />
        ) : filtered.length === 0 ? (
          <EmptyState>No restaurants match these filters. Clear filters or add a restaurant.</EmptyState>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {visible.map(restaurant => (
                <RestaurantCard
                  key={restaurant.id}
                  restaurant={restaurant}
                  onActive={() => changeActive(restaurant)}
                  onAvailability={() => setRestaurantOpen(restaurant.id, !restaurant.isOpen)}
                />
              ))}
            </div>
            <div className="hidden md:block">
              <Table head={['Restaurant', 'Contact', 'Categories', 'Status', 'Availability', 'Order', 'Actions']}>
                {visible.map(restaurant => (
                  <tr key={restaurant.id} className="hover:bg-surface-low">
                    <Td>
                      <div className="flex min-w-52 items-center gap-3">
                        <RestaurantImage name={restaurant.name} imageUrl={restaurant.imageUrl} className="h-12 w-14 rounded-xl" />
                        <div className="min-w-0">
                          <Link href={`/restaurants/${restaurant.id}`} className="font-bold text-brand hover:underline">
                            {restaurant.name}
                          </Link>
                          <p className="mt-1 max-w-56 truncate text-xs text-ink-soft" title={restaurant.address}>
                            {restaurant.address}
                          </p>
                          <p className="text-xs text-outline">{restaurant.area}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="tabular-nums">{restaurant.phone}</Td>
                    <Td className="max-w-44 whitespace-normal text-ink-soft">{restaurant.categories.join(', ') || 'No categories'}</Td>
                    <Td><StatusBadge active={restaurant.isActive} /></Td>
                    <Td><AvailabilityBadge open={restaurant.isOpen} /></Td>
                    <Td className="tabular-nums">{restaurant.sortOrder}</Td>
                    <Td>
                      <div className="flex flex-wrap gap-1">
                        <Link className="rounded-lg px-2 py-1 text-xs font-semibold text-brand hover:bg-surface-container" href={`/restaurants/${restaurant.id}`}>
                          View
                        </Link>
                        <Link className="rounded-lg px-2 py-1 text-xs font-semibold text-brand hover:bg-surface-container" href={`/restaurants/${restaurant.id}/edit`}>
                          Edit
                        </Link>
                        <button
                          type="button"
                          className="rounded-lg px-2 py-1 text-xs font-semibold text-ink-soft hover:bg-surface-container"
                          onClick={() => setRestaurantOpen(restaurant.id, !restaurant.isOpen)}
                        >
                          {restaurant.isOpen ? 'Close' : 'Open'}
                        </button>
                        <button
                          type="button"
                          className={`rounded-lg px-2 py-1 text-xs font-semibold ${
                            restaurant.isActive ? 'text-danger hover:bg-danger-container' : 'text-secondary hover:bg-secondary-container'
                          }`}
                          onClick={() => changeActive(restaurant)}
                        >
                          {restaurant.isActive ? 'Deactivate' : 'Activate'}
                        </button>
                      </div>
                    </Td>
                  </tr>
                ))}
              </Table>
            </div>
            <Pagination page={currentPage} limit={PAGE_SIZE} total={filtered.length} onPage={setPage} />
          </>
        )}
      </Card>

      {selectedForDeactivation && (
        <DeactivateRestaurantDialog
          restaurant={selectedForDeactivation}
          onCancel={() => setDeactivateId(null)}
          onConfirm={() => {
            setRestaurantActive(selectedForDeactivation.id, false);
            setDeactivateId(null);
          }}
        />
      )}
    </div>
  );
}

function RestaurantCard({
  restaurant,
  onActive,
  onAvailability,
}: {
  restaurant: Restaurant;
  onActive: () => void;
  onAvailability: () => void;
}) {
  return (
    <article className="rounded-2xl border border-line bg-card p-4 shadow-card">
      <div className="flex items-start gap-3">
        <RestaurantImage name={restaurant.name} imageUrl={restaurant.imageUrl} className="h-16 w-16 rounded-xl" />
        <div className="min-w-0 flex-1">
          <Link href={`/restaurants/${restaurant.id}`} className="font-bold text-brand hover:underline">
            {restaurant.name}
          </Link>
          <p className="mt-1 text-xs leading-5 text-ink-soft">{restaurant.address}</p>
          <p className="text-xs text-outline">{restaurant.area} · {restaurant.phone}</p>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <StatusBadge active={restaurant.isActive} />
        <AvailabilityBadge open={restaurant.isOpen} />
        {restaurant.categories.map(category => <Badge key={category}>{category}</Badge>)}
      </div>
      <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-3">
        <Link href={`/restaurants/${restaurant.id}`} className="rounded-full bg-surface-container px-3 py-2 text-xs font-semibold text-ink">Details</Link>
        <Link href={`/restaurants/${restaurant.id}/edit`} className="rounded-full bg-surface-container px-3 py-2 text-xs font-semibold text-ink">Edit</Link>
        <Button className="px-3 py-2 text-xs" onClick={onAvailability}>{restaurant.isOpen ? 'Close ordering' : 'Open ordering'}</Button>
        <Button variant={restaurant.isActive ? 'danger' : 'secondary'} className="px-3 py-2 text-xs" onClick={onActive}>
          {restaurant.isActive ? 'Deactivate' : 'Activate'}
        </Button>
      </div>
    </article>
  );
}

function StatusBadge({ active }: { active: boolean }) {
  return <Badge tone={active ? 'green' : 'red'}>{active ? 'Active' : 'Inactive'}</Badge>;
}

function AvailabilityBadge({ open }: { open: boolean }) {
  return <Badge tone={open ? 'green' : 'slate'}>{open ? 'Open' : 'Closed'}</Badge>;
}
