"use client";

import { useEffect } from "react";

/** Registration only, for pages outside the signed-in shell, so the app can open offline from the sign-in page. */
export function RegisterServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
