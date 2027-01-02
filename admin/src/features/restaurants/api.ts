import type {
  CreateRestaurantInput,
  UpdateRestaurantInput,
} from '@unideliver/shared';
import { adminApiClient, adminApiPage } from '../../lib/api';
import type { Restaurant } from './types';

interface RestaurantApiDto {
  _id: string;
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

interface ImageUploadResponse {
  imageUrl: string;
  publicId: string;
}

const PAGE_LIMIT = 100;

function toRestaurant(dto: RestaurantApiDto): Restaurant {
  return {
    id: dto._id,
    name: dto.name,
    phone: dto.phone,
    address: dto.address,
    area: dto.area,
    categories: dto.categories,
    imageUrl: dto.imageUrl,
    imagePublicId: dto.imagePublicId,
    isActive: dto.isActive,
    isOpen: dto.isOpen,
    sortOrder: dto.sortOrder,
  };
}

export const restaurantsApi = {
  async list(token: string | null): Promise<Restaurant[]> {
    const firstPage = await adminApiPage<RestaurantApiDto[]>(
      `/admin/restaurants?page=1&limit=${PAGE_LIMIT}`,
      token,
    );
    const restaurants = [...firstPage.data];
    const pageCount = Math.ceil(firstPage.meta.total / PAGE_LIMIT);

    for (let page = 2; page <= pageCount; page += 1) {
      const result = await adminApiPage<RestaurantApiDto[]>(
        `/admin/restaurants?page=${page}&limit=${PAGE_LIMIT}`,
        token,
      );
      restaurants.push(...result.data);
    }

    return restaurants.map(toRestaurant);
  },

  async create(token: string | null, input: CreateRestaurantInput): Promise<Restaurant> {
    const dto = await adminApiClient<RestaurantApiDto>('/admin/restaurants', token, {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return toRestaurant(dto);
  },

  async update(
    token: string | null,
    id: string,
    input: UpdateRestaurantInput,
  ): Promise<Restaurant> {
    const dto = await adminApiClient<RestaurantApiDto>(
      `/admin/restaurants/${encodeURIComponent(id)}`,
      token,
      { method: 'PATCH', body: JSON.stringify(input) },
    );
    return toRestaurant(dto);
  },

  async deactivate(token: string | null, id: string): Promise<Restaurant> {
    const dto = await adminApiClient<RestaurantApiDto>(
      `/admin/restaurants/${encodeURIComponent(id)}`,
      token,
      { method: 'DELETE' },
    );
    return toRestaurant(dto);
  },

  async setAvailability(token: string | null, id: string, isOpen: boolean): Promise<Restaurant> {
    const dto = await adminApiClient<RestaurantApiDto>(
      `/admin/restaurants/${encodeURIComponent(id)}/availability`,
      token,
      { method: 'PATCH', body: JSON.stringify({ isOpen }) },
    );
    return toRestaurant(dto);
  },

  getCategories(token: string | null, id: string): Promise<string[]> {
    return adminApiClient<string[]>(`/admin/restaurants/${encodeURIComponent(id)}/categories`, token);
  },

  addCategory(token: string | null, id: string, name: string): Promise<string[]> {
    return adminApiClient<string[]>(`/admin/restaurants/${encodeURIComponent(id)}/categories`, token, {
      method: 'POST',
      body: JSON.stringify({ name }),
    });
  },

  deleteCategory(token: string | null, id: string, name: string): Promise<string[]> {
    return adminApiClient<string[]>(
      `/admin/restaurants/${encodeURIComponent(id)}/categories/${encodeURIComponent(name)}`,
      token,
      { method: 'DELETE' },
    );
  },

  uploadImage(token: string | null, file: File): Promise<ImageUploadResponse> {
    const body = new FormData();
    body.append('image', file);
    body.append('folder', 'restaurants');
    return adminApiClient<ImageUploadResponse>('/admin/uploads/image', token, {
      method: 'POST',
      body,
    });
  },
};
