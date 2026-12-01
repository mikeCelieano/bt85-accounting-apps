"use client";

import { Undo2 } from "lucide-react";
import { useState } from "react";
import { Badge, Banner, Button, ConfirmDialog, EmptyState, SkeletonList, useToast } from "@/components/ui";
import { cancelChangeRequest, listChangeRequests, messageFor, type ChangeRequestListRow } from "@/lib/api";
import { ErrorBanner, Section, type Notice } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { CreateDetails, Decision, EntrySummary, Requested, RequestMeta, requestTitle, STATUS_CHIP, useNames } from "./request-parts";

export function MyRequests() {
  const [target, setTarget] = useState<ChangeRequestListRow | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [notice, setNotice] = useState<Notice>(null);
  const names = useNames(false);
  const list = useApi(() => listChangeRequests({ limit: 100 }), "mine");
  const requests = list.data ?? [];
  const creating = target?.request_type === "create";

  async function withdraw() {
    if (!target) return;
    const wasCreate = target.request_type === "create";
    setBusy(true);
    const result = await cancelChangeRequest(target.id);
    setBusy(false);
    setTarget(null);
    if (result.ok) {
      setNotice(null);
      toast.success(wasCreate ? "Pengajuan ditarik." : "Permintaan ditarik.");
    } else if (result.error.key === "not_editable") setNotice({ tone: "warning", text: "Permintaan ini sudah diputuskan, jadi tidak bisa ditarik." });
    else setNotice({ tone: "danger", text: messageFor(result.error.key) });
    list.reload();
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      {list.state.status === "error" && <ErrorBanner error={list.state.error} onRetry={list.reload} />}
      {!list.data && list.state.status === "loading" && <SkeletonList rows={3} />}
      {list.data && requests.length === 0 && (
        <EmptyState
          title="Belum ada permintaan"
          description="Untuk mengubah atau menghapus catatan hari sebelumnya, buka kas Anda, pilih catatannya, lalu pilih Ajukan Perubahan."
        />
      )}
      {requests.length > 0 && (
        <ul className="flex flex-col gap-3">
          {requests.map((request) => {
            const chip = STATUS_CHIP[request.status];
            const isCreate = request.request_type === "create";
            return (
              <li key={request.id}>
                <Section title={requestTitle(request, "staff")} actions={<Badge tone={chip.tone}>{chip.label}</Badge>}>
                  <div className="flex flex-col gap-3">
                    {isCreate ? <CreateDetails request={request} /> : <EntrySummary request={request} />}
                    <RequestMeta request={request} />
                    {!isCreate && <Requested request={request} names={names} />}
                    <Decision request={request} />
                    {request.status === "pending" && (
                      <Button variant="secondary" icon={Undo2} onClick={() => setTarget(request)} className="w-full sm:w-auto sm:self-start">
                        {isCreate ? "Tarik pengajuan" : "Tarik permintaan"}
                      </Button>
                    )}
                  </div>
                </Section>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={target !== null}
        title={creating ? "Tarik pengajuan ini?" : "Tarik permintaan ini?"}
        confirmLabel={creating ? "Ya, tarik pengajuan" : "Ya, tarik permintaan"}
        loading={busy}
        onConfirm={withdraw}
        onDismiss={() => setTarget(null)}
      >
        <p>
          {creating
            ? "Manager tidak akan melihat pengajuan ini lagi. Catatan baru tidak dibuat."
            : "Manager tidak akan melihat permintaan ini lagi. Catatan tetap seperti sekarang."}
        </p>
      </ConfirmDialog>
    </div>
  );
}
