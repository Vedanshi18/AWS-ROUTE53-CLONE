"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ApiError,
  getMeRequest,
  loginRequest,
  logoutRequest,
  type UserProfile,
} from "@/lib/api";
import { loginAndVerifySession } from "@/lib/auth-session";

type AuthStatus = "loading" | "authenticated" | "unauthenticated";

type AuthContextValue = {
  user: UserProfile | null;
  status: AuthStatus;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [status, setStatus] = useState<AuthStatus>("loading");

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    // Prevent infinite "Checking session…" when the API hangs or is unreachable.
    const timeoutId = window.setTimeout(() => controller.abort(), 10_000);

    async function bootstrapSession() {
      try {
        const profile = await getMeRequest({ signal: controller.signal });
        if (!cancelled) {
          setUser(profile);
          setStatus("authenticated");
        }
      } catch (error) {
        if (!cancelled) {
          setUser(null);
          setStatus("unauthenticated");
          if (
            !(
              error instanceof ApiError &&
              (error.status === 401 || error.status === 0)
            )
          ) {
            // Keep unauthenticated; non-401 errors still mean no usable session UI-side.
            console.error(error);
          }
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    void bootstrapSession();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timeoutId);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const profile = await loginAndVerifySession({
        email,
        password,
        loginRequest,
        getMeRequest,
      });
      setUser(profile);
      setStatus("authenticated");
    } catch (error) {
      setUser(null);
      setStatus("unauthenticated");
      throw error;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      setUser(null);
      setStatus("unauthenticated");
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      status,
      login,
      logout,
    }),
    [user, status, login, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
