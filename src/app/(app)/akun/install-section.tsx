"use client";

import { CircleCheck, Smartphone } from "lucide-react";
import { useInstallState } from "@/lib/pwa-install";
import { ButtonLink } from "@/components/ui/button";
import { SectionCard } from "./section-card";

export function InstallSection() {
  const { standalone, installed } = useInstallState();

  return (
    <SectionCard title="Pasang aplikasi">
      {standalone || installed ? (
        <p className="flex items-start gap-3 text-base text-ink">
          <CircleCheck aria-hidden className="mt-0.5 size-5 shrink-0 text-masuk" />
          <span>Aplikasi sudah terpasang di perangkat ini.</span>
        </p>
      ) : (
        <ButtonLink href="/akun/pasang/" variant="secondary" icon={Smartphone} className="w-full sm:w-auto sm:self-start">
          Cara memasang di HP atau komputer
        </ButtonLink>
      )}
    </SectionCard>
  );
}
