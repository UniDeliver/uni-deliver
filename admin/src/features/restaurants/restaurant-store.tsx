'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UpdateRestaurantInput } from '@unideliver/shared';
import { useAdminAuth } from '../../context/AdminAuthContext';
import { restaurantsApi } from './api';
import type { Restaurant, RestaurantFields } from './types';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
}

interface RestaurantStoreValue {
  restaurants: Restaurant[];
  loading: boolean;
  error: Error | null;
  reload: () => Promise<void>;
  createRestaurant: (fields: RestaurantFields) => Promise<Restaurant>;
  updateRestaurant: (id: string, fields: RestaurantFields, clearImage?: boolean) => Promise<boolean>;
  setRestaurantActive: (id: string, isActive: boolean) => Promise<void>;
  setRestaurantOpen: (id: string, isOpen: boolean) => Promise<void>;
}

const RestaurantStore = createContext<RestaurantStoreValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : 'Restaurant request failed.';
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(errorMessage(error));
}

export function RestaurantProvider({ children }: { children: React.ReactNode }) {
  const { token } = useAdminAuth();
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setRestaurants(await restaurantsApi.list(token));
    } catch (requestError: unknown) {
      setError(toError(requestError));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    let active = true;
    restaurantsApi.list(token)
      .then(result => {
        if (active) {
          setRestaurants(result);
          setError(null);
        }
      })
      .catch((requestError: unknown) => {
        if (active) setError(toError(requestError));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast(current => current?.id === toast.id ? null : current),
      3200,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  const replaceRestaurant = useCallback((restaurant: Restaurant) => {
    setRestaurants(current => current.some(item => item.id === restaurant.id)
      ? current.map(item => item.id === restaurant.id ? restaurant : item)
      : [restaurant, ...current]);
  }, []);

  const createRestaurant = useCallback(async (fields: RestaurantFields) => {
    const restaurant = await restaurantsApi.create(token, fields);
    replaceRestaurant(restaurant);
    notify(`${restaurant.name} was added.`);
    await reload();
    return restaurant;
  }, [notify, reload, replaceRestaurant, token]);

  const updateRestaurant = useCallback(async (
    id: string,
    fields: RestaurantFields,
    clearImage = false,
  ) => {
    const current = restaurants.find(item => item.id === id);
    if (!current) throw new Error('That restaurant is no longer available. Refresh and try again.');

    try {
      const isDeactivating = current.isActive && !fields.isActive;
      const input: UpdateRestaurantInput = {
        name: fields.name,
        phone: fields.phone,
        address: fields.address,
        area: fields.area,
        sortOrder: fields.sortOrder,
        ...(!isDeactivating && { isActive: fields.isActive }),
        ...(clearImage
          ? { imageUrl: null }
          : fields.imageUrl !== current.imageUrl || fields.imagePublicId !== current.imagePublicId
            ? {
                imageUrl: fields.imageUrl,
                ...(fields.imagePublicId ? { imagePublicId: fields.imagePublicId } : {}),
              }
            : {}),
      };

      let updated = await restaurantsApi.update(token, id, input);
      if (isDeactivating) updated = await restaurantsApi.deactivate(token, id);

      const categories = await restaurantsApi.getCategories(token, id);
      for (const category of fields.categories) {
        if (!categories.includes(category)) await restaurantsApi.addCategory(token, id, category);
      }
      for (const category of categories) {
        if (!fields.categories.includes(category)) await restaurantsApi.deleteCategory(token, id, category);
      }

      if (fields.isActive && fields.isOpen !== updated.isOpen) {
        updated = await restaurantsApi.setAvailability(token, id, fields.isOpen);
      } else if (!fields.isActive) {
        updated = { ...updated, isOpen: false };
      }

      updated = { ...updated, categories: [...fields.categories] };
      replaceRestaurant(updated);
      notify(`${updated.name} changes were saved.`);
      await reload();
      return true;
    } catch (requestError: unknown) {
      await reload();
      throw requestError;
    }
  }, [notify, reload, replaceRestaurant, restaurants, token]);

  const setRestaurantActive = useCallback(async (id: string, isActive: boolean) => {
    try {
      const restaurant = isActive
        ? await restaurantsApi.update(token, id, { isActive: true })
        : await restaurantsApi.deactivate(token, id);
      replaceRestaurant(restaurant);
      notify(isActive ? `${restaurant.name} is active again.` : `${restaurant.name} was deactivated.`);
      await reload();
    } catch (requestError: unknown) {
      notify(errorMessage(requestError), 'error');
      await reload();
    }
  }, [notify, reload, replaceRestaurant, token]);

  const setRestaurantOpen = useCallback(async (id: string, isOpen: boolean) => {
    try {
      const restaurant = await restaurantsApi.setAvailability(token, id, isOpen);
      replaceRestaurant(restaurant);
      notify(`${restaurant.name} is now ${restaurant.isOpen ? 'open' : 'closed'} for ordering.`);
      await reload();
    } catch (requestError: unknown) {
      notify(errorMessage(requestError), 'error');
      await reload();
    }
  }, [notify, reload, replaceRestaurant, token]);

  return (
    <RestaurantStore.Provider
      value={{
        restaurants,
        loading,
        error,
        reload,
        createRestaurant,
        updateRestaurant,
        setRestaurantActive,
        setRestaurantOpen,
      }}
    >
      {children}
      {toast && (
        <div
          key={toast.id}
          role={toast.tone === 'error' ? 'alert' : 'status'}
          aria-live={toast.tone === 'error' ? 'assertive' : 'polite'}
          className={`fixed bottom-4 right-4 z-50 max-w-[calc(100vw-2rem)] rounded-2xl px-5 py-3 text-label font-semibold shadow-raised ${
            toast.tone === 'error'
              ? 'bg-danger-container text-on-danger-container'
              : 'bg-brand text-white'
          }`}
        >
          {toast.text}
        </div>
      )}
    </RestaurantStore.Provider>
  );
}

export function useRestaurantStore(): RestaurantStoreValue {
  const store = useContext(RestaurantStore);
  if (!store) throw new Error('useRestaurantStore must be used inside RestaurantProvider');
  return store;
}
