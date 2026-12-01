import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { AccountsView } from "@/features/manager/settings/accounts-view";

export const metadata: Metadata = { title: "Pengaturan Kas" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <AccountsView />
    </RequireRole>
  );
}
