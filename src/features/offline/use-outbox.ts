"use client";

import { useEffect, useState } from "react";
import { listOutbox, subscribeOutbox, type OutboxItem } from "./outbox";

/** Queued entries of one user, kept current across tabs. `null` until the first read finishes. */
export function useOutbox(userId: string): OutboxItem[] | null {
  const [state, setState] = useState<{ userId: string; items: OutboxItem[] } | null>(null);

  useEffect(() => {
    let active = true;
    const load = () => {
      listOutbox(userId)
        .then((items) => {
          if (active) setState({ userId, items });
        })
        .catch(() => {
          if (active) setState({ userId, items: [] });
        });
    };
    load();
    const unsubscribe = subscribeOutbox(load);
    return () => {
      active = false;
      unsubscribe();
    };
  }, [userId]);

  return state?.userId === userId ? state.items : null;
}
