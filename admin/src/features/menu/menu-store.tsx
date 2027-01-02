'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { MOCK_RESTAURANTS } from '../restaurants/data/mock-restaurants';
import type { Restaurant } from '../restaurants/types';
import { MOCK_MENU_ITEMS } from './data/mock-menu-items';
import type { MenuItem, MenuItemFields } from './types';

interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'error';
}

interface MenuStoreValue {
  restaurants: Restaurant[];
  menuItems: MenuItem[];
  notify: (text: string, tone?: ToastMessage['tone']) => void;
  createMenuItem: (restaurantId: string, fields: MenuItemFields) => boolean;
  updateMenuItem: (restaurantId: string, itemId: string, fields: MenuItemFields) => boolean;
  deleteMenuItem: (restaurantId: string, itemId: string) => boolean;
  setMenuItemAvailability: (restaurantId: string, itemId: string, isAvailable: boolean) => void;
  addCategory: (restaurantId: string, name: string) => boolean;
  renameCategory: (restaurantId: string, oldName: string, newName: string) => boolean;
  deleteCategory: (restaurantId: string, name: string) => boolean;
}

const MenuStore = createContext<MenuStoreValue | null>(null);

export function MenuProvider({ children }: { children: React.ReactNode }) {
  const [restaurants, setRestaurants] = useState(() => (
    MOCK_RESTAURANTS.map(restaurant => ({ ...restaurant, categories: [...restaurant.categories] }))
  ));
  const [menuItems, setMenuItems] = useState(MOCK_MENU_ITEMS);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const notify = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(
      () => setToast(current => current?.id === toast.id ? null : current),
      3200,
    );
    return () => window.clearTimeout(timer);
  }, [toast]);

  const createMenuItem = useCallback((restaurantId: string, fields: MenuItemFields) => {
    const restaurant = restaurants.find(item => item.id === restaurantId);
    if (!restaurant || !restaurant.categories.includes(fields.category)) {
      notify('Choose a category belonging to this restaurant.', 'error');
      return false;
    }

    setMenuItems(current => [{
      ...fields,
      _id: `menu-item-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      restaurantId,
    }, ...current]);
    notify(`${fields.name} was added to the local menu.`);
    return true;
  }, [notify, restaurants]);

  const updateMenuItem = useCallback((restaurantId: string, itemId: string, fields: MenuItemFields) => {
    const exists = menuItems.some(item => item._id === itemId && item.restaurantId === restaurantId);
    const restaurant = restaurants.find(item => item.id === restaurantId);
    if (!exists || !restaurant || !restaurant.categories.includes(fields.category)) {
      notify('The menu item or category is no longer available.', 'error');
      return false;
    }

    setMenuItems(current => current.map(item => (
      item._id === itemId && item.restaurantId === restaurantId ? { ...item, ...fields } : item
    )));
    notify('Menu item changes were saved locally.');
    return true;
  }, [menuItems, notify, restaurants]);

  const deleteMenuItem = useCallback((restaurantId: string, itemId: string) => {
    const item = menuItems.find(candidate => candidate._id === itemId && candidate.restaurantId === restaurantId);
    if (!item) {
      notify('That menu item is no longer available.', 'error');
      return false;
    }
    setMenuItems(current => current.filter(candidate => candidate._id !== itemId));
    notify(`${item.name} was removed from the local menu.`);
    return true;
  }, [menuItems, notify]);

  const setMenuItemAvailability = useCallback((restaurantId: string, itemId: string, isAvailable: boolean) => {
    const item = menuItems.find(candidate => candidate._id === itemId && candidate.restaurantId === restaurantId);
    if (!item) {
      notify('That menu item is no longer available.', 'error');
      return;
    }
    setMenuItems(current => current.map(candidate => (
      candidate._id === itemId && candidate.restaurantId === restaurantId
        ? { ...candidate, isAvailable }
        : candidate
    )));
    notify(`${item.name} is now ${isAvailable ? 'available' : 'unavailable'}.`);
  }, [menuItems, notify]);

  const addCategory = useCallback((restaurantId: string, rawName: string) => {
    const restaurant = restaurants.find(item => item.id === restaurantId);
    const name = rawName.trim();
    if (!restaurant) {
      notify('That restaurant is no longer available.', 'error');
      return false;
    }
    if (!name || restaurant.categories.some(category => category.toLowerCase() === name.toLowerCase())) {
      notify('Enter a unique category name.', 'error');
      return false;
    }
    setRestaurants(current => current.map(item => (
      item.id === restaurantId ? { ...item, categories: [...item.categories, name] } : item
    )));
    notify(`${name} was added to this restaurant.`);
    return true;
  }, [notify, restaurants]);

  const renameCategory = useCallback((restaurantId: string, oldName: string, rawName: string) => {
    const restaurant = restaurants.find(item => item.id === restaurantId);
    const newName = rawName.trim();
    if (!restaurant || !restaurant.categories.includes(oldName)) {
      notify('That category is no longer available.', 'error');
      return false;
    }
    if (!newName) {
      notify('Enter a category name.', 'error');
      return false;
    }
    if (newName === oldName) return true;
    if (restaurant.categories.some(category => category !== oldName && category.toLowerCase() === newName.toLowerCase())) {
      notify('A category with that name already exists.', 'error');
      return false;
    }
    if (menuItems.some(item => item.restaurantId === restaurantId && item.category === oldName)) {
      notify('Reassign menu items before renaming this category.', 'error');
      return false;
    }
    setRestaurants(current => current.map(item => (
      item.id === restaurantId
        ? { ...item, categories: item.categories.map(category => category === oldName ? newName : category) }
        : item
    )));
    notify(`${oldName} was renamed to ${newName}.`);
    return true;
  }, [menuItems, notify, restaurants]);

  const deleteCategory = useCallback((restaurantId: string, name: string) => {
    const restaurant = restaurants.find(item => item.id === restaurantId);
    if (!restaurant || !restaurant.categories.includes(name)) {
      notify('That category is no longer available.', 'error');
      return false;
    }
    if (menuItems.some(item => item.restaurantId === restaurantId && item.category === name)) {
      notify('Reassign menu items before deleting this category.', 'error');
      return false;
    }
    setRestaurants(current => current.map(item => (
      item.id === restaurantId
        ? { ...item, categories: item.categories.filter(category => category !== name) }
        : item
    )));
    notify(`${name} was removed from this restaurant.`);
    return true;
  }, [menuItems, notify, restaurants]);

  return (
    <MenuStore.Provider value={{
      restaurants,
      menuItems,
      notify,
      createMenuItem,
      updateMenuItem,
      deleteMenuItem,
      setMenuItemAvailability,
      addCategory,
      renameCategory,
      deleteCategory,
    }}>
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
    </MenuStore.Provider>
  );
}

export function useMenuStore(): MenuStoreValue {
  const store = useContext(MenuStore);
  if (!store) throw new Error('useMenuStore must be used inside MenuProvider');
  return store;
}
