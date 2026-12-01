export const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const PDF_TYPE = "application/pdf";

type FileKind = "pdf" | "xlsx";

export const kasReportFileName = (title: "Harian" | "Bulanan" | "Tahunan", period: string, extension: FileKind) =>
  `Laporan-Kas-${title}-${period}.${extension}`;

export const fullReportFileName = (from: string, to: string, extension: FileKind) => `Laporan-Lengkap-BT85-${from}-sd-${to}.${extension}`;

export const ledgerFileName = (kasName: string, month: string, extension: FileKind) => {
  const slug = kasName.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "");
  return `Buku-Kas-${slug || "Kas"}-${month}.${extension}`;
};

export const backupFileName = (today: string) => `Cadangan-BT85-${today}.xlsx`;

/** Phones and tablets open a share sheet; on a desktop a download is what people expect. */
export function canShareFile(file: File): boolean {
  return (
    typeof navigator !== "undefined" &&
    typeof navigator.canShare === "function" &&
    window.matchMedia("(pointer: coarse)").matches &&
    navigator.canShare({ files: [file] })
  );
}

/** Must run inside a tap: phones only open the share sheet for a fresh gesture. */
export async function shareFile(file: File): Promise<"shared" | "cancelled" | "failed"> {
  try {
    await navigator.share({ files: [file], title: file.name });
    return "shared";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError" ? "cancelled" : "failed";
  }
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.rel = "noopener";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
