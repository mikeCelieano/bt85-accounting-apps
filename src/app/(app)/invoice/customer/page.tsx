import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { CustomersView } from "@/features/invoices/customers";

export const metadata: Metadata = { title: "Daftar Customer" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <CustomersView />
    </RequireRole>
  );
}
