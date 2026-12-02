"use client";

import { useMe } from "@/lib/auth";
import { ROLE_LABEL } from "@/components/shell/nav-items";
import { SectionCard } from "./section-card";

function Row({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-0 py-2 first:pt-0 last:pb-0">
      <dt className="basis-[7.5rem] text-base text-ink-soft">{label}</dt>
      <dd className="min-w-0 flex-1 basis-[10rem] text-base font-bold text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function ProfileCard() {
  const me = useMe();
  const kas = me.accounts.map((account) => account.name).join(", ");

  return (
    <SectionCard title="Data Anda">
      <dl className="flex flex-col divide-y divide-line">
        <Row label="Nama">{me.name}</Row>
        <Row label="Username">{me.username}</Row>
        <Row label="Peran">{ROLE_LABEL[me.role]}</Row>
        {me.role === "staff" && <Row label="Kas yang boleh dipakai">{kas || "Belum ada. Hubungi manager."}</Row>}
      </dl>
    </SectionCard>
  );
}
