import { getFullBackup, type ApiError } from "@/lib/api";
import { backupFileName, XLSX_TYPE } from "./deliver";

/** The full backup as an Excel file; the workbook code loads only now. */
export async function buildBackupFile(today: string): Promise<File | ApiError> {
  const backup = await getFullBackup();
  if (!backup.ok) return backup.error;
  const { buildBackupWorkbook } = await import("./backup");
  return new File([await buildBackupWorkbook(backup.data)], backupFileName(today), { type: XLSX_TYPE });
}
