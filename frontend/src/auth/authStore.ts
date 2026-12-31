import { create } from "zustand";
import { persist } from "zustand/middleware";

const AUTH_STORAGE_KEY = "quizchef.auth.v1";

/**
 * Authentication state — the one piece of server-issued state Zustand owns
 * (RFC-009 state ownership). Holds only the JWT and the session-expired
 * flag; who the user *is* lives in TanStack Query (useCurrentUser), never
 * duplicated here.
 *
 * The token persists to localStorage so a refresh keeps the login. The JWT
 * is session-bound server-side (RFC-002): revoking the identity session
 * invalidates it regardless of what the browser still holds.
 */
interface AuthState {
  token: string | null;
  /** True when the backend rejected the token (401) — shown on the login page. */
  sessionExpired: boolean;
  signIn: (token: string) => void;
  signOut: () => void;
  /** Ends the session `rejectedToken` belongs to; a no-op if a newer one has replaced it. */
  expireSession: (rejectedToken: string) => void;
  acknowledgeSessionExpired: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      sessionExpired: false,
      signIn: (token) => set({ token, sessionExpired: false }),
      signOut: () => set({ token: null, sessionExpired: false }),
      expireSession: (rejectedToken) =>
        set((state) =>
          state.token === rejectedToken ? { token: null, sessionExpired: true } : state
        ),
      acknowledgeSessionExpired: () => set({ sessionExpired: false })
    }),
    {
      name: AUTH_STORAGE_KEY,
      partialize: (state) => ({ token: state.token })
    }
  )
);

/**
 * Tabs share one stored token but each holds its own copy in memory, and a
 * login revokes the previous session (RFC-002). Without this, a tab still
 * holding the old token would have it rejected and then erase the new one
 * from storage. Returns the function that stops listening.
 */
export function followAuthAcrossTabs(): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== AUTH_STORAGE_KEY) {
      return;
    }
    void useAuthStore.persist.rehydrate();
    if (useAuthStore.getState().token !== null) {
      useAuthStore.getState().acknowledgeSessionExpired();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => window.removeEventListener("storage", onStorage);
}

export function useIsAuthenticated(): boolean {
  return useAuthStore((state) => state.token !== null);
}
