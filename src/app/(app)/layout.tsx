import type { ReactNode } from "react";
import { AppShell } from "@/components/shell";
import { OfflineRuntime } from "@/features/offline/offline-runtime";
import { PwaRuntime } from "@/features/pwa/pwa-runtime";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <AppShell>
      <PwaRuntime />
      <OfflineRuntime />
      {children}
    </AppShell>
  );
}
