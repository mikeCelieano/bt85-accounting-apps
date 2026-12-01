import type { Metadata } from "next";
import { Suspense } from "react";
import { KasScreen } from "@/features/entries/kas-screen";

export const metadata: Metadata = { title: "Buku Kas" };

export default function Page() {
  return (
    <Suspense>
      <KasScreen />
    </Suspense>
  );
}
