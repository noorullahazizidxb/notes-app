import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export type AuthUser = {
  id: string;
  email: string;
  name: string | null;
  googleLinked?: boolean;
};

type AuthState = {
  user: AuthUser | null;
  /** Only set for sessions created before the httpOnly cookie; dropped once the cookie is issued. */
  token: string | null;
  sessionExpired: boolean;
  /** Sign-out happened offline; the server cookie still needs clearing. */
  logoutPending: boolean;
  setAuth: (user: AuthUser) => void;
  clearAuth: (logoutPending?: boolean) => void;
  expireSession: () => void;
};

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      user: null,
      token: null,
      sessionExpired: false,
      logoutPending: false,
      setAuth: (user) => set({ user, token: null, sessionExpired: false, logoutPending: false }),
      clearAuth: (logoutPending = false) => set({ user: null, token: null, sessionExpired: false, logoutPending }),
      expireSession: () => {
        if (get().user) set({ user: null, token: null, sessionExpired: true });
      },
    }),
    {
      name: 'auth-storage',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ user, token, logoutPending }) => ({ user, token, logoutPending }),
    }
  )
);
