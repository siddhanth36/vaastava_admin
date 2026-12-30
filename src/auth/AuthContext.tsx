import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, UNAUTHORIZED_EVENT } from "../lib/api";

// Capability, permission and role names come from the backend's capability table (generated — see the file header).
// Which capabilities an account holds is decided by the server and delivered in /auth/me; it is never re-derived here.
import type { Capability, Permission, Role } from "./capabilities.generated";
export type { Capability, Permission, Role };
export { ROLE_LABEL } from "./capabilities.generated";
export type Me = { id: string; email: string; fullName: string; role: Role; permissions: Permission[]; capabilities: Capability[] };

type Ctx = {
  status: "loading" | "authenticated" | "anonymous";
  me: Me | null;
  /** Why the admin was signed out (shown on the login page). */
  reason: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  isSuper: boolean;
  isStaff: boolean;
  /** UI convenience only — every request is authorised on the server (and messaging also in the database). */
  can: (c: Capability) => boolean;
};

const AuthCtx = createContext<Ctx | null>(null);
export const useAuth = () => {
  const c = useContext(AuthCtx);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Ctx["status"]>("loading");
  const [me, setMe] = useState<Me | null>(null);
  const [reason, setReason] = useState<string | null>(null);

  // The session lives in an httpOnly cookie; the app only asks the server who it is.
  useEffect(() => {
    api.get<{ admin: Me }>("/api/admin/auth/me").then(
      (r) => {
        setMe(r.admin);
        setStatus("authenticated");
      },
      () => setStatus("anonymous"),
    );
  }, []);

  useEffect(() => {
    const onUnauthorized = (e: Event) => {
      const code = (e as CustomEvent<string>).detail;
      setMe(null);
      setStatus("anonymous");
      setReason(code === "SESSION_EXPIRED" ? "Your session expired. Please sign in again." : "Please sign in to continue.");
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const r = await api.post<{ admin: Me }>("/api/admin/auth/login", { email, password });
    setMe(r.admin);
    setReason(null);
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    await api.post("/api/admin/auth/logout").catch(() => {});
    setMe(null);
    setReason("You have signed out.");
    setStatus("anonymous");
  }, []);

  const value = useMemo(
    () => ({
      status,
      me,
      reason,
      login,
      logout,
      isSuper: me?.role === "SUPER_ADMIN",
      isStaff: me?.role === "STAFF",
      // The server's evaluated list; anything missing (or an older server without it) is simply not shown.
      can: (c: Capability) => Boolean(me?.capabilities?.includes(c)),
    }),
    [status, me, reason, login, logout],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
