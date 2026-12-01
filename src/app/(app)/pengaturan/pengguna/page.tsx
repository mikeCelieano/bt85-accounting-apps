import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { UsersView } from "@/features/manager/settings/users-view";

export const metadata: Metadata = { title: "Pengaturan Pengguna" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <UsersView />
    </RequireRole>
  );
}
