"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { z } from "zod";
import { setUnauthorizedListener } from "@/lib/api/client";
import { orderApi } from "@/lib/api/order-api";
import {
  UserSchema,
  type LoginInput,
  type RegisterInput,
  type User,
} from "@/lib/schemas/inventory";

const SESSION_STORAGE_KEY = "stockflow.session.v1";

const StoredSessionSchema = z.object({
  token: z.string().min(1),
  user: UserSchema,
});

interface AuthContextValue {
  user: User | null;
  token: string | null;
  isAdmin: boolean;
  isLoading: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredSession(): { token: string; user: User } | null {
  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = StoredSessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function writeStoredSession(token: string, user: User): void {
  try {
    // shortcut: JWT stored in versioned localStorage key because Go/FastAPI use Bearer header auth; migrate to HttpOnly cookie BFF if adding server proxy
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ token, user }));
  } catch {
    // Ignore storage write restriction
  }
}

function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearSessionAndRedirect = useCallback(() => {
    clearStoredSession();
    setToken(null);
    setUser(null);
    queryClient.clear();
    router.replace("/login");
  }, [queryClient, router]);

  useEffect(() => {
    setUnauthorizedListener(clearSessionAndRedirect);
    return () => setUnauthorizedListener(null);
  }, [clearSessionAndRedirect]);

  useEffect(() => {
    let active = true;
    const stored = readStoredSession();
    if (!stored) {
      setIsLoading(false);
      return;
    }

    setToken(stored.token);
    setUser(stored.user);

    orderApi
      .me(stored.token)
      .then((res) => {
        if (!active) return;
        setUser(res.data);
        writeStoredSession(stored.token, res.data);
      })
      .catch(() => {
        if (!active) return;
        clearStoredSession();
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (input: LoginInput) => {
      const res = await orderApi.login(input);
      writeStoredSession(res.data.access_token, res.data.user);
      setToken(res.data.access_token);
      setUser(res.data.user);
      queryClient.clear();
      router.push("/");
    },
    [queryClient, router],
  );

  const register = useCallback(async (input: RegisterInput) => {
    await orderApi.register(input);
  }, []);

  const logout = useCallback(() => {
    clearSessionAndRedirect();
  }, [clearSessionAndRedirect]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isAdmin: user?.role === "admin",
        isLoading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
