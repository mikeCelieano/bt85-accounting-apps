"use client";

import { useState, type ReactNode } from "react";
import { ConfirmDialog } from "@/components/ui";

export type DropLinesRequest = { reason: "single" | "category"; count: number; apply: () => void };

const CATEGORY_BODY = "Daftar barang akan dihapus karena hanya untuk Pembelian.";

/** Render `dialog` beside the form dialog, never inside it, so each keeps its own focus trap and Back entry. */
export function useDropLinesConfirm(): { ask: (request: DropLinesRequest) => void; dialog: ReactNode } {
  const [state, setState] = useState<{ request: DropLinesRequest | null; open: boolean }>({ request: null, open: false });
  const { request, open } = state;
  const close = () => setState((current) => ({ ...current, open: false }));

  const dialog = (
    <ConfirmDialog
      open={open}
      variant="danger"
      title="Kembali ke satu barang?"
      confirmLabel="Ya, pakai satu barang"
      dismissLabel="Batal"
      onConfirm={() => {
        request?.apply();
        close();
      }}
      onDismiss={close}
    >
      {request?.reason === "category" ? CATEGORY_BODY : `Hanya Barang 1 yang disimpan. ${request?.count ?? 0} barang lainnya akan dihapus dari isian ini.`}
    </ConfirmDialog>
  );

  return { ask: (next) => setState({ request: next, open: true }), dialog };
}
