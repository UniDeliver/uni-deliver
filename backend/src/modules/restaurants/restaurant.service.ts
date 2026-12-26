import { RestaurantModel } from '../../models/restaurant.model';
import { MenuItemModel } from '../../models/menu-item.model';
import type { IMenuItem } from '../../models/menu-item.model';
import type { RestaurantQuery } from '@unideliver/shared';

// Get active restaurants with search, filtering and pagination
export const getRestaurants = async ({
  search,
  category,
  page,
  limit,
}: RestaurantQuery) => {

  const filter = {
    isActive: true,
    ...(search && {
      $text: { $search: search },
    }),
    ...(category && {
      categories: category,
    }),
  };

  const [restaurants, total] = await Promise.all([
    RestaurantModel.find(filter)
      .sort({ sortOrder: 1, name: 1, _id: 1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    RestaurantModel.countDocuments(filter),
  ]);

  return { restaurants, total };
};

// Get a single active restaurant
export const getRestaurantById = async (id: string) => {
  return RestaurantModel.findOne({
    _id: id,
    isActive: true,
  }).lean();
};

// Get available menu items grouped by category
export const getRestaurantMenu = async (
  restaurantId: string
) => {

  const restaurant = await getRestaurantById(restaurantId);

  if (!restaurant) {
    return null;
  }

  const menuItems = await MenuItemModel.find({
    restaurantId,
    isAvailable: true,
  })
    .sort({ category: 1, name: 1 })
    .lean<IMenuItem[]>();

  const groups = new Map<string, IMenuItem[]>();

  for (const item of menuItems) {
    const items = groups.get(item.category) ?? [];

    items.push(item);

    groups.set(item.category, items);
  }

  return Array.from(groups, ([category, items]) => ({
    category,
    items,
  }));
};