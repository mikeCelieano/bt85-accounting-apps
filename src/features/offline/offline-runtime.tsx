"use client";

import { useEffect, useState } from "react";
import { useGlobalBanner } from "@/components/shell";
import { registerPendingWorkCounter, useMe } from "@/lib/auth";
import { kasHref } from "@/features/entries/home-redirect";
import { useOnline } from "./connectivity";
import { accountOfItem, countOutbox, flushOutbox, subscribeProposed, type ProposedBatch } from "./outbox";
import { useOutbox } from "./use-outbox";

const RETRY_EVERY_MS = 30_000;

export function OfflineRuntime() {
  const { user_id: userId } = useMe();
  const online = useOnline();
  const items = useOutbox(userId);
  const waiting = items?.filter((item) => item.status === "pending").length ?? 0;
  const rejected = items?.filter((item) => item.status === "failed").length ?? 0;
  const [proposed, setProposed] = useState<ProposedBatch | null>(null);

  const pageOf = (status: "pending" | "failed") => {
    const first = items?.find((item) => item.status === status);
    return first ? kasHref(accountOfItem(first)) : "/";
  };

  useEffect(() => registerPendingWorkCounter((id) => countOutbox(id)), []);

  useEffect(
    () =>
      subscribeProposed((batch) =>
        setProposed((current) => ({ count: (current?.count ?? 0) + batch.count, accountId: current?.accountId ?? batch.accountId })),
      ),
    [],
  );

  useEffect(() => {
    const run = () => void flushOutbox(userId).catch(() => undefined);
    const onVisible = () => {
      if (document.visibilityState === "visible") run();
    };
    run();
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", run);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [userId]);

  useEffect(() => {
    if (waiting === 0) return;
    const timer = window.setInterval(() => void flushOutbox(userId).catch(() => undefined), RETRY_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [userId, waiting]);

  useGlobalBanner(
    "offline",
    online
      ? null
      : {
          tone: "info",
          body: "Tidak ada internet. Catatan baru tetap bisa disimpan di HP dan dikirim nanti.",
          order: 20,
        },
  );

  useGlobalBanner(
    "outbox-failed",
    rejected > 0
      ? {
          tone: "danger",
          body: `${rejected} catatan gagal dikirim dan perlu diperbaiki.`,
          action: { label: "Perbaiki", href: pageOf("failed") },
          order: 30,
        }
      : null,
  );

  useGlobalBanner(
    "outbox-pending",
    waiting > 0
      ? {
          tone: "warning",
          body: `${waiting} catatan menunggu internet.`,
          action: { label: "Lihat", href: pageOf("pending") },
          order: 40,
        }
      : null,
  );

  useGlobalBanner(
    "outbox-proposed",
    proposed
      ? {
          tone: "info",
          body: `${proposed.count} catatan offline dari hari sebelumnya dikirim sebagai pengajuan ke manager.`,
          action: { label: "Lihat", href: kasHref(proposed.accountId) },
          dismiss: { label: "Nanti saja", onClick: () => setProposed(null) },
          order: 35,
        }
      : null,
  );

  return null;
}
