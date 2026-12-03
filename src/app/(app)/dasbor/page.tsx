import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireRole } from "@/lib/auth";
import { DashboardView } from "@/features/manager/dashboard/dashboard-view";

export const metadata: Metadata = { title: "Dasbor" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <Suspense>
        <DashboardView />
      </Suspense>
    </RequireRole>
  );
}
