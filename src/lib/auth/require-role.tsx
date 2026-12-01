"use client";

import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Lock } from "lucide-react";
import { useMe } from "./session";
import type { Role } from "./types";

const ROLE_WORD: Record<Role, string> = { manager: "manager", staff: "staf" };

/** Convenience for the UI only: every rule is enforced again in the database. */
export function RequireRole({ role, children }: { role: Role; children: ReactNode }) {
  const me = useMe();
  if (me.role === role) return <>{children}</>;
  return (
    <EmptyState
      icon={Lock}
      title={`Halaman ini khusus ${ROLE_WORD[role]}.`}
      action={<ButtonLink href="/" size="lg">Kembali ke Buku Kas</ButtonLink>}
    />
  );
}
