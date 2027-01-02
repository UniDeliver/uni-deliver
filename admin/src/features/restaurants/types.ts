export interface Restaurant {
  id: string;
  name: string;
  phone: string;
  address: string;
  area: string;
  categories: string[];
  imageUrl?: string;
  imagePublicId?: string;
  isActive: boolean;
  isOpen: boolean;
  sortOrder: number;
}

export type RestaurantFields = Omit<Restaurant, 'id'>;
