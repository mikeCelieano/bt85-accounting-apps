import { Document, Font, Image, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import { PDF_TYPE } from "@/features/manager/reports/deliver";
import { formatDate, formatIDR } from "@/lib/format";
import { amountInWords, discountLabel, formatPercent, formatQuantity } from "../labels";
import type { InvoicePdfData } from "./types";

// Names and descriptions must never be split with a hyphen.
Font.registerHyphenationCallback((word) => [word]);

const INK = "#111827";
const SOFT = "#4b5563";
const NAV = "#152036";
const RULE = "#d5dbe3";
const FILL = "#eef1f5";
const VOID = "#991b1b";

// A line height on the page itself makes the fixed footer vanish, so each block carries it.
const BODY = { fontSize: 9.5, lineHeight: 1.35 };

const styles = StyleSheet.create({
  page: { paddingTop: 40, paddingHorizontal: 40, paddingBottom: 64, fontFamily: "Helvetica", fontSize: 9.5, color: INK },
  header: { ...BODY, flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  company: { flex: 1, paddingRight: 24 },
  logo: { height: 46, width: 150, objectFit: "contain", objectPositionX: 0, marginBottom: 6 },
  companyName: { fontSize: 15, lineHeight: 1.25, fontFamily: "Helvetica-Bold", color: NAV },
  muted: { color: SOFT },
  meta: { width: 188 },
  title: { fontSize: 26, lineHeight: 1.1, fontFamily: "Helvetica-Bold", color: NAV, letterSpacing: 1.5, textAlign: "right", marginBottom: 6 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 1 },
  bold: { fontFamily: "Helvetica-Bold" },
  rule: { marginTop: 14, borderBottomWidth: 1.2, borderBottomColor: NAV },
  voidBox: { marginTop: 10, borderWidth: 1, borderColor: VOID, paddingVertical: 5, paddingHorizontal: 8, color: VOID },
  billTo: { ...BODY, marginTop: 16 },
  label: { fontSize: 8.5, lineHeight: 1.35, fontFamily: "Helvetica-Bold", color: SOFT, marginBottom: 2 },
  customerName: { fontSize: 11, lineHeight: 1.3, fontFamily: "Helvetica-Bold" },
  table: { ...BODY, marginTop: 16 },
  head: { flexDirection: "row", backgroundColor: FILL, borderBottomWidth: 1, borderBottomColor: NAV, paddingVertical: 4.5, paddingLeft: 4, fontFamily: "Helvetica-Bold", fontSize: 8.5, lineHeight: 1.35 },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: RULE, paddingVertical: 5, paddingLeft: 4, alignItems: "flex-start" },
  summary: { ...BODY, marginTop: 14 },
  summaryRow: { flexDirection: "row", alignItems: "flex-start" },
  words: { flex: 1, paddingRight: 24 },
  italic: { fontFamily: "Helvetica-Oblique" },
  totals: { width: 236 },
  totalLine: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 2.5 },
  grand: { marginTop: 3, flexDirection: "row", justifyContent: "space-between", backgroundColor: FILL, borderTopWidth: 1, borderTopColor: NAV, borderBottomWidth: 1, borderBottomColor: NAV, paddingVertical: 5, paddingHorizontal: 4, fontFamily: "Helvetica-Bold", fontSize: 11, lineHeight: 1.3 },
  notes: { marginTop: 12 },
  signature: { marginTop: 26, alignSelf: "flex-end", width: 176 },
  signatureBox: { height: 60, justifyContent: "flex-end" },
  signatureImage: { height: 60, width: 176, objectFit: "contain", objectPositionX: 0 },
  signerName: { marginTop: 2, paddingTop: 3, borderTopWidth: 0.75, borderTopColor: INK, fontFamily: "Helvetica-Bold" },
  footer: { position: "absolute", left: 40, right: 40, bottom: 26, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: SOFT },
  watermark: { position: "absolute", top: 330, left: 0, right: 0, textAlign: "center", fontSize: 80, lineHeight: 1, fontFamily: "Helvetica-Bold", color: "#f9dede", transform: "rotate(-28deg)" },
});

type Column = { label: string; width?: number; flex?: number; align?: "right" };

const COLUMNS: Column[] = [
  { label: "No", width: 24 },
  { label: "Barang", flex: 1 },
  { label: "Satuan", width: 56 },
  { label: "Jumlah", width: 48, align: "right" },
  { label: "Harga satuan", width: 100, align: "right" },
  { label: "Subtotal", width: 106, align: "right" },
];

// A zero flex basis keeps the flexible column from following its text width.
const cell = (column: Column) => ({
  ...(column.flex ? { flexBasis: 0, flexGrow: column.flex, flexShrink: 1 } : { width: column.width, flexGrow: 0, flexShrink: 0 }),
  paddingRight: 6,
  textAlign: column.align ?? ("left" as const),
});

function HeadRow() {
  return (
    <View style={styles.head}>
      {COLUMNS.map((column) => (
        <Text key={column.label} style={cell(column)}>
          {column.label}
        </Text>
      ))}
    </View>
  );
}

function InvoiceDocument({ data }: { data: InvoicePdfData }) {
  const { invoice, logoDataUrl, companyEmail, signatureDataUrl } = data;
  const isVoid = invoice.status === "void";
  const contact = [invoice.company_phone ? `Telepon ${invoice.company_phone}` : null, companyEmail ? `Email ${companyEmail}` : null].filter(Boolean).join("   |   ");
  const words = amountInWords(invoice.grand_total);
  const showBase = invoice.discount_enabled || invoice.tax_enabled;

  return (
    <Document title={`Invoice ${invoice.number}`} author={invoice.company_name} language="id">
      <Page size="A4" style={styles.page}>
        {isVoid && (
          <Text fixed style={styles.watermark}>
            DIBATALKAN
          </Text>
        )}

        <View style={styles.header}>
          <View style={styles.company}>
            {/* eslint-disable-next-line jsx-a11y/alt-text -- a react-pdf image, not an HTML img */}
            {logoDataUrl && <Image src={logoDataUrl} style={styles.logo} />}
            <Text style={styles.companyName}>{invoice.company_name}</Text>
            <Text style={styles.muted}>{invoice.company_address}</Text>
            {contact !== "" && <Text style={styles.muted}>{contact}</Text>}
          </View>
          <View style={styles.meta}>
            <Text style={styles.title}>INVOICE</Text>
            <View style={styles.metaRow}>
              <Text style={styles.muted}>No.</Text>
              <Text style={styles.bold}>{invoice.number}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.muted}>Tanggal</Text>
              <Text>{formatDate(invoice.invoice_date)}</Text>
            </View>
            <View style={styles.metaRow}>
              <Text style={styles.muted}>Jatuh tempo</Text>
              <Text>{formatDate(invoice.due_date)}</Text>
            </View>
          </View>
        </View>
        <View style={styles.rule} />

        {isVoid && (
          <Text style={styles.voidBox}>
            <Text style={styles.bold}>DIBATALKAN.</Text> Alasan pembatalan: {invoice.void_reason ?? "-"}
          </Text>
        )}

        <View style={styles.billTo}>
          <Text style={styles.label}>Ditagihkan kepada</Text>
          <Text style={styles.customerName}>{invoice.customer_name}</Text>
          <Text>{invoice.customer_address}</Text>
          <Text>Telepon {invoice.customer_phone}</Text>
        </View>

        <View style={styles.table}>
          <HeadRow />
          <View fixed render={({ pageNumber }) => (pageNumber > 1 ? <HeadRow /> : null)} />
          {invoice.items.map((item, index) => (
            <View key={item.position} style={styles.row} wrap={false}>
              <Text style={cell(COLUMNS[0])}>{index + 1}</Text>
              <Text style={cell(COLUMNS[1])}>{item.description}</Text>
              <Text style={cell(COLUMNS[2])}>{item.unit ?? ""}</Text>
              <Text style={cell(COLUMNS[3])}>{formatQuantity(item.quantity)}</Text>
              <Text style={cell(COLUMNS[4])}>{formatIDR(item.unit_price)}</Text>
              <Text style={cell(COLUMNS[5])}>{formatIDR(item.line_total)}</Text>
            </View>
          ))}
        </View>

        <View style={styles.summary} wrap={false}>
          <View style={styles.summaryRow}>
            <View style={styles.words}>
              {words && (
                <Text>
                  <Text style={styles.bold}>Terbilang: </Text>
                  <Text style={styles.italic}>{words}</Text>
                </Text>
              )}
              {invoice.note && (
                <View style={styles.notes}>
                  <Text style={styles.label}>Catatan / info pembayaran</Text>
                  <Text>{invoice.note}</Text>
                </View>
              )}
            </View>
            <View style={styles.totals}>
              <View style={styles.totalLine}>
                <Text>Subtotal</Text>
                <Text>{formatIDR(invoice.subtotal)}</Text>
              </View>
              {invoice.discount_enabled && (
                <View style={styles.totalLine}>
                  <Text>Diskon ({discountLabel(invoice)})</Text>
                  <Text>{formatIDR(-invoice.discount_amount)}</Text>
                </View>
              )}
              {showBase && (
                <View style={styles.totalLine}>
                  <Text>Dasar pajak</Text>
                  <Text>{formatIDR(invoice.tax_base)}</Text>
                </View>
              )}
              {invoice.tax_enabled && (
                <View style={styles.totalLine}>
                  <Text>PPN {formatPercent(invoice.tax_rate)}%</Text>
                  <Text>{formatIDR(invoice.tax_amount)}</Text>
                </View>
              )}
              {invoice.shipping_enabled && (
                <View style={styles.totalLine}>
                  <Text>Ongkos kirim</Text>
                  <Text>{formatIDR(invoice.shipping_amount)}</Text>
                </View>
              )}
              <View style={styles.grand}>
                <Text>Grand total</Text>
                <Text>{formatIDR(invoice.grand_total)}</Text>
              </View>
            </View>
          </View>

          <View style={styles.signature}>
            <Text>Hormat kami,</Text>
            <View style={styles.signatureBox}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- a react-pdf image, not an HTML img */}
              {signatureDataUrl && <Image src={signatureDataUrl} style={styles.signatureImage} />}
            </View>
            <Text style={styles.signerName}>{invoice.signer_name}</Text>
          </View>
        </View>

        <View style={styles.footer} fixed>
          <Text>{invoice.number}</Text>
          <Text render={({ pageNumber, totalPages }) => `Halaman ${pageNumber} dari ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderInvoicePdf(data: InvoicePdfData): Promise<Blob> {
  const blob = await pdf(<InvoiceDocument data={data} />).toBlob();
  return new Blob([blob], { type: PDF_TYPE });
}
