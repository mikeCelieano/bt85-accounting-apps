"use client";

import { useEffect, useId } from "react";

const dirty = new Set<string>();

export function hasDirtyForms(): boolean {
  return dirty.size > 0;
}

/** Tell the app that this form has unsaved input, so an update never reloads the page over it silently. */
export function useDirtyForm(isDirty: boolean): void {
  const id = useId();
  useEffect(() => {
    if (!isDirty) return;
    dirty.add(id);
    return () => {
      dirty.delete(id);
    };
  }, [id, isDirty]);
}
