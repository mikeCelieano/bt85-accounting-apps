import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireRole } from "@/lib/auth";
import { EditInvoiceView } from "@/features/invoices/generator/invoice-views";

export const metadata: Metadata = { title: "Ubah Invoice" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <Suspense>
        <EditInvoiceView />
      </Suspense>
    </RequireRole>
  );
}
