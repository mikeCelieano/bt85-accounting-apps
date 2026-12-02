import type { Metadata } from "next";
import { Suspense } from "react";
import { RequireRole } from "@/lib/auth";
import { ItemsView } from "@/features/manager/settings/items-view";

export const metadata: Metadata = { title: "Barang di Rincian Pembelian" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <Suspense>
        <ItemsView />
      </Suspense>
    </RequireRole>
  );
}
