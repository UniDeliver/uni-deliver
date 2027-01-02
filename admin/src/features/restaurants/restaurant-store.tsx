'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { MOCK_RESTAURANTS } from './data/mock-restaurants';
import type { Restaurant, RestaurantFields } from './types';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
}

interface RestaurantStoreValue {
  restaurants: Restaurant[];
  createRestaurant: (fields: RestaurantFields) => Restaurant;
  updateRestaurant: (id: string, fields: RestaurantFields) => boolean;
  setRestaurantActive: (id: string, isActive: boolean) => void;
  setRestaurantOpen: (id: string, isOpen: boolean) => void;
  notify: (text: string, tone?: ToastMessage['tone']) => void;
}

const RestaurantStore = createContext<RestaurantStoreValue | null>(null);

export function RestaurantProvider({ children }: { children: React.ReactNode }) {
  const [restaurants, setRestaurants] = useState(MOCK_RESTAURANTS);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(current => current?.id === toast.id ? null : current), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const createRestaurant = useCallback((fields: RestaurantFields) => {
    const restaurant: Restaurant = {
      ...fields,
      id: `restaurant-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    };
    setRestaurants(current => [restaurant, ...current]);
    notify(`${restaurant.name} was added to this demo session.`);
    return restaurant;
  }, [notify]);

  const updateRestaurant = useCallback((id: string, fields: RestaurantFields) => {
    const updated = restaurants.some(restaurant => restaurant.id === id);
    if (updated) {
      setRestaurants(current => current.map(restaurant => (
        restaurant.id === id ? { ...restaurant, ...fields } : restaurant
      )));
    }
    if (updated) notify('Restaurant changes were saved in this demo session.');
    else notify('That restaurant is no longer available.', 'error');
    return updated;
  }, [notify, restaurants]);

  const setRestaurantActive = useCallback((id: string, isActive: boolean) => {
    const restaurant = restaurants.find(item => item.id === id);
    if (!restaurant) {
      notify('That restaurant is no longer available.', 'error');
      return;
    }
    setRestaurants(current => current.map(item => item.id === id ? { ...item, isActive } : item));
    notify(isActive ? `${restaurant.name} is active again.` : `${restaurant.name} was deactivated.`);
  }, [notify, restaurants]);

  const setRestaurantOpen = useCallback((id: string, isOpen: boolean) => {
    const restaurant = restaurants.find(item => item.id === id);
    if (!restaurant) {
      notify('That restaurant is no longer available.', 'error');
      return;
    }
    setRestaurants(current => current.map(item => item.id === id ? { ...item, isOpen } : item));
    notify(`${restaurant.name} is now ${isOpen ? 'open' : 'closed'} for ordering.`);
  }, [notify, restaurants]);

  return (
    <RestaurantStore.Provider
      value={{ restaurants, createRestaurant, updateRestaurant, setRestaurantActive, setRestaurantOpen, notify }}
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
