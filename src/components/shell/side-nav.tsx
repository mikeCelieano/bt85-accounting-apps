"use client";

import { PanelLeftClose } from "lucide-react";
import { Suspense } from "react";
import type { MyContext } from "@/lib/auth";
import { cn } from "@/components/ui/cn";
import { ROLE_LABEL } from "./nav-items";
import { BrandTitle, NavSections, UserBlock } from "./nav-sections";
import { HIDE_SIDEBAR_ID, setSidebarHidden, useShellPrefs } from "./shell-state";

export function SideNav({ me }: { me: MyContext }) {
  const { sidebarHidden } = useShellPrefs();

  return (
    <aside data-surface="dark" className={cn("fixed inset-y-0 left-0 z-30 hidden w-64 flex-col bg-nav text-nav-ink", !sidebarHidden && "lg:flex")}>
      <div className="px-5 pb-1 pt-4">
        <BrandTitle me={me} />
        <p className="text-base text-nav-muted">Buku kas kios</p>
      </div>
      <div className="px-3 pb-1 pt-1">
        <button
          type="button"
          id={HIDE_SIDEBAR_ID}
          onClick={() => setSidebarHidden(true)}
          className="hit-area inline-flex min-h-control w-full items-center gap-3 rounded-control px-3 text-base font-semibold text-nav-ink transition-colors duration-150 hover:bg-nav-hover"
        >
          <PanelLeftClose aria-hidden className="size-5 shrink-0" />
          Sembunyikan menu
        </button>
      </div>
      <nav aria-label="Menu utama" className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-t border-nav-line">
        <Suspense fallback={null}>
          <NavSections me={me} />
        </Suspense>
      </nav>
      <UserBlock me={me} roleLabel={ROLE_LABEL[me.role]} />
    </aside>
  );
}
