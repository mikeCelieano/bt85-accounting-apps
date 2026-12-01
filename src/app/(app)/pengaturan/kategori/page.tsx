import type { Metadata } from "next";
import { RequireRole } from "@/lib/auth";
import { CategoriesView } from "@/features/manager/settings/categories-view";

export const metadata: Metadata = { title: "Pengaturan Kategori" };

export default function Page() {
  return (
    <RequireRole role="manager">
      <CategoriesView />
    </RequireRole>
  );
}
