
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

export const getRestaurantById = async (id: string) => {
  return RestaurantModel.findOne({
    _id: id,
    isActive: true,
  }).lean();
};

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
    .lean();

  const groups = new Map<string, typeof menuItems>();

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

// ==========================================
// ADMIN RESTAURANT CRUD
// ==========================================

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

export const getAdminRestaurantById = async (
  id: string
) => {
  return RestaurantModel.findById(id).lean();
};

export const createRestaurant = async (
  data: CreateRestaurantInput
) => {

  return RestaurantModel.create({
    ...data,
    isOpen: data.isActive ? data.isOpen : false,
  });
};

export const updateRestaurant = async (
  id: string,
  data: UpdateRestaurantInput
) => {

  const { imageUrl, imagePublicId, ...fields } = data;
  const updates = {
    ...fields,
    ...(data.isActive === false && {
      isOpen: false,
    }),
    ...(typeof imageUrl === 'string' && {
      imageUrl,
      ...(imagePublicId !== undefined && { imagePublicId }),
    }),
  };

  const unset = imageUrl === null
    ? { imageUrl: 1, imagePublicId: 1 }
    : typeof imageUrl === 'string' && imagePublicId === undefined
      ? { imagePublicId: 1 }
      : undefined;

  return RestaurantModel.findByIdAndUpdate(
    id,
    {
      ...(Object.keys(updates).length > 0 && { $set: updates }),
      ...(unset && { $unset: unset }),
    },
    {
      new: true,
      runValidators: true,
    }
  );
};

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
// ADMIN MENU ITEM CRUD
// ==========================================

export const getAllMenuItems = async (
  restaurantId: string
) => {

  const restaurant = await RestaurantModel.exists({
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

export const getMenuItemById = async (
  restaurantId: string,
  itemId: string
) => {

  return MenuItemModel.findOne({
    _id: itemId,
    restaurantId,
  }).lean();
};

export const createMenuItem = async (
  restaurantId: string,
  data: CreateMenuItemInput
) => {

  const restaurant =
    await RestaurantModel.findById(restaurantId);

  if (!restaurant) {
    return {
      status: 'restaurant_not_found',
    } as const;
  }

  if (!restaurant.categories.includes(data.category)) {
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

export const updateMenuItem = async (
  restaurantId: string,
  itemId: string,
  data: UpdateMenuItemInput
) => {

  const restaurant =
    await RestaurantModel.findById(restaurantId);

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

  const { imageUrl, imagePublicId, ...fields } = data;
  const updates = {
    ...fields,
    ...(typeof imageUrl === 'string' && {
      imageUrl,
      ...(imagePublicId !== undefined && { imagePublicId }),
    }),
  };
  const unset = imageUrl === null
    ? { imageUrl: 1, imagePublicId: 1 }
    : typeof imageUrl === 'string' && imagePublicId === undefined
      ? { imagePublicId: 1 }
      : undefined;

  const item = await MenuItemModel.findOneAndUpdate(
    {
      _id: itemId,
      restaurantId,
    },
    {
      ...(Object.keys(updates).length > 0 && { $set: updates }),
      ...(unset && { $unset: unset }),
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


// ADMIN CATEGORY MANAGEMENT


// Get all restaurant categories
export const getCategories = async (
  restaurantId: string
) => {

  const restaurant = await RestaurantModel.findById(
    restaurantId
  )
    .select('categories')
    .lean();

  if (!restaurant) {
    return null;
  }

  return restaurant.categories;
};

// Add a category
export const addCategory = async (
  restaurantId: string,
  name: string
) => {

  const restaurant = await RestaurantModel.findOneAndUpdate(
    {
      _id: restaurantId,
      categories: { $ne: name },
    },
    {
      $addToSet: {
        categories: name,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (restaurant) {
    return {
      status: 'success',
      categories: restaurant.categories,
    } as const;
  }

  const existing = await RestaurantModel.exists({
    _id: restaurantId,
  });

  if (!existing) {
    return {
      status: 'restaurant_not_found',
    } as const;
  }

  return {
    status: 'duplicate_category',
  } as const;
};

// Rename an unused category
export const renameCategory = async (
  restaurantId: string,
  oldName: string,
  newName: string
) => {

  const restaurant =
    await RestaurantModel.findById(restaurantId).lean();

  if (!restaurant) {
    return {
      status: 'restaurant_not_found',
    } as const;
  }

  if (!restaurant.categories.includes(oldName)) {
    return {
      status: 'category_not_found',
    } as const;
  }

  if (oldName === newName) {
    return {
      status: 'success',
      categories: restaurant.categories,
    } as const;
  }

  if (restaurant.categories.includes(newName)) {
    return {
      status: 'duplicate_category',
    } as const;
  }

  const itemsExist = await MenuItemModel.exists({
    restaurantId,
    category: oldName,
  });

  if (itemsExist) {
    return {
      status: 'category_in_use',
    } as const;
  }

  const categories = restaurant.categories.map(
    (category) =>
      category === oldName ? newName : category
  );

  const updated = await RestaurantModel.findOneAndUpdate(
    {
      _id: restaurantId,
      categories: restaurant.categories,
    },
    {
      $set: { categories },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!updated) {
    return {
      status: 'category_conflict',
    } as const;
  }

  return {
    status: 'success',
    categories: updated.categories,
  } as const;
};

// Delete an unused category
export const deleteCategory = async (
  restaurantId: string,
  name: string
) => {

  const restaurant =
    await RestaurantModel.findById(restaurantId).lean();

  if (!restaurant) {
    return {
      status: 'restaurant_not_found',
    } as const;
  }

  if (!restaurant.categories.includes(name)) {
    return {
      status: 'category_not_found',
    } as const;
  }

  const itemsExist = await MenuItemModel.exists({
    restaurantId,
    category: name,
  });

  if (itemsExist) {
    return {
      status: 'category_in_use',
    } as const;
  }

  const updated = await RestaurantModel.findOneAndUpdate(
    {
      _id: restaurantId,
      categories: restaurant.categories,
    },
    {
      $pull: {
        categories: name,
      },
    },
    {
      new: true,
      runValidators: true,
    }
  );

  if (!updated) {
    return {
      status: 'category_conflict',
    } as const;
  }

  return {
    status: 'success',
    categories: updated.categories,
  } as const;
};
