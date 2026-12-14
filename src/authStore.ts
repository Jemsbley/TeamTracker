import { create } from 'zustand';
import { auth, me, type AuthUser } from './api/endpoints';
import { getToken, setToken } from './api/client';
import { hydrateSettings } from './settingsStore';
import { flushPendingDeletes } from './store';

type Status = 'loading' | 'authenticated' | 'unauthenticated' | 'guest';

type AuthState = {
  status: Status;
  user: AuthUser | null;
  /** Last network-level error (login failure, network down, etc). */
  error: string | null;
  /** Verify any stored token by fetching /me. Call once on app boot. */
  init: () => Promise<void>;
  /** Sign in / sign up with a Google ID token credential. */
  loginWithGoogle: (credential: string) => Promise<void>;
  /** Replace the cached user (e.g. after updating the username). */
  setUser: (user: AuthUser) => void;
  /** Enter read-only "window shopping" mode with locally-generated sample data. */
  enterGuestMode: () => void;
  logout: () => void;
};

export const useAuth = create<AuthState>((set) => ({
  status: getToken() ? 'loading' : 'unauthenticated',
  user: null,
  error: null,

  init: async () => {
    if (!getToken()) {
      set({ status: 'unauthenticated', user: null });
      return;
    }
    try {
      const u = await me.get();
      hydrateSettings(u.settings, true);
      set({
        status: 'authenticated',
        user: {
          id: u.id,
          email: u.email,
          username: u.username,
          accountType: u.accountType,
        },
      });
    } catch {
      setToken(null);
      set({ status: 'unauthenticated', user: null });
    }
  },

  loginWithGoogle: async (credential) => {
    set({ error: null });
    try {
      const r = await auth.google(credential);
      setToken(r.token);
      hydrateSettings(r.user.settings, true);
      set({ status: 'authenticated', user: r.user, error: null });
    } catch (e) {
      set({ error: (e as Error).message });
      throw e;
    }
  },

  setUser: (user) => set({ user }),

  enterGuestMode: () => set({ status: 'guest', user: null, error: null }),

  logout: () => {
    // Deletes still in their undo window go out while the token is valid.
    flushPendingDeletes();
    setToken(null);
    hydrateSettings(null, false);
    set({ status: 'unauthenticated', user: null, error: null });
  },
}));
