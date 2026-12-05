import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

type Cart = {
  quantities: Record<string, number>;
  setQuantity: (id: string, quantity: number) => void;
  clear: () => void;
};
export const useCart = create<Cart>()(
  persist(
    (set) => ({
      quantities: {},
      setQuantity: (id, quantity) =>
        set((state) => {
          const quantities = { ...state.quantities };
          if (quantity <= 0) delete quantities[id];
          else quantities[id] = Math.min(99, Math.floor(quantity));
          return { quantities };
        }),
      clear: () => set({ quantities: {} }),
    }),
    { name: 'instasupply-cart', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
