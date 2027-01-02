export interface MenuItem {
  _id: string;
  restaurantId: string;
  name: string;
  description?: string;
  category: string;
  price: number;
  imageUrl?: string;
  isAvailable: boolean;
}

export type MenuItemFields = Omit<MenuItem, '_id' | 'restaurantId'>;
