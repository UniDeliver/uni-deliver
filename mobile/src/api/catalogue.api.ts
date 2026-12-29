import { apiClient } from './client';

export interface CatalogueRestaurantDto {
  _id: string;
  name: string;
  phone: string;
  address: string;
  area: string;
  categories: string[];
  imageUrl?: string;
  isActive: boolean;
  isOpen: boolean;
  sortOrder: number;
}

export interface CatalogueMenuItemDto {
  _id: string;
  restaurantId: string;
  name: string;
  description?: string;
  category: string;
  price: number; // integer LKR cents
  imageUrl?: string;
  isAvailable: boolean;
}

export interface CatalogueMenuGroupDto {
  category: string;
  items: CatalogueMenuItemDto[];
}

export const catalogueApi = {
  /** GET /restaurants */
  listRestaurants: (params: { search?: string; category?: string; page?: number; limit?: number } = {}) => {
    const qs = new URLSearchParams();
    if (params.search?.trim()) qs.set('search', params.search.trim());
    if (params.category?.trim()) qs.set('category', params.category.trim());
    if (params.page) qs.set('page', String(params.page));
    if (params.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs}` : '';
    return apiClient<CatalogueRestaurantDto[]>(`/restaurants${suffix}`, { method: 'GET', skipAuth: true });
  },

  /** GET /restaurants/:id */
  getRestaurantById: (id: string) =>
    apiClient<CatalogueRestaurantDto>(`/restaurants/${encodeURIComponent(id)}`, {
      method: 'GET',
      skipAuth: true,
    }),

  /** GET /restaurants/:id/menu */
  getRestaurantMenu: (id: string) =>
    apiClient<CatalogueMenuGroupDto[]>(`/restaurants/${encodeURIComponent(id)}/menu`, {
      method: 'GET',
      skipAuth: true,
    }),
};
