"use client";

import { useCallback, useState } from "react";

export type Layer<T> = {
  /** Zero until the layer was shown once; use it in the React key so every opening starts with fresh state. */
  nonce: number;
  open: boolean;
  data: T | undefined;
  show: (data: T) => void;
  hide: () => void;
};

/**
 * State for a dialog that stays mounted while closed, so the browser can return focus to the button
 * that opened it. Render `{layer.nonce > 0 && <Dialog key={`name-${layer.nonce}`} open={layer.open} />}`;
 * the key must differ from every sibling's, or React mixes the instances up.
 */
export function useLayer<T = undefined>(): Layer<T> {
  const [state, setState] = useState<{ nonce: number; open: boolean; data: T | undefined }>({
    nonce: 0,
    open: false,
    data: undefined,
  });
  const show = useCallback((data: T) => setState((current) => ({ nonce: current.nonce + 1, open: true, data })), []);
  const hide = useCallback(() => setState((current) => ({ ...current, open: false })), []);
  return { ...state, show, hide };
}
