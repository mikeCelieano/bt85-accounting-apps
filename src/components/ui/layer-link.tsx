"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { closeLayersThen } from "./modal-history";

/** A link inside a dialog: the dialog's history entry is closed first, so the new page does not land on top of it. */
export function LayerLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        closeLayersThen(({ replace }) => (replace ? router.replace(href) : router.push(href)));
      }}
      className={cn("inline-flex min-h-target items-center font-bold text-primary underline underline-offset-2", className)}
    >
      {children}
    </Link>
  );
}
