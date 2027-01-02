'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { Card, EmptyState, ErrorState, PageHeader, SkeletonRows } from '../../../../../src/components/ui';
import { RestaurantForm } from '../../../../../src/features/restaurants/components/RestaurantForm';
import { useRestaurantStore } from '../../../../../src/features/restaurants/restaurant-store';

export default function EditRestaurantPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { restaurants, loading, error, reload, updateRestaurant } = useRestaurantStore();
  const restaurant = restaurants.find(item => item.id === id);

  if (loading && !restaurant) {
    return <Card><SkeletonRows rows={5} /></Card>;
  }

  if (error && !restaurant) {
    return <Card><ErrorState error={error} onRetry={() => void reload()} what="restaurants" /></Card>;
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

  return (
    <div className="space-y-6">
      {error && <ErrorState error={error} onRetry={() => void reload()} what="restaurants" />}
      <PageHeader title={`Edit ${restaurant.name}`} subtitle="Update restaurant details and ordering settings." />
      <RestaurantForm
        key={restaurant.id}
        initialValue={{
          name: restaurant.name,
          phone: restaurant.phone,
          address: restaurant.address,
          area: restaurant.area,
          categories: restaurant.categories,
          imageUrl: restaurant.imageUrl,
          isActive: restaurant.isActive,
          isOpen: restaurant.isOpen,
          sortOrder: restaurant.sortOrder,
        }}
        submitLabel="Save Changes"
        onSubmit={async (fields, clearImage) => {
          if (await updateRestaurant(restaurant.id, fields, clearImage)) {
            router.push(`/restaurants/${restaurant.id}`);
          }
        }}
      />
    </div>
  );
}
