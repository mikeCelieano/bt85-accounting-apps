import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { InvoiceList } from "@/features/invoices/list/invoice-list";

export const metadata: Metadata = { title: "Daftar Invoice" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <InvoiceList />
    </RequireRole>
  );
}
