'use client';

import { useRouter } from 'next/navigation';
import { PageHeader } from '../../../../src/components/ui';
import { RestaurantForm } from '../../../../src/features/restaurants/components/RestaurantForm';
import { useRestaurantStore } from '../../../../src/features/restaurants/restaurant-store';

export default function NewRestaurantPage() {
  const router = useRouter();
  const { createRestaurant } = useRestaurantStore();

  return (
    <div className="space-y-6">
      <PageHeader title="Add Restaurant" subtitle="Add a restaurant to this local management demo." />
      <RestaurantForm
        submitLabel="Save Restaurant"
        onSubmit={fields => {
          const restaurant = createRestaurant(fields);
          router.push(`/restaurants/${restaurant.id}`);
        }}
      />
    </div>
  );
}
