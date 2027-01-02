'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { Badge, Button, Card, EmptyState, ErrorState, PageHeader, SkeletonRows } from '../../../../src/components/ui';
import { DeactivateRestaurantDialog } from '../../../../src/features/restaurants/components/DeactivateRestaurantDialog';
import { RestaurantImage } from '../../../../src/features/restaurants/components/RestaurantImage';
import { useRestaurantStore } from '../../../../src/features/restaurants/restaurant-store';

export default function RestaurantDetailsPage() {
  const { id } = useParams<{ id: string }>();
  const { restaurants, loading, error, reload, setRestaurantActive, setRestaurantOpen } = useRestaurantStore();
  const [confirmDeactivate, setConfirmDeactivate] = useState(false);
  const restaurant = restaurants.find(item => item.id === id);

  if (loading && !restaurant) {
    return <Card><SkeletonRows rows={5} /></Card>;
  }

  if (error && !restaurant) {
    return <Card><ErrorState error={error} onRetry={() => void reload()} what="restaurant details" /></Card>;
  }

  if (!restaurant) {
    return (
      <Card>
        <EmptyState>We couldn&apos;t find that restaurant in the current demo session.</EmptyState>
        <div className="text-center">
          <Link href="/restaurants" className="font-semibold text-brand hover:underline">Back to Restaurants</Link>
        </div>
      </Card>
    );
  }

  const toggleActive = () => {
    if (restaurant.isActive) setConfirmDeactivate(true);
    else setRestaurantActive(restaurant.id, true);
  };

  return (
    <div className="space-y-6">
      {error && <ErrorState error={error} onRetry={() => void reload()} what="restaurants" />}
      <PageHeader title={restaurant.name} subtitle="Restaurant details and ordering controls.">
        <Link href="/restaurants" className="rounded-full bg-surface-container px-4 py-2 text-label font-semibold text-ink hover:bg-surface-high">
          Back to Restaurants
        </Link>
        <Link href={`/restaurants/${restaurant.id}/edit`} className="rounded-full bg-brand px-4 py-2 text-label font-semibold text-white hover:bg-primary">
          Edit Restaurant
        </Link>
      </PageHeader>

      <Card className="overflow-hidden">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
          <RestaurantImage name={restaurant.name} imageUrl={restaurant.imageUrl} className="min-h-64 w-full rounded-2xl sm:min-h-80" />
          <div className="space-y-5">
            <div>
              <div className="flex flex-wrap gap-2">
                <Badge tone={restaurant.isActive ? 'green' : 'red'}>{restaurant.isActive ? 'Active' : 'Inactive'}</Badge>
                <Badge tone={restaurant.isOpen ? 'green' : 'slate'}>{restaurant.isOpen ? 'Open for ordering' : 'Closed for ordering'}</Badge>
              </div>
              <h2 className="mt-4 text-2xl font-extrabold tracking-tight text-primary">{restaurant.name}</h2>
            </div>
            <dl className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
              <Detail label="Phone" value={restaurant.phone} />
              <Detail label="Area" value={restaurant.area} />
              <Detail label="Address" value={restaurant.address} className="sm:col-span-2" />
              <Detail label="Categories" value={restaurant.categories.join(', ') || 'No categories selected'} className="sm:col-span-2" />
              <Detail label="Sort order" value={String(restaurant.sortOrder)} />
            </dl>
          </div>
        </div>
      </Card>

      <Card title="Quick controls">
        <div className="grid gap-3 md:grid-cols-2">
          <ControlCard
            title="Active status"
            value={restaurant.isActive ? 'Active' : 'Inactive'}
            description="Deactivation hides the restaurant from active customer-facing outlets. It is not deleted."
            action={
              <Button variant={restaurant.isActive ? 'danger' : 'secondary'} onClick={toggleActive}>
                {restaurant.isActive ? 'Deactivate' : 'Activate'}
              </Button>
            }
          />
          <ControlCard
            title="Ordering availability"
            value={restaurant.isOpen ? 'Open' : 'Closed'}
            description="This setting controls whether an active restaurant is currently taking orders."
            action={
              <Button onClick={() => setRestaurantOpen(restaurant.id, !restaurant.isOpen)}>
                Set {restaurant.isOpen ? 'closed' : 'open'}
              </Button>
            }
          />
        </div>
      </Card>

      {confirmDeactivate && (
        <DeactivateRestaurantDialog
          restaurant={restaurant}
          onCancel={() => setConfirmDeactivate(false)}
          onConfirm={() => {
            setRestaurantActive(restaurant.id, false);
            setConfirmDeactivate(false);
          }}
        />
      )}
    </div>
  );
}

function Detail({ label, value, className = '' }: { label: string; value: string; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-bold uppercase tracking-wider text-outline">{label}</dt>
      <dd className="mt-1 break-words text-sm font-medium text-ink">{value}</dd>
    </div>
  );
}

function ControlCard({
  title,
  value,
  description,
  action,
}: {
  title: string;
  value: string;
  description: string;
  action: ReactNode;
}) {
  return (
    <div className="rounded-2xl bg-surface-low p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-label font-bold text-ink">{title}</h3>
          <p className="mt-1 text-sm font-semibold text-brand">{value}</p>
        </div>
        {action}
      </div>
      <p className="mt-3 text-xs leading-5 text-ink-soft">{description}</p>
    </div>
  );
}
