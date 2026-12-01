import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { KasReportPage } from "@/features/manager/kas-report/report-page";

export const metadata: Metadata = { title: "Laporan Kas Tahunan" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <KasReportPage kind="tahunan" />
    </RequireRole>
  );
}
