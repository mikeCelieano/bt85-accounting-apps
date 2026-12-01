import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { NewInvoiceView } from "@/features/invoices/generator/invoice-views";

export const metadata: Metadata = { title: "Buat Invoice" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <NewInvoiceView />
    </RequireRole>
  );
}
