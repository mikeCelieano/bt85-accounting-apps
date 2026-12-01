import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { InstallGuide } from "./install-guide";

export const metadata: Metadata = { title: "Pasang BT85" };

export default function PasangPage() {
  return (
    <>
      <PageHeader title="Pasang BT85" backHref="/akun/" />
      <div className="max-w-2xl">
        <InstallGuide />
      </div>
    </>
  );
}
