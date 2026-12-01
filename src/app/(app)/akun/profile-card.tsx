"use client";

import { useMe } from "@/lib/auth";
import { ROLE_LABEL } from "@/components/shell/nav-items";
import { SectionCard } from "./section-card";

function Row({ label, children }: { label: string; children: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-base text-ink-soft">{label}</dt>
      <dd className="text-base font-bold text-ink [overflow-wrap:anywhere]">{children}</dd>
    </div>
  );
}

export function ProfileCard() {
  const me = useMe();
  const kas = me.accounts.map((account) => account.name).join(", ");

  return (
    <SectionCard title="Data Anda">
      <dl className="flex flex-col gap-3">
        <Row label="Nama">{me.name}</Row>
        <Row label="Username">{me.username}</Row>
        <Row label="Peran">{ROLE_LABEL[me.role]}</Row>
        {me.role === "staff" && <Row label="Kas yang boleh dipakai">{kas || "Belum ada. Hubungi manager."}</Row>}
      </dl>
    </SectionCard>
  );
}
