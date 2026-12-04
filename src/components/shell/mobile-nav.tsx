"use client";

import { Menu as MenuIcon, PanelLeftOpen, X } from "lucide-react";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useTransition, type MouseEvent, type PointerEvent } from "react";
import type { MyContext } from "@/lib/auth";
import { APP_NAME } from "@/lib/config";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";
import { keepFocusInside } from "@/components/ui/keep-focus-inside";
import { closeLayersThen, useModalHistory, useScrollLock } from "@/components/ui/modal-history";
import { ROLE_LABEL, activeTitle, navSections } from "./nav-items";
import { startNavigation } from "./nav-pending";
import { BrandTitle, NavSections, UserBlock } from "./nav-sections";
import { SHOW_SIDEBAR_ID, setSidebarHidden, useShellPrefs, useShellTop } from "./shell-state";

function PageTitle({ me }: { me: MyContext }) {
  const pathname = usePathname();
  const kasId = useSearchParams().get("id");
  const title = activeTitle(navSections(me), pathname, kasId);
  return title ? <p className="min-w-0 flex-1 truncate text-lg font-bold text-ink" title={title}>{title}</p> : null;
}

function onBackdrop(event: MouseEvent<HTMLDialogElement> | PointerEvent<HTMLDialogElement>): boolean {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

function Drawer({ me, open, onClose }: { me: MyContext; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // A drag that starts inside the drawer and ends on the backdrop also clicks the dialog; only a press that starts outside closes it.
  const pressedOutside = useRef(false);
  const router = useRouter();
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const close = () => {
    setPendingHref(null);
    onClose();
  };

  useScrollLock(open);
  useModalHistory(open, () => {
    close();
  });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    else if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    if (!pendingHref) return;
    const giveUp = setTimeout(() => setPendingHref(null), 20_000);
    return () => clearTimeout(giveUp);
  }, [pendingHref]);

  // The drawer stays open with the tapped link marked as loading until the new page is there, so a slow load never looks like nothing happened.
  const go = (href: string, event: MouseEvent<HTMLAnchorElement>, current: boolean) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    event.preventDefault();
    if (current) {
      close();
      return;
    }
    if (pendingHref === href) return;
    setPendingHref(href);
    startNavigation();
    closeLayersThen(({ replace }) => startTransition(() => (replace ? router.replace(href) : router.push(href))));
  };

  return (
    <dialog
      ref={ref}
      data-surface="dark"
      aria-label="Menu"
      onKeyDown={keepFocusInside}
      onPointerDown={(event) => {
        pressedOutside.current = onBackdrop(event);
      }}
      onClick={(event) => {
        if (pressedOutside.current && onBackdrop(event)) close();
        pressedOutside.current = false;
      }}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      className="m-0 mr-auto h-dvh max-h-none w-[min(20rem,calc(100vw-2.5rem))] max-w-none overflow-hidden rounded-none bg-nav p-0 text-nav-ink shadow-raised backdrop:bg-ink/60"
    >
      <div className="flex h-full flex-col">
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-nav-line pb-1.5 pl-[max(20px,env(safe-area-inset-left))] pr-3 pt-[max(6px,env(safe-area-inset-top))]">
          <BrandTitle me={me} className="min-w-0 flex-1 basis-32" />
          <button
            type="button"
            onClick={close}
            className="hit-area inline-flex min-h-control shrink-0 items-center gap-2 rounded-control px-3 text-base font-bold text-nav-ink transition-colors duration-150 hover:bg-nav-hover"
          >
            <X aria-hidden className="size-5" />
            Tutup
          </button>
        </div>
        <nav aria-label="Menu utama" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <Suspense fallback={null}>
            <NavSections
              me={me}
              onNavigate={go}
              revealWhen={open}
              pendingHref={pendingHref}
              onArrived={close}
            />
          </Suspense>
        </nav>
        <UserBlock me={me} roleLabel={ROLE_LABEL[me.role]} />
      </div>
    </dialog>
  );
}

export function TopBar({ me }: { me: MyContext }) {
  const [open, setOpen] = useState(false);
  const { sidebarHidden } = useShellPrefs();
  const headerRef = useRef<HTMLElement>(null);
  useShellTop(headerRef);

  return (
    <>
      <header ref={headerRef} className={cn("sticky top-0 z-30 border-b border-line bg-surface pl-safe pr-safe pt-safe", !sidebarHidden && "lg:hidden")}>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-(--gutter) py-1">
          <div className={sidebarHidden ? "lg:hidden" : undefined}>
            <Button variant="secondary" icon={MenuIcon} aria-haspopup="dialog" onClick={() => setOpen(true)}>
              Menu
            </Button>
          </div>
          {sidebarHidden && (
            <div className="hidden lg:block">
              <Button id={SHOW_SIDEBAR_ID} variant="secondary" icon={PanelLeftOpen} onClick={() => setSidebarHidden(false)}>
                Menu
              </Button>
            </div>
          )}
          <p translate="no" className="text-lg font-bold text-primary">
            {APP_NAME}
          </p>
          <Suspense fallback={null}>
            <PageTitle me={me} />
          </Suspense>
        </div>
      </header>
      <Drawer me={me} open={open} onClose={() => setOpen(false)} />
    </>
  );
}
