"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Banner, type BannerTone } from "@/components/ui/banner";

export type GlobalBannerData = {
  tone: BannerTone;
  title?: string;
  body: string;
  action?: { label: string; href?: string; onClick?: () => void };
  dismiss?: { label: string; onClick: () => void };
  /** Lower numbers appear first. */
  order?: number;
};

type Entry = GlobalBannerData & { id: string };
type Setter = (id: string, banner: GlobalBannerData | null) => void;

const ListContext = createContext<Entry[]>([]);
const SetterContext = createContext<Setter>(() => {});

export function GlobalBannersProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Record<string, GlobalBannerData>>({});

  const set = useCallback<Setter>((id, banner) => {
    setEntries((previous) => {
      if (banner === null) {
        if (!(id in previous)) return previous;
        const next = { ...previous };
        delete next[id];
        return next;
      }
      return { ...previous, [id]: banner };
    });
  }, []);

  const list = useMemo(
    () =>
      Object.entries(entries)
        .map(([id, data]) => ({ id, ...data }))
        .sort((a, b) => (a.order ?? 100) - (b.order ?? 100)),
    [entries],
  );

  return (
    <SetterContext value={set}>
      <ListContext value={list}>{children}</ListContext>
    </SetterContext>
  );
}

/**
 * Shows a banner in the shell's top region while `banner` is not null.
 * Re-registers only when the visible text or target changes, so inline objects are safe.
 */
export function useGlobalBanner(id: string, banner: GlobalBannerData | null): void {
  const set = useContext(SetterContext);
  const latest = useRef(banner);
  useEffect(() => {
    latest.current = banner;
  });

  const signature = banner
    ? [
        banner.tone,
        banner.title,
        banner.body,
        banner.action?.label,
        banner.action?.href,
        banner.dismiss?.label,
        banner.order,
      ].join("|")
    : null;

  useEffect(() => {
    const current = latest.current;
    if (signature === null || current === null) {
      set(id, null);
      return;
    }
    const { action, dismiss } = current;
    set(id, {
      ...current,
      action: action && { ...action, onClick: action.onClick && (() => latest.current?.action?.onClick?.()) },
      dismiss: dismiss && { ...dismiss, onClick: () => latest.current?.dismiss?.onClick() },
    });
    return () => set(id, null);
  }, [id, signature, set]);
}

/** Reminders wait their turn: only the first one shows, the next appears once it goes away. Everything else always shows. */
const REMINDER_IDS = new Set(["password", "update", "install"]);

export function GlobalBannersRegion() {
  const list = useContext(ListContext);
  const firstReminder = list.find((banner) => REMINDER_IDS.has(banner.id));
  const banners = list.filter((banner) => !REMINDER_IDS.has(banner.id) || banner === firstReminder);
  if (banners.length === 0) return null;
  return (
    <div className="mb-3 flex flex-col gap-1.5 sm:mb-4 sm:gap-3">
      {banners.map(({ id, tone, title, body, action, dismiss }) => (
        <Banner key={id} compact tone={tone} title={title} action={action} dismiss={dismiss}>
          {body}
        </Banner>
      ))}
    </div>
  );
}
