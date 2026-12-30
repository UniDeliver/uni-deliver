import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@/features/auth';

export interface CartItem {
  menuItemId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  unitPrice: number; // LKR integer minor units (cents), e.g., 65000 = LKR 650.00
  quantity: number;
}

interface CartContextValue {
  items: CartItem[];
  restaurantId: string | null;
  restaurantName: string | null;
  itemCount: number;
  itemsSubtotal: number; // cents
  estimatedDeliveryFee: number; // cents (placeholder until KIR-2 live fee API)
  estimatedTotal: number; // cents
  addItem: (item: Omit<CartItem, 'quantity'>, quantity?: number) => { ok: boolean; conflict?: boolean };
  replaceCartWithItem: (item: Omit<CartItem, 'quantity'>, quantity?: number) => void;
  updateQuantity: (menuItemId: string, quantity: number) => void;
  removeItem: (menuItemId: string) => void;
  clearCart: () => void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

const ESTIMATED_DELIVERY_FEE_CENTS = 10000; // LKR 100.00 placeholder

export function CartProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [items, setItems] = useState<CartItem[]>([]);
  const lastUserIdRef = useRef<string | null>(user?.id ?? null);

  // Clear basket whenever the signed-in user logs out or switches accounts
  useEffect(() => {
    const nextUserId = user?.id ?? null;
    if (lastUserIdRef.current !== nextUserId) {
      setItems([]);
      lastUserIdRef.current = nextUserId;
    }
  }, [user?.id]);

  const restaurantId = items.length > 0 ? items[0].restaurantId : null;
  const restaurantName = items.length > 0 ? items[0].restaurantName : null;

  const addItem = (item: Omit<CartItem, 'quantity'>, quantity = 1) => {
    const validQty = Math.max(1, Math.min(50, Math.floor(quantity)));
    if (restaurantId && restaurantId !== item.restaurantId) {
      return { ok: false, conflict: true };
    }

    setItems((prev) => {
      const existing = prev.find((i) => i.menuItemId === item.menuItemId);
      if (existing) {
        return prev.map((i) =>
          i.menuItemId === item.menuItemId
            ? { ...i, quantity: Math.min(50, i.quantity + validQty) }
            : i,
        );
      }
      return [...prev, { ...item, quantity: validQty }];
    });

    return { ok: true };
  };

  const replaceCartWithItem = (item: Omit<CartItem, 'quantity'>, quantity = 1) => {
    const validQty = Math.max(1, Math.min(50, Math.floor(quantity)));
    setItems([{ ...item, quantity: validQty }]);
  };

  const updateQuantity = (menuItemId: string, quantity: number) => {
    const nextQty = Math.floor(quantity);
    if (nextQty <= 0) {
      setItems((prev) => prev.filter((i) => i.menuItemId !== menuItemId));
      return;
    }
    setItems((prev) =>
      prev.map((i) =>
        i.menuItemId === menuItemId ? { ...i, quantity: Math.min(50, nextQty) } : i,
      ),
    );
  };

  const removeItem = (menuItemId: string) => {
    setItems((prev) => prev.filter((i) => i.menuItemId !== menuItemId));
  };

  const clearCart = () => setItems([]);

  const summary = useMemo(() => {
    const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
    const itemsSubtotal = items.reduce((sum, i) => sum + i.unitPrice * i.quantity, 0);
    const estimatedDeliveryFee = items.length > 0 ? ESTIMATED_DELIVERY_FEE_CENTS : 0;
    const estimatedTotal = itemsSubtotal + estimatedDeliveryFee;
    return { itemCount, itemsSubtotal, estimatedDeliveryFee, estimatedTotal };
  }, [items]);

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      restaurantId,
      restaurantName,
      ...summary,
      addItem,
      replaceCartWithItem,
      updateQuantity,
      removeItem,
      clearCart,
    }),
    [items, restaurantId, restaurantName, summary],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return ctx;
}