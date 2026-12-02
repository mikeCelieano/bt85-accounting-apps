"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Button } from "./button";
import { cn } from "./cn";
import { EmptyState } from "./empty-state";
import { SkeletonList } from "./skeleton";
import { SelectChevron, selectClasses } from "./select";

export type RowTone = "in" | "out" | "transfer" | "neutral";
export type PhoneSlot = "tag" | "primary" | "secondary" | "amount" | "subAmount";
type SortDirection = "asc" | "desc";
export type SortState = { id: string; dir: SortDirection };
export type PageSize = number | "all";

export type DataColumn<T> = {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Right-aligns and keeps the figure on one line; use for money and counts. */
  numeric?: boolean;
  /** Makes the header a sort button; null and undefined sort last. */
  sortValue?: (row: T) => string | number | null | undefined;
  sortAscLabel?: string;
  sortDescLabel?: string;
  className?: string;
  /** Where the cell goes in the stacked phone layout; columns without a slot are left out there. */
  phone?: PhoneSlot;
};

export type DataTableProps<T> = {
  /** Describes the table to screen readers; not shown. */
  caption: string;
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  rowTone?: (row: T) => RowTone;
  actionHeader?: string;
  renderAction?: (row: T, layout: "table" | "stack") => ReactNode;
  /** Controlled sort; leave undefined for the table to sort by itself. */
  sort?: SortState | null;
  defaultSort?: SortState | null;
  onSortChange?: (sort: SortState | null) => void;
  /** Replaces the rows with placeholders; use for the first load. */
  loading?: boolean;
  /** Keeps the rows on screen, dimmed, while newer ones load, so the page does not change height. */
  busy?: boolean;
  loadingRows?: number;
  empty?: ReactNode;
  toolbar?: ReactNode;
  /** The page size control shows from md up; phones use the default size and keep the pager. */
  pageSizeOptions?: readonly PageSize[];
  pageSize?: PageSize;
  defaultPageSize?: PageSize;
  onPageSizeChange?: (size: PageSize) => void;
  /** Word after the page size control: "Tampilkan 25 catatan". */
  noun?: string;
  /** Totals by column id, shown as a table footer and as a summary block on phones; covers all rows, not just the page. */
  footer?: Partial<Record<string, ReactNode>>;
  footerLabel?: string;
  /**
   * CSS `top` that makes the header row stick below fixed bars while the page scrolls. It only sticks while the table
   * fits its width: a table that scrolls sideways is its own scroll container, which cannot stick to the page.
   */
  stickyHeaderTop?: string;
  /**
   * Caps the table's height (any CSS length) so the rows scroll inside their own box with the header pinned, instead of
   * lengthening the page. The stacked list is capped the same way only from md up: on a phone it grows with the page,
   * so there is never a scroll inside a scroll.
   */
  scrollHeight?: string;
  /**
   * Replaces a row's stacked card on phones with one tappable control (for example a button that opens the details).
   * Row actions are then left out of the phone layout.
   */
  phoneRow?: (row: T) => ReactNode;
  /** Leaves out the phone sort menu, for pages that offer sorting somewhere else. */
  hidePhoneSort?: boolean;
  dense?: boolean;
  /** Viewport width from which rows are shown as a table; narrower screens get stacked cards. Defaults to medium (768px). */
  tableFrom?: TableFrom;
  className?: string;
};

export type TableFrom = "md" | "xl";

// Literal class names, so Tailwind can see them.
const TABLE_FROM: Record<TableFrom, { table: string; stack: string }> = {
  md: { table: "md:block", stack: "md:hidden" },
  xl: { table: "xl:block", stack: "xl:hidden" },
};

const TINT: Record<RowTone, string> = {
  neutral: "",
  in: "bg-masuk-soft/60",
  out: "bg-keluar-soft/60",
  transfer: "bg-pindah-soft/60",
};

// Opaque twins of TINT (the same colour over the white table surface) so a sticky cell hides what scrolls beneath it.
const SOLID_TINT: Record<RowTone, string> = {
  neutral: "bg-surface group-hover/row:bg-[color-mix(in_srgb,var(--color-sunken)_60%,white)]",
  in: "bg-[color-mix(in_srgb,var(--color-masuk-soft)_60%,white)]",
  out: "bg-[color-mix(in_srgb,var(--color-keluar-soft)_60%,white)]",
  transfer: "bg-[color-mix(in_srgb,var(--color-pindah-soft)_60%,white)]",
};

function compare(a: string | number | null | undefined, b: string | number | null | undefined): number {
  if (a == null && b == null) return 0;
  if (a == null) return 1;
  if (b == null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "id");
}

function sortLabels<T>(column: DataColumn<T>, sample: T | undefined) {
  const numeric = column.numeric || (sample !== undefined && typeof column.sortValue?.(sample) === "number");
  return {
    asc: column.sortAscLabel ?? (numeric ? "Terkecil dulu" : "A ke Z"),
    desc: column.sortDescLabel ?? (numeric ? "Terbesar dulu" : "Z ke A"),
  };
}

export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  rowTone,
  actionHeader = "Aksi",
  renderAction,
  sort: controlledSort,
  defaultSort = null,
  onSortChange,
  loading = false,
  busy = false,
  loadingRows = 6,
  empty,
  toolbar,
  pageSizeOptions,
  pageSize: controlledSize,
  defaultPageSize,
  onPageSizeChange,
  noun = "catatan",
  footer,
  footerLabel = "Total",
  stickyHeaderTop,
  scrollHeight,
  phoneRow,
  hidePhoneSort = false,
  dense = false,
  tableFrom = "md",
  className,
}: DataTableProps<T>) {
  const [innerSort, setInnerSort] = useState<SortState | null>(defaultSort);
  const [innerSize, setInnerSize] = useState<PageSize>(defaultPageSize ?? pageSizeOptions?.[0] ?? "all");
  const [page, setPage] = useState(0);
  const sizeId = useId();
  const sortId = useId();
  const regionRef = useRef<HTMLDivElement>(null);
  const [scrollsSideways, setScrollsSideways] = useState(false);

  const sortControlled = controlledSort !== undefined;
  const sort = sortControlled ? controlledSort : innerSort;
  const size = controlledSize ?? innerSize;

  const setSort = (next: SortState | null) => {
    if (!sortControlled) setInnerSort(next);
    onSortChange?.(next);
    setPage(0);
  };

  const ordered = useMemo(() => {
    const column = sort && columns.find((c) => c.id === sort.id);
    if (sortControlled || !sort || !column?.sortValue) return rows;
    const read = column.sortValue;
    const factor = sort.dir === "asc" ? 1 : -1;
    return rows
      .map((row, index) => ({ row, index }))
      .sort((x, y) => factor * compare(read(x.row), read(y.row)) || x.index - y.index)
      .map(({ row }) => row);
  }, [rows, columns, sort, sortControlled]);

  const total = ordered.length;
  const paged = size !== "all" && total > size;
  const pageCount = paged ? Math.ceil(total / size) : 1;
  const current = Math.min(page, pageCount - 1);
  const visible = paged ? ordered.slice(current * size, current * size + size) : ordered;
  const sortable = columns.filter((column) => column.sortValue);
  const phoneColumns = (slot: PhoneSlot) => columns.filter((column) => column.phone === slot);

  const toggle = (column: DataColumn<T>) => {
    setSort({ id: column.id, dir: sort?.id === column.id && sort.dir === "asc" ? "desc" : "asc" });
  };

  const sortedColumn = sort && columns.find((column) => column.id === sort.id);
  const announcement = sort && sortedColumn ? `Diurutkan menurut ${sortedColumn.header}, ${sort.dir === "asc" ? "naik" : "turun"}` : "";

  const showControls = Boolean(toolbar) || Boolean(pageSizeOptions?.length);

  const pageSizeControl = (id: string, className?: string) =>
    pageSizeOptions && pageSizeOptions.length > 0 ? (
      <label htmlFor={id} className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-base text-ink", className)}>
        <span>Tampilkan</span>
        <span className="relative">
          <select
            id={id}
            value={String(size)}
            onChange={(event) => {
              const next: PageSize = event.currentTarget.value === "all" ? "all" : Number(event.currentTarget.value);
              if (controlledSize === undefined) setInnerSize(next);
              onPageSizeChange?.(next);
              setPage(0);
            }}
            className={cn(selectClasses, "w-auto pr-9 font-bold")}
          >
            {pageSizeOptions.map((option) => (
              <option key={option} value={String(option)}>
                {option === "all" ? "Semua" : option}
              </option>
            ))}
          </select>
          <SelectChevron />
        </span>
        <span>{noun}</span>
      </label>
    ) : null;
  const boxed = scrollHeight !== undefined;
  const stickable = boxed || (stickyHeaderTop !== undefined && !scrollsSideways);
  const headerTop = boxed ? "0px" : stickyHeaderTop;
  const boxStyle = boxed ? ({ "--box-max": scrollHeight } as CSSProperties) : undefined;
  const actionSticky = scrollsSideways;
  const showTable = !loading && total > 0;

  useEffect(() => {
    const region = regionRef.current;
    const table = region?.querySelector("table");
    if (!region || !table) return;
    const measure = () => setScrollsSideways(table.offsetWidth > region.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(region);
    observer.observe(table);
    return () => observer.disconnect();
  }, [showTable]);

  const stackedRow = (row: T) => {
    if (phoneRow) return <li key={rowKey(row)}>{phoneRow(row)}</li>;
    const tags = phoneColumns("tag");
    const heads = phoneColumns("primary");
    const sides = [...phoneColumns("amount"), ...phoneColumns("subAmount")];
    return (
      <li key={rowKey(row)} className={cn("flex flex-col gap-1 px-3 py-2.5", TINT[rowTone?.(row) ?? "neutral"])}>
        {(heads.length > 0 || sides.length > 0) && (
          <div className="flex items-start justify-between gap-x-3">
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              {heads.map((column) => (
                <div key={column.id} className="font-semibold text-ink [overflow-wrap:anywhere]">
                  {column.cell(row)}
                </div>
              ))}
            </div>
            <div className="ml-auto flex max-w-[60%] shrink-0 flex-col items-end gap-0.5 text-right">
              {phoneColumns("amount").map((column) => (
                <div key={column.id} className="text-lg font-bold tabular-nums leading-snug [overflow-wrap:anywhere]">
                  {column.cell(row)}
                </div>
              ))}
              {phoneColumns("subAmount").map((column) => (
                <div key={column.id} className="tabular-nums text-ink-soft [overflow-wrap:anywhere]">
                  {column.header}: <span className="font-semibold text-ink">{column.cell(row)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 [&>div>.flex-col]:flex-row [&>div>.flex-col]:flex-wrap [&>div>.flex-col]:items-center [&>div>.flex-col]:gap-x-2 [&>div>.flex-col]:gap-y-1">
            {tags.map((column) => (
              <div key={column.id}>{column.cell(row)}</div>
            ))}
          </div>
        )}
        {phoneColumns("secondary").map((column) => (
          <div key={column.id} className="text-ink-soft [overflow-wrap:anywhere]">
            {column.cell(row)}
          </div>
        ))}
        {renderAction && (
          <div className="mt-1 flex flex-wrap justify-end gap-2 border-t border-line pt-1 [&>*]:flex-auto [&>div]:flex [&>div]:flex-wrap [&>div]:gap-2 [&>div>*]:flex-auto [&>div>*:only-child]:flex-none">
            {renderAction(row, "stack")}
          </div>
        )}
      </li>
    );
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {showControls && (
        <div className={cn("flex flex-wrap items-start justify-between gap-x-4 gap-y-2", !toolbar && "max-md:hidden")}>
          <div className="min-w-0 max-sm:w-full">{toolbar}</div>
          {pageSizeControl(sizeId, "max-md:hidden")}
        </div>
      )}

      <p role="status" className="sr-only">
        {announcement}
      </p>

      {loading ? (
        <div className="rounded-card border border-line bg-surface p-2.5">
          <SkeletonList rows={loadingRows} />
        </div>
      ) : total === 0 ? (
        (empty ?? <EmptyState title="Belum ada data" />)
      ) : (
        <>
          {sortable.length > 0 && !hidePhoneSort && (
            <div className={cn("flex items-center gap-2", TABLE_FROM[tableFrom].stack)}>
              <label htmlFor={sortId} className="shrink-0 text-base font-bold text-ink">
                Urutkan
              </label>
              <div className="relative min-w-0 flex-1">
                <select
                  id={sortId}
                  value={sort ? `${sort.id}:${sort.dir}` : ""}
                  onChange={(event) => {
                    const [id, dir] = event.currentTarget.value.split(":");
                    setSort(id ? { id, dir: dir as SortDirection } : null);
                  }}
                  className={selectClasses}
                >
                  {!sort && (
                    <option value="" disabled>
                      Pilih urutan
                    </option>
                  )}
                  {sortable.flatMap((column) => {
                    const labels = sortLabels(column, rows[0]);
                    return [
                      <option key={`${column.id}:asc`} value={`${column.id}:asc`}>
                        {column.header}: {labels.asc}
                      </option>,
                      <option key={`${column.id}:desc`} value={`${column.id}:desc`}>
                        {column.header}: {labels.desc}
                      </option>,
                    ];
                  })}
                </select>
                <SelectChevron />
              </div>
            </div>
          )}

          <div
            ref={regionRef}
            role="region"
            aria-label={caption}
            aria-busy={busy || undefined}
            tabIndex={0}
            style={boxStyle}
            className={cn(
              "hidden rounded-card border border-line bg-surface transition-opacity",
              TABLE_FROM[tableFrom].table,
              boxed ? "max-h-(--box-max) overflow-auto" : stickable ? "overflow-clip" : "overflow-x-auto",
              busy && "opacity-60",
            )}
          >
            <table className="w-full min-w-[42rem] border-collapse text-base">
              <caption className="sr-only">{caption}</caption>
              <thead data-surface="dark" className="bg-nav text-nav-ink">
                <tr>
                  {columns.map((column) => {
                    const active = sort?.id === column.id;
                    const Icon = sort && active ? (sort.dir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
                    return (
                      <th
                        key={column.id}
                        scope="col"
                        aria-sort={column.sortValue ? (sort && active ? (sort.dir === "asc" ? "ascending" : "descending") : "none") : undefined}
                        style={stickable ? { top: headerTop } : undefined}
                        className={cn(
                          "h-target bg-nav py-0 font-bold",
                          dense ? "px-2" : "px-3",
                          stickable && "sticky z-10",
                          column.numeric ? "text-right" : "text-left",
                          column.className,
                        )}
                      >
                        {column.sortValue ? (
                          <button
                            type="button"
                            onClick={() => toggle(column)}
                            className={cn(
                              "-mx-2 inline-flex min-h-target items-center gap-1.5 rounded-control px-2 font-bold hover:bg-nav-hover",
                              column.numeric && "flex-row-reverse",
                            )}
                          >
                            <span>{column.header}</span>
                            <Icon aria-hidden className={cn("size-4 shrink-0", !active && "text-nav-muted")} />
                          </button>
                        ) : (
                          column.header
                        )}
                      </th>
                    );
                  })}
                  {renderAction && (
                    <th
                      scope="col"
                      style={stickable ? { top: headerTop } : undefined}
                      className={cn(
                        "h-target w-px whitespace-nowrap bg-nav px-3 py-0 text-right font-bold",
                        stickable && "sticky z-10",
                        actionSticky && "sticky right-0 z-20 shadow-[inset_1px_0_0_var(--color-nav-line)]",
                      )}
                    >
                      {actionHeader}
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => {
                  const tone = rowTone?.(row) ?? "neutral";
                  return (
                    <tr key={rowKey(row)} className={cn("group/row border-t border-line", TINT[tone], tone === "neutral" && "hover:bg-sunken/60")}>
                      {columns.map((column) => (
                        <td
                          key={column.id}
                          className={cn(
                            "h-target align-top",
                            dense ? "px-2 py-1" : "px-3 py-1.5",
                            column.numeric && "whitespace-nowrap text-right font-bold tabular-nums",
                            column.className,
                          )}
                        >
                          {column.cell(row)}
                        </td>
                      ))}
                      {renderAction && (
                        <td
                          className={cn(
                            "w-px whitespace-nowrap px-2 py-0.5 text-right align-middle",
                            actionSticky && cn("sticky right-0 z-[1] shadow-[inset_1px_0_0_var(--color-line)]", SOLID_TINT[tone]),
                          )}
                        >
                          {renderAction(row, "table")}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              {footer && (
                <tfoot>
                  <tr className="border-t-2 border-ink/30 bg-sunken font-bold">
                    {columns.map((column, index) => (
                      <td
                        key={column.id}
                        className={cn("h-target px-3 py-2", column.numeric && "whitespace-nowrap text-right tabular-nums", column.className)}
                      >
                        {footer[column.id] ?? (index === 0 ? footerLabel : null)}
                      </td>
                    ))}
                    {renderAction && <td className={cn(actionSticky && "sticky right-0 bg-sunken shadow-[inset_1px_0_0_var(--color-line)]")} />}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <ul
            aria-label={caption}
            aria-busy={busy || undefined}
            style={boxStyle}
            className={cn(
              "flex flex-col divide-y divide-line rounded-card border border-line bg-surface transition-opacity",
              "overflow-hidden",
              boxed && "md:max-h-(--box-max) md:overflow-y-auto",
              TABLE_FROM[tableFrom].stack,
              busy && "opacity-60",
            )}
          >
            {visible.map((row) => stackedRow(row))}
          </ul>

          {footer && (
            <div className={cn("flex flex-col gap-1 rounded-card border border-line bg-sunken px-3 py-2.5", TABLE_FROM[tableFrom].stack)}>
              <p className="font-bold">{footerLabel}</p>
              <dl className="flex flex-col gap-1">
              {columns
                .filter((column) => footer[column.id] != null)
                .map((column) => (
                  <div key={column.id} className="flex flex-wrap justify-between gap-x-3">
                    <dt>{column.header}</dt>
                    <dd className="font-bold tabular-nums">{footer[column.id]}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {paged && (
            <nav aria-label="Halaman" className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-base text-ink-soft">
                Menampilkan {current * size + 1}–{Math.min(total, current * size + size)} dari {total} {noun}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" aria-disabled={current === 0 || undefined} onClick={() => setPage(Math.max(0, current - 1))}>
                  Sebelumnya
                </Button>
                <span className="text-base font-bold tabular-nums">
                  {current + 1} / {pageCount}
                </span>
                <Button
                  variant="secondary"
                  aria-disabled={current >= pageCount - 1 || undefined}
                  onClick={() => setPage(Math.min(pageCount - 1, current + 1))}
                >
                  Berikutnya
                </Button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
