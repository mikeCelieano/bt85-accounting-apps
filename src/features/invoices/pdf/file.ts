import { PDF_TYPE } from "@/features/manager/reports/deliver";
import { fail, getInvoice, getInvoiceSettings, getSignature, toApiError, type ApiError, type Invoice, type InvoiceSettings } from "@/lib/api";
import type { InvoicePdfData } from "./types";

/** `Invoice-INV-2026-11-0001-Warung-Sinar.pdf`: the number's slashes and anything odd in the name become dashes. */
function invoiceFileName(number: string, customerName: string): string {
  const customer = customerName
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return `Invoice-${number.replace(/[^A-Za-z0-9]+/g, "-")}-${customer || "Customer"}.pdf`;
}

/** A known invoice, optionally with the settings already loaded, or just an id to fetch. */
export type InvoiceSource = { invoice: Invoice; settings?: InvoiceSettings | null } | { id: string };

async function loadData(source: InvoiceSource): Promise<InvoicePdfData | ApiError> {
  let invoice: Invoice;
  let settings: InvoiceSettings | null | undefined;
  if ("invoice" in source) {
    invoice = source.invoice;
    settings = source.settings;
  } else {
    const [found, loaded] = await Promise.all([getInvoice(source.id), getInvoiceSettings()]);
    if (!found.ok) return found.error;
    if (!found.data) return fail("not_editable").error;
    if (!loaded.ok) return loaded.error;
    invoice = found.data;
    settings = loaded.data;
  }
  if (settings === undefined) {
    const loaded = await getInvoiceSettings();
    if (!loaded.ok) return loaded.error;
    settings = loaded.data;
  }

  const signature = await getSignature(invoice.signed_by);
  if (!signature.ok) return signature.error;
  return {
    invoice,
    logoDataUrl: settings?.company?.logo_data_url ?? null,
    companyEmail: settings?.company?.email ?? null,
    signatureDataUrl: signature.data,
  };
}

/** Builds the PDF on this device. react-pdf loads only now, so it stays out of the pages that never print. */
export async function buildInvoiceFile(source: InvoiceSource): Promise<File | ApiError> {
  try {
    const data = await loadData(source);
    if ("key" in data) return data;
    const { renderInvoicePdf } = await import("./invoice-document");
    const blob = await renderInvoicePdf(data);
    return new File([blob], invoiceFileName(data.invoice.number, data.invoice.customer_name), { type: PDF_TYPE });
  } catch (error) {
    return toApiError(error);
  }
}
