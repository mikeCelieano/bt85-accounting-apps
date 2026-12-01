import { Document, Page, StyleSheet, Text, View, pdf } from "@react-pdf/renderer";
import { PDF_TYPE } from "./deliver";

export type PdfColumn = { label: string; width?: number; flex?: number; align?: "left" | "right" };
/** `emphasis` is a totals line with rules; `bold` only sets the weight. */
type PdfRow = { cells: string[]; emphasis?: boolean; bold?: boolean };

export type PdfSheet = {
  title: string;
  /** Lines under the title: period, kas. */
  meta: string[];
  columns: PdfColumn[];
  rows: PdfRow[];
  /** Footer, left side: who made the file and when. */
  generated: string;
  landscape?: boolean;
  fontSize?: number;
};

type PdfSection = { heading: string; columns: PdfColumn[]; rows: PdfRow[]; empty?: string; fontSize?: number };

export type PdfSectionsSheet = {
  title: string;
  meta: string[];
  sections: PdfSection[];
  /** Footer, left side. */
  footer: string;
  fontSize?: number;
};

const INK = "#111827";
const SOFT = "#374151";

const styles = StyleSheet.create({
  page: { paddingTop: 36, paddingHorizontal: 36, paddingBottom: 54, fontFamily: "Helvetica", color: INK },
  title: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  meta: { marginTop: 2, fontSize: 10, color: SOFT },
  head: { marginTop: 10, flexDirection: "row", borderBottomWidth: 1, borderBottomColor: INK, paddingBottom: 3, fontFamily: "Helvetica-Bold" },
  row: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: "#c5ccd6", paddingVertical: 2.5 },
  total: { borderTopWidth: 1, borderTopColor: INK, borderBottomWidth: 1, borderBottomColor: INK, fontFamily: "Helvetica-Bold" },
  footer: { position: "absolute", left: 36, right: 36, bottom: 24, flexDirection: "row", justifyContent: "space-between", fontSize: 8, color: SOFT },
  empty: { marginTop: 12, fontSize: 10, color: SOFT },
  heading: { marginTop: 16, marginBottom: 2, fontSize: 12, fontFamily: "Helvetica-Bold" },
  bold: { fontFamily: "Helvetica-Bold" },
});

// A zero flex basis keeps flexible columns equal; with the default basis their width follows the text.
const cellStyle = (column: PdfColumn, size: number) => ({
  ...(column.flex ? { flexBasis: 0, flexGrow: column.flex, flexShrink: 1 } : { width: column.width, flexGrow: 0, flexShrink: 0 }),
  paddingRight: 5,
  fontSize: size,
  textAlign: column.align ?? "left",
});

const rowStyle = (row: PdfRow) => (row.emphasis ? { ...styles.row, ...styles.total } : row.bold ? { ...styles.row, ...styles.bold } : styles.row);

function HeadRow({ columns, size }: { columns: PdfColumn[]; size: number }) {
  return (
    <View style={styles.head}>
      {columns.map((column) => (
        <Text key={column.label} style={cellStyle(column, size)}>
          {column.label}
        </Text>
      ))}
    </View>
  );
}

function Rows({ columns, rows, size }: { columns: PdfColumn[]; rows: PdfRow[]; size: number }) {
  return (
    <>
      {rows.map((row, index) => (
        <View key={index} style={rowStyle(row)} wrap={false}>
          {row.cells.map((cell, cellIndex) => (
            <Text key={cellIndex} style={cellStyle(columns[cellIndex], size)}>
              {cell}
            </Text>
          ))}
        </View>
      ))}
    </>
  );
}

function PdfReport({ sheet }: { sheet: PdfSheet }) {
  const size = sheet.fontSize ?? 8.5;
  return (
    <Document title={sheet.title} author="BT85" language="id">
      <Page size="A4" orientation={sheet.landscape ? "landscape" : "portrait"} style={styles.page}>
        <View fixed>
          <Text style={styles.title}>{sheet.title}</Text>
          {sheet.meta.map((line) => (
            <Text key={line} style={styles.meta}>
              {line}
            </Text>
          ))}
          <HeadRow columns={sheet.columns} size={size} />
        </View>
        {sheet.rows.length === 0 && <Text style={styles.empty}>Belum ada catatan pada periode ini.</Text>}
        <Rows columns={sheet.columns} rows={sheet.rows} size={size} />
        <View style={styles.footer} fixed>
          <Text>{sheet.generated}</Text>
          <Text render={({ pageNumber, totalPages }) => `Halaman ${pageNumber} dari ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderPdf(sheet: PdfSheet): Promise<Blob> {
  const blob = await pdf(<PdfReport sheet={sheet} />).toBlob();
  return new Blob([blob], { type: PDF_TYPE });
}

/** Titled document made of several small tables that flow across pages. */
function PdfSections({ sheet }: { sheet: PdfSectionsSheet }) {
  return (
    <Document title={sheet.title} author="BT85" language="id">
      <Page size="A4" style={styles.page}>
        <Text style={styles.title}>{sheet.title}</Text>
        {sheet.meta.map((line) => (
          <Text key={line} style={styles.meta}>
            {line}
          </Text>
        ))}
        {sheet.sections.map((section) => {
          const size = section.fontSize ?? sheet.fontSize ?? 9;
          return (
            <View key={section.heading}>
              <Text style={styles.heading} minPresenceAhead={70}>
                {section.heading}
              </Text>
              {section.rows.length === 0 ? (
                <Text style={{ ...styles.empty, marginTop: 2 }}>{section.empty ?? "Belum ada data pada periode ini."}</Text>
              ) : (
                <>
                  <HeadRow columns={section.columns} size={size} />
                  <Rows columns={section.columns} rows={section.rows} size={size} />
                </>
              )}
            </View>
          );
        })}
        <View style={styles.footer} fixed>
          <Text>{sheet.footer}</Text>
          <Text render={({ pageNumber, totalPages }) => `Halaman ${pageNumber} dari ${totalPages}`} />
        </View>
      </Page>
    </Document>
  );
}

export async function renderSectionsPdf(sheet: PdfSectionsSheet): Promise<Blob> {
  const blob = await pdf(<PdfSections sheet={sheet} />).toBlob();
  return new Blob([blob], { type: PDF_TYPE });
}
