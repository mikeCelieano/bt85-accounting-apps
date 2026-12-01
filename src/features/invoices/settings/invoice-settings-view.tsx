"use client";

import Link from "next/link";
import { PageHeader, SkeletonList } from "@/components/ui";
import { getInvoiceSettings } from "@/lib/api";
import { ErrorBanner } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { CompanySection } from "./company-section";

export function InvoiceSettingsView() {
  const settings = useApi(getInvoiceSettings, "invoice-settings");

  return (
    <div className="flex max-w-2xl flex-col gap-4">
      <PageHeader title="Profil Perusahaan Saya" description="Data ini muncul di setiap invoice." backHref="/pengaturan/" />
      {settings.state.status === "error" && <ErrorBanner error={settings.state.error} onRetry={settings.reload} />}
      {settings.state.status === "loading" && !settings.data && <SkeletonList rows={5} />}
      {settings.data && (
        <>
          <CompanySection company={settings.data.company} />
          <p className="text-base text-ink-soft">
            Tanda tangan diatur oleh masing-masing manager di Pengaturan → Pengguna.{" "}
            <Link
              href="/pengaturan/pengguna/"
              className="inline-flex min-h-target items-center rounded-control font-bold text-primary underline-offset-2 hover:underline"
            >
              Ke Pengaturan Pengguna
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
