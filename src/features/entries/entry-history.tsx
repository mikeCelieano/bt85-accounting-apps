"use client";

import { Banner, SkeletonList } from "@/components/ui";
import { getEntryHistory, type EntryHistoryItem, type EntryHistoryLine, type EntryKind, type ReferenceData } from "@/lib/api";
import { formatDateSafe, formatDateTimeSafe, formatIDR } from "@/lib/format";
import { describeLineChanges, describeLines, type LineNames } from "./line-model";
import { useAsyncData } from "./use-async";

const FIELD_LABEL: Record<string, string> = {
  entry_date: "Tanggal",
  amount: "Nominal",
  note: "Deskripsi",
  account_id: "Kas",
  source_account_id: "Kas asal",
  destination_account_id: "Kas tujuan",
  category_id: "Kategori",
  subcategory_id: "Rincian",
  item_id: "Nama barang",
  employee_id: "Untuk karyawan",
  is_in_out: "Transaksi In-Out",
};

function show(key: string, value: unknown, reference: ReferenceData | null): string {
  if (value === null || value === undefined || value === "") return "kosong";
  if (key === "entry_date") return formatDateSafe(String(value));
  if (key === "amount") return formatIDR(Number(value));
  if (key === "is_in_out") return value ? "Ya" : "Tidak";
  if (key.endsWith("account_id")) return reference?.accounts.find((account) => account.id === value)?.name ?? "kas lain";
  if (key === "category_id") return reference?.categories.find((category) => category.id === value)?.name ?? "kategori lain";
  if (key === "employee_id") return reference?.employees?.find((employee) => employee.id === value)?.name ?? "karyawan lain";
  if (key === "item_id") {
    const found = reference?.categories.flatMap((category) => category.subcategories).flatMap((sub) => sub.items ?? []).find((item) => item.id === value);
    return found?.name ?? "barang lain";
  }
  if (key === "subcategory_id") {
    const found = reference?.categories.flatMap((category) => category.subcategories).find((sub) => sub.id === value);
    return found?.name ?? "rincian lain";
  }
  return String(value);
}

const linesOf = (data: Record<string, unknown> | null): EntryHistoryLine[] => (Array.isArray(data?.lines) ? (data.lines as EntryHistoryLine[]) : []);

function lineNames(reference: ReferenceData | null): LineNames {
  const subcategories = reference?.categories.flatMap((category) => category.subcategories) ?? [];
  return {
    subcategory: (id) => subcategories.find((sub) => sub.id === id)?.name ?? "rincian lain",
    item: (id) => {
      const found = subcategories.flatMap((sub) => sub.items ?? []).find((entry) => entry.id === id);
      if (!found) return "barang lain";
      return found.code === "OTHERS" ? null : found.name;
    },
  };
}

function describe(item: EntryHistoryItem, reference: ReferenceData | null): string[] {
  if (item.action === "INSERT") {
    const created = linesOf(item.new_data);
    return created.length > 1 ? [`Catatan dibuat dengan ${created.length} barang.`, ...describeLines(created, lineNames(reference))] : ["Catatan dibuat."];
  }
  if (item.action === "DELETE") return ["Catatan dihapus."];
  const before = item.old_data ?? {};
  const after = item.new_data ?? {};
  const listBefore = linesOf(item.old_data);
  const listAfter = linesOf(item.new_data);
  const lines: string[] = [];

  if (!before.voided_at && after.voided_at) {
    lines.push(after.void_reason ? `Catatan dihapus. Alasan: ${String(after.void_reason)}` : "Catatan dihapus.");
  } else if (before.voided_at && !after.voided_at) {
    lines.push("Catatan dipulihkan.");
  }
  const bothLists = listBefore.length > 0 && listAfter.length > 0;
  for (const [key, label] of Object.entries(FIELD_LABEL)) {
    // With a list, the rincian and item of the entry only mirror Barang 1, which the list changes say better.
    if (bothLists && (key === "subcategory_id" || key === "item_id")) continue;
    if (before[key] !== after[key] && (key in before || key in after)) {
      lines.push(`${label} diubah dari ${show(key, before[key], reference)} menjadi ${show(key, after[key], reference)}.`);
    }
  }
  lines.push(...describeLineChanges(listBefore, listAfter, lineNames(reference)));
  return lines.length > 0 ? lines : ["Data diperbarui."];
}

export function EntryHistory({ kind, id, version, reference }: { kind: EntryKind; id: string; version: number; reference: ReferenceData | null }) {
  const history = useAsyncData(`${kind}:${id}:${version}`, () => getEntryHistory(kind, id));

  return (
    <section aria-labelledby="riwayat-perubahan" className="flex flex-col gap-2">
      <h3 id="riwayat-perubahan" className="text-xl font-bold text-ink">
        Riwayat perubahan
      </h3>
      {history.loading ? (
        <SkeletonList rows={2} />
      ) : !history.data?.ok ? (
        <Banner tone="info" action={{ label: "Coba lagi", onClick: history.reload }}>
          {history.data?.error.message}
        </Banner>
      ) : (
        <ol className="flex flex-col gap-3">
          {history.data.data.map((item) => (
            <li key={item.id} className="flex flex-col gap-1 rounded-card border-2 border-line bg-surface p-[14px]">
              <p className="text-base font-bold text-ink [overflow-wrap:anywhere]">
                {item.changed_by_name ?? "Sistem"}, {formatDateTimeSafe(item.changed_at)}
              </p>
              {describe(item, reference).map((line) => (
                <p key={line} className="text-base text-ink [overflow-wrap:anywhere]">
                  {line}
                </p>
              ))}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
