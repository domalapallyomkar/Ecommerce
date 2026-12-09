import React, { createContext, useContext, useState } from 'react';
import { Product } from '../types';

export interface CartLine {
  product: Product;
  quantity: number;
}

interface CartContextValue {
  items: CartLine[];
  addItem: (product: Product, qty?: number) => void;
  updateQty: (productId: string, qty: number) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
  totalCount: number;
  subtotalCents: number;
}

const CartContext = createContext<CartContextValue | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<CartLine[]>([]);

  const maxAllowedFor = (product: Product) => {
    const stockCap = product.trackInventory === false ? Infinity : product.stockQty;
    const vendorCap = product.maxOrderQty != null ? product.maxOrderQty : Infinity;
    return Math.min(stockCap, vendorCap);
  };

  const addItem = (product: Product, qty = 1) => {
    const cap = maxAllowedFor(product);
    setItems((prev) => {
      const existing = prev.find((line) => line.product.id === product.id);
      if (existing) {
        return prev.map((line) =>
          line.product.id === product.id
            ? {
                ...line,
                quantity: Math.min(line.quantity + qty, cap),
              }
            : line,
        );
      }
      return [...prev, { product, quantity: Math.min(qty, cap) }];
    });
  };

  const updateQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      removeItem(productId);
      return;
    }
    setItems((prev) =>
      prev.map((line) =>
        line.product.id === productId
          ? {
              ...line,
              quantity: Math.min(qty, maxAllowedFor(line.product)),
            }
          : line,
      ),
    );
  };

  const removeItem = (productId: string) => {
    setItems((prev) => prev.filter((line) => line.product.id !== productId));
  };

  const clearCart = () => setItems([]);

  const totalCount = items.reduce((sum, line) => sum + line.quantity, 0);
  const subtotalCents = items.reduce(
    (sum, line) => sum + line.product.priceCents * line.quantity,
    0,
  );

  return (
    <CartContext.Provider
      value={{
        items,
        addItem,
        updateQty,
        removeItem,
        clearCart,
        totalCount,
        subtotalCents,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart must be used inside CartProvider');
  return ctx;
}
