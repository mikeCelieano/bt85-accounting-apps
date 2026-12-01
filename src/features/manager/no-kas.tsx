import { Plus, Wallet } from "lucide-react";
import { ButtonLink, EmptyState } from "@/components/ui";

export function NoKasState() {
  return (
    <EmptyState
      icon={Wallet}
      title="Belum ada kas"
      description="Buat kas pertama supaya bisa mulai mencatat pemasukan, pengeluaran, dan transfer."
      action={
        <ButtonLink href="/pengaturan/kas/" icon={Plus} size="lg">
          Buat kas
        </ButtonLink>
      }
    />
  );
}
