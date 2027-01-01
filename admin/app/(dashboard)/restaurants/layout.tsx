import { RestaurantProvider } from '../../../src/features/restaurants/restaurant-store';

export default function RestaurantsLayout({ children }: { children: React.ReactNode }) {
  return <RestaurantProvider>{children}</RestaurantProvider>;
}
