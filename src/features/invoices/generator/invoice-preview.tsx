"use client";

import { Download, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useState, type CSSProperties } from "react";
import { Button, Dialog, cn } from "@/components/ui";
import { getSignature, type Invoice } from "@/lib/api";
import { formatDate, formatIDR } from "@/lib/format";
import { amountInWords, discountLabel, formatPercent, formatQuantity } from "../labels";
import { COLUMNS, FILL, INK, NAV, RULE, SOFT, type Column } from "../pdf/layout";

/** A4 in PDF points. Every size below is in the same points, scaled by `--pt`, so the sheet keeps the PDF's proportions. */
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const PAGE_PADDING = 40;
const CONTENT_WIDTH = PAGE_WIDTH - 2 * PAGE_PADDING;
const ROW_INDENT = 4;
const CELL_GAP = 6;
const ZOOM_MIN_WIDTH = "52rem";

const pt = (value: number) => `calc(${value} * var(--pt))`;
const rule = (width: number, color: string) => `${pt(width)} solid ${color}`;

const S = {
  sheet: {
    boxSizing: "border-box",
    width: pt(PAGE_WIDTH),
    minHeight: pt(PAGE_HEIGHT),
    padding: pt(PAGE_PADDING),
    background: "#ffffff",
    color: INK,
    fontFamily: "Helvetica, Arial, 'Liberation Sans', sans-serif",
    fontSize: pt(9.5),
    lineHeight: 1.35,
    textAlign: "left",
    overflowWrap: "anywhere",
  },
  header: { display: "flex", justifyContent: "space-between", alignItems: "flex-start" },
  company: { flex: 1, minWidth: 0, paddingRight: pt(24) },
  logo: { display: "block", height: pt(46), width: pt(150), objectFit: "contain", objectPosition: "left center", marginBottom: pt(6) },
  companyName: { fontSize: pt(15), lineHeight: 1.25, fontWeight: 700, color: NAV },
  muted: { color: SOFT, whiteSpace: "pre-wrap" },
  meta: { width: pt(188), flexShrink: 0 },
  title: { fontSize: pt(26), lineHeight: 1.1, fontWeight: 700, color: NAV, letterSpacing: pt(1.5), textAlign: "right", marginBottom: pt(6) },
  metaRow: { display: "flex", justifyContent: "space-between", gap: pt(8), padding: `${pt(1)} 0` },
  metaLabel: { color: SOFT },
  metaValue: { textAlign: "right" },
  bold: { fontWeight: 700 },
  placeholder: { fontStyle: "italic", color: SOFT },
  rule: { marginTop: pt(14), borderBottom: rule(1.2, NAV) },
  billTo: { marginTop: pt(16), whiteSpace: "pre-wrap" },
  label: { fontSize: pt(8.5), fontWeight: 700, color: SOFT, marginBottom: pt(2) },
  customerName: { fontSize: pt(11), lineHeight: 1.3, fontWeight: 700 },
  table: { width: "100%", marginTop: pt(16), tableLayout: "fixed", borderCollapse: "collapse" },
  summary: { marginTop: pt(14), display: "flex", alignItems: "flex-start" },
  words: { flex: 1, minWidth: 0, paddingRight: pt(24) },
  italic: { fontStyle: "italic" },
  notes: { marginTop: pt(12), whiteSpace: "pre-wrap" },
  totals: { width: pt(236), flexShrink: 0, fontVariantNumeric: "tabular-nums" },
  totalLine: { display: "flex", justifyContent: "space-between", gap: pt(8), padding: `${pt(2.5)} 0` },
  grand: {
    marginTop: pt(3),
    display: "flex",
    justifyContent: "space-between",
    gap: pt(8),
    background: FILL,
    borderTop: rule(1, NAV),
    borderBottom: rule(1, NAV),
    padding: `${pt(5)} ${pt(4)}`,
    fontSize: pt(11),
    lineHeight: 1.3,
    fontWeight: 700,
  },
  signature: { marginTop: pt(26), marginLeft: "auto", width: pt(176) },
  signatureBox: { height: pt(60), display: "flex", flexDirection: "column", justifyContent: "flex-end", color: SOFT },
  signatureImage: { display: "block", height: pt(60), width: pt(176), objectFit: "contain", objectPosition: "left center" },
  signerName: { marginTop: pt(2), paddingTop: pt(3), borderTop: rule(0.75, INK), fontWeight: 700 },
} satisfies Record<string, CSSProperties>;

const columnWidth = (column: Column, index: number): string | undefined =>
  column.width === undefined ? undefined : `${(((column.width + (index === 0 ? ROW_INDENT : 0)) / CONTENT_WIDTH) * 100).toFixed(3)}%`;

const cellStyle = (column: Column, index: number): CSSProperties => ({
  padding: `${pt(5)} ${pt(CELL_GAP)} ${pt(5)} ${index === 0 ? pt(ROW_INDENT) : "0"}`,
  textAlign: column.align ?? "left",
  verticalAlign: "top",
  borderBottom: rule(0.5, RULE),
});

const headCellStyle = (column: Column, index: number): CSSProperties => ({
  ...cellStyle(column, index),
  background: FILL,
  borderBottom: rule(1, NAV),
  padding: `${pt(4.5)} ${pt(CELL_GAP)} ${pt(4.5)} ${index === 0 ? pt(ROW_INDENT) : "0"}`,
  fontSize: pt(8.5),
  fontWeight: 700,
});

export type SignatureView = { status: "loading" } | { status: "error" } | { status: "ready"; dataUrl: string | null };

export type InvoicePreviewProps = {
  invoice: Invoice;
  logoDataUrl: string | null;
  companyEmail: string | null;
  signature: SignatureView;
  /** Larger than the dialog: scrolls in both directions. */
  zoomed: boolean;
};

/** The invoice as the PDF prints it, on white paper whatever the app theme. */
export function InvoicePreview({ invoice, logoDataUrl, companyEmail, signature, zoomed }: InvoicePreviewProps) {
  const contact = [invoice.company_phone ? `Telepon ${invoice.company_phone}` : null, companyEmail ? `Email ${companyEmail}` : null].filter(Boolean).join("   |   ");
  const words = amountInWords(invoice.grand_total);
  const showBase = invoice.discount_enabled || invoice.tax_enabled;
  const sheetWidth = zoomed ? `max(200cqw, ${ZOOM_MIN_WIDTH})` : "100cqw";

  return (
    <div
      role="region"
      aria-label="Tampilan invoice"
      tabIndex={zoomed ? 0 : undefined}
      className={cn("rounded-card border border-line bg-sunken p-2 sm:p-3", zoomed ? "overflow-auto overscroll-contain" : "overflow-hidden")}
      style={{ containerType: "inline-size", maxHeight: zoomed ? "max(14rem, calc(100dvh - 22rem))" : undefined }}
    >
      <div className="shadow-card" style={{ ...S.sheet, "--pt": `calc(${sheetWidth} / ${PAGE_WIDTH})` } as CSSProperties}>
        <div style={S.header}>
          <div style={S.company}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from the company profile */}
            {logoDataUrl && <img src={logoDataUrl} alt="" style={S.logo} />}
            <p style={S.companyName}>{invoice.company_name}</p>
            <p style={S.muted}>{invoice.company_address}</p>
            {contact !== "" && <p style={S.muted}>{contact}</p>}
          </div>
          <div style={S.meta}>
            <p style={S.title}>INVOICE</p>
            <dl>
              <div style={S.metaRow}>
                <dt style={S.metaLabel}>No.</dt>
                <dd style={S.metaValue}>{invoice.number ? <span style={S.bold}>{invoice.number}</span> : <span style={S.placeholder}>Otomatis saat disimpan</span>}</dd>
              </div>
              <div style={S.metaRow}>
                <dt style={S.metaLabel}>Tanggal</dt>
                <dd style={S.metaValue}>{formatDate(invoice.invoice_date)}</dd>
              </div>
              <div style={S.metaRow}>
                <dt style={S.metaLabel}>Jatuh tempo</dt>
                <dd style={S.metaValue}>{formatDate(invoice.due_date)}</dd>
              </div>
            </dl>
          </div>
        </div>
        <div aria-hidden style={S.rule} />

        <div style={S.billTo}>
          <p style={S.label}>Ditagihkan kepada</p>
          <p style={S.customerName}>{invoice.customer_name}</p>
          <p>{invoice.customer_address}</p>
          <p>Telepon {invoice.customer_phone}</p>
        </div>

        <table style={S.table} aria-label="Daftar barang">
          <colgroup>
            {COLUMNS.map((column, index) => (
              <col key={column.label} style={{ width: columnWidth(column, index) }} />
            ))}
          </colgroup>
          <thead>
            <tr>
              {COLUMNS.map((column, index) => (
                <th key={column.label} scope="col" style={headCellStyle(column, index)}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
            {invoice.items.map((item, index) => (
              <tr key={item.position}>
                <td style={cellStyle(COLUMNS[0], 0)}>{index + 1}</td>
                <td style={{ ...cellStyle(COLUMNS[1], 1), whiteSpace: "pre-wrap" }}>{item.description}</td>
                <td style={cellStyle(COLUMNS[2], 2)}>{item.unit ?? ""}</td>
                <td style={cellStyle(COLUMNS[3], 3)}>{formatQuantity(item.quantity)}</td>
                <td style={cellStyle(COLUMNS[4], 4)}>{formatIDR(item.unit_price)}</td>
                <td style={cellStyle(COLUMNS[5], 5)}>{formatIDR(item.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div style={S.summary}>
          <div style={S.words}>
            {words && (
              <p>
                <span style={S.bold}>Terbilang: </span>
                <span style={S.italic}>{words}</span>
              </p>
            )}
            {invoice.note && (
              <div style={S.notes}>
                <p style={S.label}>Catatan / info pembayaran</p>
                <p>{invoice.note}</p>
              </div>
            )}
          </div>
          <dl style={S.totals}>
            <div style={S.totalLine}>
              <dt>Subtotal</dt>
              <dd>{formatIDR(invoice.subtotal)}</dd>
            </div>
            {invoice.discount_enabled && (
              <div style={S.totalLine}>
                <dt>Diskon ({discountLabel(invoice)})</dt>
                <dd>{formatIDR(-invoice.discount_amount)}</dd>
              </div>
            )}
            {showBase && (
              <div style={S.totalLine}>
                <dt>Dasar pajak</dt>
                <dd>{formatIDR(invoice.tax_base)}</dd>
              </div>
            )}
            {invoice.tax_enabled && (
              <div style={S.totalLine}>
                <dt>PPN {formatPercent(invoice.tax_rate)}%</dt>
                <dd>{formatIDR(invoice.tax_amount)}</dd>
              </div>
            )}
            {invoice.shipping_enabled && (
              <div style={S.totalLine}>
                <dt>Ongkos kirim</dt>
                <dd>{formatIDR(invoice.shipping_amount)}</dd>
              </div>
            )}
            <div style={S.grand}>
              <dt>Grand total</dt>
              <dd>{formatIDR(invoice.grand_total)}</dd>
            </div>
          </dl>
        </div>

        <div style={S.signature}>
          <p>Hormat kami,</p>
          <div style={S.signatureBox} aria-live="polite">
            {signature.status === "loading" && <p>Memuat tanda tangan…</p>}
            {signature.status === "error" && <p>Tanda tangan belum bisa ditampilkan.</p>}
            {/* eslint-disable-next-line @next/next/no-img-element -- a data URL from the signer's profile */}
            {signature.status === "ready" && signature.dataUrl && <img src={signature.dataUrl} alt={`Tanda tangan ${invoice.signer_name}`} style={S.signatureImage} />}
          </div>
          <p style={S.signerName}>{invoice.signer_name}</p>
        </div>
      </div>
    </div>
  );
}

function useSignature(userId: string): SignatureView {
  const [view, setView] = useState<SignatureView>({ status: "loading" });
  useEffect(() => {
    let current = true;
    void getSignature(userId).then((result) => {
      if (current) setView(result.ok ? { status: "ready", dataUrl: result.data } : { status: "error" });
    });
    return () => {
      current = false;
    };
  }, [userId]);
  return view;
}

type PreviewBodyProps = Pick<InvoicePreviewProps, "invoice" | "logoDataUrl" | "companyEmail"> & { note: string | null };

function PreviewBody({ invoice, logoDataUrl, companyEmail, note }: PreviewBodyProps) {
  const signature = useSignature(invoice.signed_by);
  const [zoomed, setZoomed] = useState(false);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        {note && <p className="min-w-0 flex-1 basis-56 text-base text-ink">{note}</p>}
        <Button variant="secondary" size="touch" icon={zoomed ? ZoomOut : ZoomIn} aria-pressed={zoomed} onClick={() => setZoomed((current) => !current)} className="ml-auto">
          {zoomed ? "Perkecil" : "Perbesar"}
        </Button>
      </div>
      <InvoicePreview invoice={invoice} logoDataUrl={logoDataUrl} companyEmail={companyEmail} signature={signature} zoomed={zoomed} />
    </div>
  );
}

export type InvoicePreviewDialogProps = {
  /** The dialog is open while this is set. */
  invoice: Invoice | null;
  logoDataUrl: string | null;
  companyEmail: string | null;
  /** Plain line above the sheet, when something needs saying. */
  note: string | null;
  onClose: () => void;
  onSave: () => void;
  onSaveAndDownload: () => void;
};

export function InvoicePreviewDialog({ invoice, logoDataUrl, companyEmail, note, onClose, onSave, onSaveAndDownload }: InvoicePreviewDialogProps) {
  return (
    <Dialog
      open={invoice !== null}
      title="Preview invoice"
      size="lg"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="touch" onClick={onClose}>
            Ubah lagi
          </Button>
          <Button variant="secondary" size="touch" icon={Download} onClick={onSaveAndDownload}>
            Simpan &amp; Unduh
          </Button>
          <Button size="touch" onClick={onSave}>
            Simpan
          </Button>
        </>
      }
    >
      {invoice && <PreviewBody invoice={invoice} logoDataUrl={logoDataUrl} companyEmail={companyEmail} note={note} />}
    </Dialog>
  );
}
