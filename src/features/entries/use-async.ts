"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export type AsyncData<T> = {
  /** `undefined` while the first load for the current `key` is running. */
  data: T | undefined;
  loading: boolean;
  /** True while `reload` is fetching and the previous answer is still on screen. */
  refreshing: boolean;
  /** The last answer for an earlier `key`, kept while the first load of the new one runs. */
  previous: T | undefined;
  reload: () => void;
};

/**
 * Runs `load` whenever `key` changes (or `reload` is called) and ignores answers that arrive late.
 * A reload keeps showing the last answer until the new one arrives; a new `key` starts from scratch,
 * with the old answer in `previous` for screens that dim it instead of collapsing.
 */
export function useAsyncData<T>(key: string, load: () => Promise<T>): AsyncData<T> {
  const [state, setState] = useState<{ key: string; tag: string; data: T } | null>(null);
  const [round, setRound] = useState(0);
  const loader = useRef(load);
  useEffect(() => {
    loader.current = load;
  });

  const tag = `${key}#${round}`;
  useEffect(() => {
    let active = true;
    loader.current().then((data) => {
      if (active) setState({ key, tag, data });
    });
    return () => {
      active = false;
    };
  }, [key, tag]);

  const reload = useCallback(() => setRound((value) => value + 1), []);
  const ready = state?.key === key;
  return {
    data: ready ? state.data : undefined,
    loading: !ready,
    refreshing: ready && state.tag !== tag,
    previous: ready ? undefined : state?.data,
    reload,
  };
}
