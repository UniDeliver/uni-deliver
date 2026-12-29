import { RestaurantModel } from '../../models/restaurant.model';
import { MenuItemModel } from '../../models/menu-item.model';

import type {
  RestaurantQuery,
  CreateRestaurantInput,
  UpdateRestaurantInput,
  CreateMenuItemInput,
  UpdateMenuItemInput,
} from '@unideliver/shared';

// ==========================================
// CUSTOMER CATALOGUE OPERATIONS
// ==========================================

// Get active restaurants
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

// Get an active restaurant by ID
export const getRestaurantById = async (
  id: string
) => {

  return RestaurantModel.findOne({
    _id: id,
    isActive: true,
  }).lean();
};

// Get available menu items grouped by category
export const getRestaurantMenu = async (
  restaurantId: string
) => {

  const restaurant = await getRestaurantById(
    restaurantId
  );

  if (!restaurant) {
    return null;
  }

  const menuItems = await MenuItemModel.find({
    restaurantId,
    isAvailable: true,
  })
    .sort({ category: 1, name: 1 })
    .lean();

  const groups = new Map<
    string,
    typeof menuItems
  >();

  for (const item of menuItems) {

    const items =
      groups.get(item.category) ?? [];

    items.push(item);

    groups.set(item.category, items);
  }

  return Array.from(
    groups,
    ([category, items]) => ({
      category,
      items,
    })
  );
};

// ==========================================
// ADMIN RESTAURANT CRUD OPERATIONS
// ==========================================

// Get all restaurants including inactive ones
export const getAllRestaurants = async ({
  search,
  category,
  page,
  limit,
}: RestaurantQuery) => {

  const filter = {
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

// Get any restaurant by ID
export const getAdminRestaurantById = async (
  id: string
) => {

  return RestaurantModel.findById(id).lean();
};

// Create restaurant
export const createRestaurant = async (
  data: CreateRestaurantInput
) => {

  return RestaurantModel.create({
    ...data,
    isOpen: data.isActive ? data.isOpen : false,
  });
};

// Update restaurant
export const updateRestaurant = async (
  id: string,
  data: UpdateRestaurantInput
) => {

  const updates = {
    ...data,

    ...(data.isActive === false && {
      isOpen: false,
    }),
  };

  return RestaurantModel.findByIdAndUpdate(
    id,
    {
      $set: updates,
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

// Soft deactivate restaurant
export const deactivateRestaurant = async (
  id: string
) => {

  return RestaurantModel.findByIdAndUpdate(
    id,
    {
      $set: {
        isActive: false,
        isOpen: false,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

// Update restaurant availability
export const updateAvailability = async (
  id: string,
  isOpen: boolean
) => {

  return RestaurantModel.findOneAndUpdate(
    {
      _id: id,

      ...(isOpen && {
        isActive: true,
      }),
    },
    {
      $set: { isOpen },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

// ==========================================
// ADMIN MENU ITEM CRUD OPERATIONS
// ==========================================

// Get all menu items
export const getAllMenuItems = async (
  restaurantId: string
) => {

  const restaurant =
    await RestaurantModel.exists({
      _id: restaurantId,
    });

  if (!restaurant) {
    return null;
  }

  return MenuItemModel.find({
    restaurantId,
  })
    .sort({ category: 1, name: 1 })
    .lean();
};

// Get menu item by ID
export const getMenuItemById = async (
  restaurantId: string,
  itemId: string
) => {

  return MenuItemModel.findOne({
    _id: itemId,
    restaurantId,
  }).lean();
};

// Create menu item
export const createMenuItem = async (
  restaurantId: string,
  data: CreateMenuItemInput
) => {

  const restaurant =
    await RestaurantModel.findById(
      restaurantId
    );

  if (!restaurant) {
    return {
      status: 'restaurant_not_found',
    } as const;
  }

  if (
    !restaurant.categories.includes(data.category)
  ) {
    return {
      status: 'invalid_category',
    } as const;
  }

  const item = await MenuItemModel.create({
    ...data,
    restaurantId,
  });

  return {
    status: 'success',
    item,
  } as const;
};

// Update menu item
export const updateMenuItem = async (
  restaurantId: string,
  itemId: string,
  data: UpdateMenuItemInput
) => {

  const restaurant =
    await RestaurantModel.findById(
      restaurantId
    );

  if (!restaurant) {
    return {
      status: 'restaurant_not_found',
    } as const;
  }

  if (
    data.category !== undefined &&
    !restaurant.categories.includes(data.category)
  ) {
    return {
      status: 'invalid_category',
    } as const;
  }

  const item =
    await MenuItemModel.findOneAndUpdate(
      {
        _id: itemId,
        restaurantId,
      },
      {
        $set: data,
      },
      {
        new: true,
        runValidators: true,
      }
    );

  if (!item) {
    return {
      status: 'item_not_found',
    } as const;
  }

  return {
    status: 'success',
    item,
  } as const;
};

// Soft deactivate menu item
export const deactivateMenuItem = async (
  restaurantId: string,
  itemId: string
) => {

  return MenuItemModel.findOneAndUpdate(
    {
      _id: itemId,
      restaurantId,
    },
    {
      $set: {
        isAvailable: false,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

// Update menu item availability
export const updateMenuItemAvailability = async (
  restaurantId: string,
  itemId: string,
  isAvailable: boolean
) => {

  return MenuItemModel.findOneAndUpdate(
    {
      _id: itemId,
      restaurantId,
    },
    {
      $set: {
        isAvailable,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );
};