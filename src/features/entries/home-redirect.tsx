"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Banner, SkeletonList } from "@/components/ui";
import { useMe, type MyContext } from "@/lib/auth";
import { NoKasState } from "@/features/manager/no-kas";

const NO_KAS_MESSAGE = "Anda belum punya izin memakai kas mana pun. Hubungi manager.";

export function kasHref(id: string, month?: string): string {
  return `/kas/?id=${encodeURIComponent(id)}${month ? `&bulan=${month}` : ""}`;
}

function defaultKas(accounts: MyContext["accounts"]): MyContext["accounts"][number] | undefined {
  return accounts.find((account) => account.is_default) ?? accounts[0];
}

/** `/` has no page of its own: it opens the kas the person uses most. */
export function HomeRedirect() {
  const me = useMe();
  const router = useRouter();
  const target = defaultKas(me.accounts);

  useEffect(() => {
    if (target) router.replace(kasHref(target.id));
  }, [router, target]);

  if (!target) {
    return me.role === "manager" ? <NoKasState /> : <Banner tone="warning">{NO_KAS_MESSAGE}</Banner>;
  }
  return <SkeletonList rows={3} />;
}
