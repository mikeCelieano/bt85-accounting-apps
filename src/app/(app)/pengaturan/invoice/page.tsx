import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { InvoiceSettingsView } from "@/features/invoices/settings";

export const metadata: Metadata = { title: "Profil Perusahaan Saya" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <InvoiceSettingsView />
    </RequireRole>
  );
}
