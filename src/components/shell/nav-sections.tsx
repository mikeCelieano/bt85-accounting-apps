"use client";

import { ChevronDown, LoaderCircle, type LucideIcon } from "lucide-react";
import Link, { useLinkStatus } from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, type MouseEvent } from "react";
import type { MyContext } from "@/lib/auth";
import { APP_NAME } from "@/lib/config";
import { cn } from "@/components/ui/cn";
import { isActiveLink, navSections } from "./nav-items";
import { settleNavigation, startNavigation } from "./nav-pending";
import { isGroupOpen, setGroupOpen, useShellPrefs } from "./shell-state";

export type NavigateHandler = (href: string, event: MouseEvent<HTMLAnchorElement>, current: boolean) => void;

/** Inside a `Link`: shows that the tap was taken while the next page loads. */
function LinkBody({ icon: Icon, label, current, waiting }: { icon: LucideIcon; label: string; current: boolean; waiting: boolean }) {
  const { pending: linkPending } = useLinkStatus();
  const pending = linkPending || waiting;

  useEffect(() => {
    if (!linkPending) return;
    startNavigation();
    return settleNavigation;
  }, [linkPending]);

  return (
    <span aria-busy={pending || undefined} className="flex min-w-0 flex-1 items-center gap-3">
      <Icon aria-hidden className="size-5 shrink-0" strokeWidth={current ? 2.5 : 2} />
      <span className="min-w-0 [overflow-wrap:anywhere]">{label}</span>
      {pending && (
        <>
          <LoaderCircle aria-hidden className="ml-auto size-5 shrink-0 animate-spin motion-reduce:animate-none" />
          <span className="sr-only">Memuat…</span>
        </>
      )}
    </span>
  );
}

const EDGE = "pl-[max(12px,env(safe-area-inset-left))] pr-3";

export function NavSections({
  me,
  onNavigate,
  revealWhen,
  pendingHref,
  onArrived,
}: {
  me: MyContext;
  onNavigate?: NavigateHandler;
  /** Scrolls the current link into view whenever this changes, e.g. when a drawer opens. */
  revealWhen?: unknown;
  /** The link whose page is loading after a tap handled by `onNavigate`. */
  pendingHref?: string | null;
  /** Called once the address of the page changes. */
  onArrived?: () => void;
}) {
  const pathname = usePathname();
  const params = useSearchParams();
  const kasId = params.get("id");
  const location = `${pathname}?${params.toString()}`;
  const prefix = useId();
  const activeRef = useRef<HTMLAnchorElement>(null);
  const lastLocation = useRef(location);
  const arrived = useRef(onArrived);
  const { closedGroups } = useShellPrefs();
  const sections = navSections(me);
  const active = sections
    .flatMap((section) => section.items.map((item) => ({ section, item })))
    .find(({ item }) => isActiveLink(item, pathname, kasId));
  const activeKey = active?.item.key;
  const activeSectionId = active?.section.id;
  const activeVisible = !activeSectionId || !closedGroups.includes(activeSectionId);

  useEffect(() => {
    arrived.current = onArrived;
  });

  useEffect(() => {
    if (lastLocation.current === location) return;
    lastLocation.current = location;
    arrived.current?.();
  }, [location]);

  // The group of the current page opens whenever the page changes; people can still close it afterwards.
  useEffect(() => {
    if (activeSectionId && !isGroupOpen(activeSectionId)) setGroupOpen(activeSectionId, true);
  }, [activeSectionId]);

  useEffect(() => {
    if (activeVisible) activeRef.current?.scrollIntoView({ block: "nearest" });
  }, [activeKey, activeVisible, revealWhen]);

  return (
    <div className="flex flex-col">
      {sections.map((section) => {
        const headingId = `${prefix}-${section.id}`;
        const listId = `${headingId}-list`;
        const open = section.alwaysOpen || !closedGroups.includes(section.id);
        const { emptyAction } = section;
        return (
          <div key={section.id} className="border-t border-nav-line first:border-t-0">
            <div className={cn("pt-0.5", EDGE)}>
              {section.alwaysOpen ? (
                <p id={headingId} className="flex min-h-control items-center px-3 text-base font-bold tracking-wide text-nav-muted">
                  {section.title}
                </p>
              ) : (
                <button
                  type="button"
                  id={headingId}
                  aria-expanded={open}
                  aria-controls={listId}
                  onClick={() => setGroupOpen(section.id, !open)}
                  className="hit-area flex min-h-control w-full items-center justify-between gap-2 rounded-control px-3 text-left text-base font-bold tracking-wide text-nav-muted transition-colors duration-150 hover:bg-nav-hover hover:text-nav-ink"
                >
                  <span>{section.title}</span>
                  <ChevronDown aria-hidden className={cn("size-5 shrink-0 transition-transform duration-150 motion-reduce:transition-none", !open && "-rotate-90")} />
                </button>
              )}
            </div>
            {section.items.length === 0 ? (
              <div className={cn("bg-nav-sub py-1.5", EDGE)}>
                <p className="px-3 text-base text-nav-muted">{section.emptyText}</p>
                {emptyAction && (
                  <Link
                    href={emptyAction.href}
                    onClick={onNavigate && ((event) => onNavigate(emptyAction.href, event, false))}
                    className="mt-1 flex min-h-target items-center gap-3 rounded-control px-3 py-1.5 text-base font-semibold text-nav-ink transition-colors duration-150 hover:bg-nav-hover"
                  >
                    <LinkBody icon={emptyAction.icon} label={emptyAction.label} current={false} waiting={pendingHref === emptyAction.href} />
                  </Link>
                )}
              </div>
            ) : (
              <ul id={listId} aria-labelledby={headingId} hidden={!open} className={cn("flex flex-col bg-nav-sub py-1", EDGE)}>
                {section.items.map((item) => {
                  const current = isActiveLink(item, pathname, kasId);
                  return (
                    <li key={item.key}>
                      <Link
                        ref={current ? activeRef : undefined}
                        href={item.href}
                        aria-current={current ? "page" : undefined}
                        onClick={onNavigate && ((event) => onNavigate(item.href, event, current))}
                        className={cn(
                          "flex min-h-target items-center gap-3 rounded-control px-3 py-1 text-base transition-colors duration-150",
                          current ? "bg-nav-active font-bold text-white" : "font-semibold text-nav-ink hover:bg-nav-hover",
                        )}
                      >
                        <LinkBody icon={item.icon} label={item.label} current={current} waiting={pendingHref === item.href} />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** The owner's company name, or the app name until a company profile exists. */
export function BrandTitle({ me, className }: { me: MyContext; className?: string }) {
  const name = me.company_name?.trim() || APP_NAME;
  return (
    <p translate="no" title={name} className={cn("line-clamp-2 text-xl font-bold text-white [overflow-wrap:anywhere]", className)}>
      {name}
    </p>
  );
}

export function UserBlock({ me, roleLabel }: { me: MyContext; roleLabel: string }) {
  return (
    <div className="border-t border-nav-line px-5 py-2.5 pb-[max(10px,env(safe-area-inset-bottom))]">
      <p className="text-base font-bold text-white [overflow-wrap:anywhere]">{me.name}</p>
      <p className="text-base text-nav-muted">{roleLabel}</p>
    </div>
  );
}
