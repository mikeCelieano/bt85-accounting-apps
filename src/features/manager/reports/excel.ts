import type { Workbook, Worksheet } from "exceljs";
import { XLSX_TYPE } from "./deliver";

export const IDR_FORMAT = '"IDR "#,##0.00';
export const DATE_FORMAT = "dd/mm/yyyy";
export const DATE_TIME_FORMAT = "dd/mm/yyyy hh:mm";
export const PERCENT_FORMAT = "0.0%";
const WIB_OFFSET_MS = 7 * 3_600_000;

export type Column = { header: string; width: number; format?: string; align?: "right" };

/** A calendar day as a date cell; Excel keeps no zone, so the value is the day itself. */
export const dayCell = (iso: string) => new Date(`${iso}T00:00:00Z`);
/** A moment as a date-time cell showing the WIB wall clock. */
export const momentCell = (iso: string) => new Date(Date.parse(iso) + WIB_OFFSET_MS);

export async function newWorkbook(): Promise<Workbook> {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "BT85";
  workbook.created = new Date();
  return workbook;
}

function styleHeader(row: ReturnType<Worksheet["getRow"]>, columns: Column[]) {
  row.font = { bold: true };
  row.height = 24;
  row.eachCell((cell, index) => {
    cell.alignment = { vertical: "middle", wrapText: true, horizontal: columns[index - 1]?.align };
  });
}

function styleBody(row: ReturnType<Worksheet["getRow"]>, columns: Column[]) {
  columns.forEach((column, index) => {
    const cell = row.getCell(index + 1);
    if (column.format) cell.numFmt = column.format;
    if (column.align) cell.alignment = { horizontal: column.align };
  });
}

export function addTable(workbook: Workbook, name: string, columns: Column[], rows: unknown[][]): Worksheet {
  const sheet = workbook.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  sheet.columns = columns.map((column) => ({ header: column.header, width: column.width }));
  for (const row of rows) sheet.addRow(row);

  styleHeader(sheet.getRow(1), columns);
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber > 1) styleBody(row, columns);
  });
  if (rows.length > 0) sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
  return sheet;
}

/** `formats` overrides the column number format for single cells, by cell index. `detail` marks a breakdown line of the row above it. */
export type SheetRow = { values: unknown[]; emphasis?: boolean; detail?: boolean; formats?: (string | undefined)[] };

const DETAIL_INK = "FF4B5567";

/** A sheet that starts with a title and a few lines of context; the panes freeze below the column headers. */
export function addReportSheet(
  workbook: Workbook,
  options: { name: string; title: string; meta: string[]; columns: Column[]; rows: SheetRow[] },
): Worksheet {
  const { name, title, meta, columns, rows } = options;
  const sheet = workbook.addWorksheet(name);
  sheet.columns = columns.map((column) => ({ width: column.width }));
  sheet.addRow([title]).font = { bold: true, size: 14 };
  for (const line of meta) sheet.addRow([line]);
  sheet.addRow([]);

  const header = sheet.addRow(columns.map((column) => column.header));
  styleHeader(header, columns);
  for (const row of rows) {
    const added = sheet.addRow(row.values);
    styleBody(added, columns);
    row.formats?.forEach((format, index) => {
      if (format) added.getCell(index + 1).numFmt = format;
    });
    if (row.detail) {
      added.font = { color: { argb: DETAIL_INK } };
      added.getCell(1).alignment = { ...added.getCell(1).alignment, indent: 1 };
    }
    if (row.emphasis) {
      added.font = { bold: true };
      added.eachCell((cell) => {
        cell.border = { top: { style: "thin" } };
      });
    }
  }
  sheet.views = [{ state: "frozen", ySplit: header.number }];
  return sheet;
}

export async function toBlob(workbook: Workbook): Promise<Blob> {
  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], { type: XLSX_TYPE });
}
