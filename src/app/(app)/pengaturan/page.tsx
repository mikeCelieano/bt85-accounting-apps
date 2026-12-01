import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { SettingsIndex } from "@/features/manager/settings/settings-index";

export const metadata: Metadata = { title: "Pengaturan" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <SettingsIndex />
    </RequireRole>
  );
}
