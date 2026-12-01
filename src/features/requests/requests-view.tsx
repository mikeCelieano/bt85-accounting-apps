"use client";

import { PageHeader } from "@/components/ui";
import { useMe } from "@/lib/auth";
import { ManagerInbox } from "./manager-inbox";
import { MyRequests } from "./my-requests";

export function RequestsView() {
  const me = useMe();
  return me.role === "manager" ? (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Permintaan Perubahan"
        description="Staf meminta mengubah atau menghapus catatan, atau mengajukan catatan baru untuk tanggal lain. Anda yang memutuskan."
      />
      <ManagerInbox />
    </div>
  ) : (
    <div className="flex flex-col gap-4">
      <PageHeader title="Permintaan Saya" description="Permintaan perubahan dan pengajuan catatan baru yang Anda kirim, beserta keputusannya." />
      <MyRequests />
    </div>
  );
}
