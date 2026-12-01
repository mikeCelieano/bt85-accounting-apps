"use client";

import { Check, X } from "lucide-react";
import { useState } from "react";
import { Badge, Banner, Button, ConfirmDialog, EmptyState, SegmentedControl, SkeletonList, TextArea, useToast } from "@/components/ui";
import { decideChangeRequest, listChangeRequests, messageFor, type ApiErrorKey, type ChangeRequestListRow } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { ErrorBanner, Section, type Notice } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { BeforeAfter, CreateDetails, Decision, EntrySummary, Requested, RequestMeta, requestTitle, STATUS_CHIP, useNames, type Names } from "./request-parts";

type Tab = "pending" | "decided";
type Dialog = { action: "approve" | "reject"; request: ChangeRequestListRow } | null;

const NOTE_MAX = 500;

function Card({ request, names, onDecide }: { request: ChangeRequestListRow; names: Names; onDecide?: (action: "approve" | "reject") => void }) {
  const chip = STATUS_CHIP[request.status];
  const creating = request.request_type === "create";
  return (
    <li>
      <Section title={requestTitle(request, "manager")} actions={<Badge tone={chip.tone}>{chip.label}</Badge>}>
        <div className="flex flex-col gap-3">
          {creating ? <CreateDetails request={request} /> : <EntrySummary request={request} />}
          <RequestMeta request={request} />
          {!creating && (request.status === "pending" ? <BeforeAfter request={request} names={names} /> : <Requested request={request} names={names} />)}
          <Decision request={request} />
          {onDecide && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button icon={Check} onClick={() => onDecide("approve")}>
                Setujui
              </Button>
              <Button variant="secondary" icon={X} onClick={() => onDecide("reject")}>
                Tolak
              </Button>
            </div>
          )}
        </div>
      </Section>
    </li>
  );
}

function approveMessage(request: ChangeRequestListRow): string {
  if (request.request_type !== "create") return "Catatan akan diubah sesuai permintaan. Saldo dan laporan ikut berubah.";
  const date = request.entry_date ? formatDate(request.entry_date) : "tanggal tersebut";
  if (request.entry_kind === "transfer") {
    return `Catatan baru akan dibuat pada ${date}: transfer dari ${request.entry_account_name ?? "kas asal"} ke ${request.entry_counter_account_name ?? "kas tujuan"}. Saldo dan laporan ikut berubah.`;
  }
  return `Catatan baru akan dibuat pada ${date} di ${request.entry_account_name ?? "kas tersebut"}. Saldo dan laporan ikut berubah.`;
}

function failureText(key: ApiErrorKey, creating: boolean): Notice {
  if (key === "request_stale") return { tone: "warning", text: "Catatan sudah berubah sejak permintaan diajukan. Permintaan ini tidak bisa disetujui lagi." };
  if (key === "not_editable") return { tone: "warning", text: "Permintaan ini sudah diputuskan." };
  if (creating && key === "inactive_reference") {
    return { tone: "warning", text: "Kas, kategori, atau rincian pada pengajuan ini sudah tidak dipakai. Tolak pengajuan ini, lalu minta staf mengajukan ulang." };
  }
  return { tone: "danger", text: messageFor(key) };
}

export function ManagerInbox() {
  const [tab, setTab] = useState<Tab>("pending");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const [notice, setNotice] = useState<Notice>(null);
  const names = useNames(true);

  const list = useApi(
    () => listChangeRequests({ status: tab === "pending" ? ["pending"] : ["approved", "rejected", "stale", "cancelled"], limit: 100 }),
    `manager-${tab}`,
  );
  const requests = list.data ?? [];
  const creating = dialog?.request.request_type === "create";

  function close() {
    setDialog(null);
    setRejectNote("");
  }

  async function decide() {
    if (!dialog) return;
    const approve = dialog.action === "approve";
    const isCreate = dialog.request.request_type === "create";
    setBusy(true);
    const result = await decideChangeRequest({ id: dialog.request.id, approve, note: approve ? null : rejectNote.trim() || null });
    setBusy(false);
    close();
    if (result.ok) {
      const done = approve
        ? isCreate
          ? "Pengajuan disetujui. Catatan baru dibuat."
          : "Permintaan disetujui. Catatan diubah."
        : isCreate
          ? "Pengajuan ditolak."
          : "Permintaan ditolak.";
      setNotice(null);
      toast.success(done);
    } else {
      setNotice(failureText(result.error.key, isCreate));
    }
    list.reload();
  }

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        legend="Daftar permintaan"
        value={tab}
        onChange={(next) => {
          setTab(next);
          setNotice(null);
        }}
        options={[
          { value: "pending", label: "Menunggu" },
          { value: "decided", label: "Sudah diputuskan" },
        ]}
      />
      {notice && <Banner tone={notice.tone}>{notice.text}</Banner>}
      {list.state.status === "error" && <ErrorBanner error={list.state.error} onRetry={list.reload} />}
      {!list.data && list.state.status === "loading" && <SkeletonList rows={3} />}
      {list.data && requests.length === 0 && (
        <EmptyState
          title={tab === "pending" ? "Tidak ada permintaan yang menunggu" : "Belum ada permintaan yang diputuskan"}
          description={tab === "pending" ? "Permintaan dan pengajuan baru dari staf akan muncul di sini." : undefined}
        />
      )}
      {requests.length > 0 && (
        <ul className="flex flex-col gap-3">
          {requests.map((request) => (
            <Card key={request.id} request={request} names={names} onDecide={request.status === "pending" ? (action) => setDialog({ action, request }) : undefined} />
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={dialog?.action === "approve"}
        title={creating ? "Setujui pengajuan ini?" : "Setujui perubahan ini?"}
        confirmLabel="Ya, setujui"
        loading={busy}
        onConfirm={decide}
        onDismiss={close}
      >
        <p>{dialog ? approveMessage(dialog.request) : ""}</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={dialog?.action === "reject"}
        title={creating ? "Tolak pengajuan ini?" : "Tolak permintaan ini?"}
        confirmLabel="Ya, tolak"
        loading={busy}
        onConfirm={decide}
        onDismiss={close}
      >
        <div className="flex flex-col gap-3">
          <p>
            {creating
              ? "Catatan baru tidak dibuat. Staf akan melihat bahwa pengajuannya ditolak."
              : "Catatan tidak berubah. Staf akan melihat bahwa permintaannya ditolak."}
          </p>
          <TextArea label="Catatan untuk staff" optional value={rejectNote} maxLength={NOTE_MAX} onChange={(event) => setRejectNote(event.target.value)} />
        </div>
      </ConfirmDialog>
    </div>
  );
}
