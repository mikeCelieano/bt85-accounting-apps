import type { Invoice } from "@/lib/api";

/** Everything the PDF needs. The images and the company email are read at download time, not stored on the invoice. */
export type InvoicePdfData = {
  invoice: Invoice;
  logoDataUrl: string | null;
  companyEmail: string | null;
  signatureDataUrl: string | null;
};
