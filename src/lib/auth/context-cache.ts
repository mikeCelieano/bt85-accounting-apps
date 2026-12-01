import { myContextSchema, type MyContext } from "./types";

const KEY_PREFIX = "bt85.me.";

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

export function readCachedContext(userId: string): MyContext | null {
  try {
    const raw = storage()?.getItem(KEY_PREFIX + userId);
    if (!raw) return null;
    const parsed = myContextSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeCachedContext(context: MyContext): void {
  try {
    storage()?.setItem(KEY_PREFIX + context.user_id, JSON.stringify(context));
  } catch {
    // Storage can be full or blocked; the shell then simply needs a connection on next start.
  }
}

export function clearCachedContexts(): void {
  try {
    const store = storage();
    if (!store) return;
    for (let i = store.length - 1; i >= 0; i--) {
      const key = store.key(i);
      if (key?.startsWith(KEY_PREFIX)) store.removeItem(key);
    }
  } catch {
    // Nothing to clear when storage is unavailable.
  }
}
