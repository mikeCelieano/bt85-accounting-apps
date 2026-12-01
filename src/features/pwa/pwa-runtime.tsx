"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useGlobalBanner } from "@/components/shell";
import { ConfirmDialog } from "@/components/ui";
import { hasDirtyForms } from "./dirty-forms";

const CHECK_EVERY_MS = 60_000;

/** Registers the service worker and offers new versions; the page never reloads on its own. */
export function PwaRuntime() {
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [asking, setAsking] = useState(false);
  const applying = useRef(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const container = navigator.serviceWorker;
    let registration: ServiceWorkerRegistration | undefined;
    let lastCheck = Date.now();

    const watch = (worker: ServiceWorker | null) => {
      if (!worker) return;
      const offer = () => {
        // Without a controller this is the first install, not an update.
        if (worker.state === "installed" && container.controller) setWaiting(worker);
      };
      offer();
      worker.addEventListener("statechange", offer);
    };

    const check = () => {
      if (document.visibilityState !== "visible" || Date.now() - lastCheck < CHECK_EVERY_MS) return;
      lastCheck = Date.now();
      registration?.update().catch(() => undefined);
    };

    const onControllerChange = () => {
      if (applying.current) window.location.reload();
    };

    container.addEventListener("controllerchange", onControllerChange);
    container
      .register("/sw.js", { scope: "/" })
      .then((next) => {
        registration = next;
        watch(next.waiting);
        next.addEventListener("updatefound", () => watch(next.installing));
      })
      .catch(() => undefined);

    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      container.removeEventListener("controllerchange", onControllerChange);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  const apply = useCallback(() => {
    if (!waiting) return;
    applying.current = true;
    waiting.postMessage({ type: "SKIP_WAITING" });
  }, [waiting]);

  const request = useCallback(() => {
    if (hasDirtyForms()) setAsking(true);
    else apply();
  }, [apply]);

  useGlobalBanner(
    "update",
    waiting
      ? { tone: "info", body: "Versi baru BT85 tersedia.", action: { label: "Perbarui", onClick: request }, order: 10 }
      : null,
  );

  return (
    <ConfirmDialog
      open={asking}
      title="Perbarui sekarang?"
      confirmLabel="Perbarui"
      onConfirm={apply}
      onDismiss={() => setAsking(false)}
    >
      Isian yang belum disimpan di halaman ini akan hilang.
    </ConfirmDialog>
  );
}
