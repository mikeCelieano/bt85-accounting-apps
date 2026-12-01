import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { EmployeesView } from "@/features/manager/settings/employees-view";

export const metadata: Metadata = { title: "Pengaturan Karyawan" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <EmployeesView />
    </RequireRole>
  );
}
