"use client";

import { LogOut } from "lucide-react";
import { useState } from "react";
import { countPendingWork, signOut, useMe } from "@/lib/auth";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { closeLayersThen } from "@/components/ui/modal-history";
import { SectionCard } from "./section-card";

export function SignOutSection() {
  const me = useMe();
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState(0);
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const ask = async () => {
    setChecking(true);
    setPending(await countPendingWork(me.user_id));
    setChecking(false);
    setOpen(true);
  };

  const leave = () => {
    setLeaving(true);
    // A full load drops the old user's state in memory and replaces the dialog's history entry, so no Back step can race it.
    closeLayersThen(async () => {
      try {
        await signOut();
      } finally {
        window.location.replace("/masuk/");
      }
    });
  };

  const hasPending = pending > 0;

  return (
    <SectionCard title="Log Out">
      <Button variant="danger" icon={LogOut} loading={checking} loadingLabel="Memeriksa…" onClick={ask} className="w-full sm:w-auto sm:self-start">
        Log Out
      </Button>
      <ConfirmDialog
        open={open}
        variant="danger"
        title="Log Out?"
        confirmLabel="Log Out"
        dismissLabel="Tidak jadi"
        loading={leaving}
        loadingLabel="Log Out…"
        onConfirm={leave}
        onDismiss={() => setOpen(false)}
      >
        {hasPending
          ? `${pending} catatan belum terkirim ke server. Catatan itu tetap tersimpan di HP ini dan akan terkirim saat Anda masuk lagi di HP ini.`
          : "Anda perlu masuk lagi dengan username dan password."}
      </ConfirmDialog>
    </SectionCard>
  );
}
