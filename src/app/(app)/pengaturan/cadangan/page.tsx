import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { BackupView } from "@/features/manager/settings/backup-view";

export const metadata: Metadata = { title: "Cadangan Data" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <BackupView />
    </RequireRole>
  );
}
