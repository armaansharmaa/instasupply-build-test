import { create } from 'zustand';
import type { Challenge } from './api';

type State = {
  challenge: Challenge | null;
  purpose: 'login' | 'enroll' | null;
  phone?: string;
  setChallenge: (challenge: Challenge, purpose: 'login' | 'enroll', phone?: string) => void;
  clear: () => void;
};
export const useChallenge = create<State>((set) => ({
  challenge: null,
  purpose: null,
  setChallenge: (challenge, purpose, phone) => set({ challenge, purpose, phone }),
  clear: () => set({ challenge: null, purpose: null, phone: undefined }),
}));
