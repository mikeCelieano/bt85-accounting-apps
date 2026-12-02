"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
// Imported for its side effect: the install prompt event fires once, before most screens exist.
import "@/lib/pwa-install";
import { markCatalogFresh, markCatalogStale, subscribeCatalogChanges } from "@/lib/catalog-sync";
import { getSupabase } from "@/lib/supabase/client";
import { clearCachedContexts, readCachedContext, writeCachedContext } from "./context-cache";
import { myContextSchema, type MyContext } from "./types";

export type SessionStatus = "loading" | "signedOut" | "signedIn";
export type MeStatus = "loading" | "ready" | "error";

export type SessionValue = {
  status: SessionStatus;
  session: Session | null;
  me: MyContext | null;
  meStatus: MeStatus;
  refresh: () => Promise<void>;
};

const SIGNED_OUT_REASON_KEY = "bt85.signedOutReason";

const SessionContext = createContext<SessionValue | null>(null);

type FetchResult = { ok: true; me: MyContext } | { ok: false; reason: "inactive" | "unavailable" };

async function fetchContext(): Promise<FetchResult> {
  try {
    const { data, error } = await getSupabase().rpc("get_my_context");
    if (error) {
      const ended = error.message === "inactive_user" || error.message === "not_authenticated";
      return { ok: false, reason: ended ? "inactive" : "unavailable" };
    }
    const parsed = myContextSchema.safeParse(Array.isArray(data) ? data[0] : data);
    return parsed.success ? { ok: true, me: parsed.data } : { ok: false, reason: "unavailable" };
  } catch {
    return { ok: false, reason: "unavailable" };
  }
}

// A refresh that changed nothing keeps the same object, so screens that depend on `me` do not re-render.
function sameContext(a: MyContext, b: MyContext): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Why the server ended the last session, so the login page can explain it. */
export function readSignedOutReason(): "inactive" | null {
  try {
    return window.sessionStorage.getItem(SIGNED_OUT_REASON_KEY) === "inactive" ? "inactive" : null;
  } catch {
    return null;
  }
}

export function clearSignedOutReason(): void {
  try {
    window.sessionStorage.removeItem(SIGNED_OUT_REASON_KEY);
  } catch {
    // Nothing to clear when session storage is unavailable.
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>("loading");
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<MyContext | null>(null);
  const [meStatus, setMeStatus] = useState<MeStatus>("loading");
  const userIdRef = useRef<string | null>(null);

  const loadContext = useCallback(async (userId: string) => {
    markCatalogFresh();
    const result = await fetchContext();
    if (userIdRef.current !== userId) return;
    if (result.ok) {
      writeCachedContext(result.me);
      setMe((current) => (current && sameContext(current, result.me) ? current : result.me));
      setMeStatus("ready");
      return;
    }
    if (result.reason === "inactive") {
      try {
        window.sessionStorage.setItem(SIGNED_OUT_REASON_KEY, "inactive");
      } catch {
        // Without session storage the login page just shows no explanation.
      }
      clearCachedContexts();
      await getSupabase().auth.signOut({ scope: "local" });
      return;
    }
    markCatalogStale();
    setMeStatus((current) => (current === "ready" ? current : "error"));
  }, []);

  useEffect(() => {
    const supabase = getSupabase();
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setStatus(next ? "signedIn" : "signedOut");
      const nextId = next?.user.id ?? null;
      if (nextId === userIdRef.current) return;
      userIdRef.current = nextId;
      if (!nextId) {
        setMe(null);
        setMeStatus("loading");
        return;
      }
      const cached = readCachedContext(nextId);
      setMe(cached);
      setMeStatus(cached ? "ready" : "loading");
      // Supabase calls made inside this callback can deadlock the auth lock, so defer them.
      setTimeout(() => void loadContext(nextId), 0);
    });
    return () => data.subscription.unsubscribe();
  }, [loadContext]);

  const refresh = useCallback(async () => {
    const userId = userIdRef.current;
    if (!userId) return;
    setMeStatus((current) => (current === "error" ? "loading" : current));
    await loadContext(userId);
  }, [loadContext]);

  useEffect(() => subscribeCatalogChanges(() => void refresh()), [refresh]);

  const value = useMemo<SessionValue>(
    () => ({ status, session, me, meStatus, refresh }),
    [status, session, me, meStatus, refresh],
  );

  return <SessionContext value={value}>{children}</SessionContext>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}

/** The signed-in user's context. Only valid for screens rendered inside the app shell. */
export function useMe(): MyContext {
  const { me } = useSession();
  if (!me) throw new Error("useMe is only available inside the app shell after sign-in");
  return me;
}
