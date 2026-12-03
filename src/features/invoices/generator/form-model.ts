import { messageFor, newId, type CompanyProfile, type Customer, type DiscountType, type Invoice, type InvoiceSettings, type SaveInvoicePayload } from "@/lib/api";
import { MAX_AMOUNT, formatIDR, isIsoDate } from "@/lib/format";
import { computeInvoiceTotals, type InvoiceCalcInput } from "../calc";

export const DESCRIPTION_MAX = 200;
export const UNIT_MAX = 20;
export const NOTE_MAX = 1000;
export const DUE_DAY_CHOICES = [7, 14, 30] as const;

export type ItemDraft = {
  key: string;
  description: string;
  unit: string;
  /** What the person typed; a comma or a dot may be the decimal mark. */
  quantity: string;
  unitPrice: number | null;
};

export type FormState = {
  customerId: string | null;
  invoiceDate: string;
  dueDate: string;
  items: ItemDraft[];
  discountOn: boolean;
  discountType: DiscountType;
  discountPercent: string;
  discountAmount: number | null;
  taxOn: boolean;
  shippingOn: boolean;
  shipping: number | null;
  note: string;
  signedBy: string;
};

export type ItemField = "description" | "unit" | "quantity" | "price";
export type ItemErrors = Partial<Record<ItemField, string>>;

export type FormErrors = {
  customer?: string;
  invoiceDate?: string;
  dueDate?: string;
  items: Record<string, ItemErrors>;
  discount?: string;
  shipping?: string;
  note?: string;
  signer?: string;
};

export const FIELD_ID = {
  customer: "invoice-customer",
  invoiceDate: "invoice-date",
  dueDate: "invoice-due-date",
  discount: "invoice-discount-value",
  shipping: "invoice-shipping",
  note: "invoice-note",
  signer: "invoice-signer",
  item: (key: string, field: ItemField) => `invoice-item-${key}-${field}`,
};

export const emptyItem = (): ItemDraft => ({ key: newId(), description: "", unit: "", quantity: "1", unitPrice: null });

export const noErrors = (): FormErrors => ({ items: {} });

type Decimal = { ok: true; value: string } | { ok: false; reason: "empty" | "format" | "decimals" | "large" };

/** Accepts `1,5` and `1.5`; the returned value always uses a dot. */
export function parseDecimal(text: string, maxDecimals: number): Decimal {
  const trimmed = text.trim();
  if (trimmed === "") return { ok: false, reason: "empty" };
  const match = /^(\d{1,10})(?:[.,](\d*))?$/.exec(trimmed);
  if (!match) return { ok: false, reason: /^\d{11,}(?:[.,]\d*)?$/.test(trimmed) ? "large" : "format" };
  const fraction = match[2] ?? "";
  if (fraction.length > maxDecimals) return { ok: false, reason: "decimals" };
  return { ok: true, value: fraction ? `${match[1]}.${fraction}` : match[1] };
}

function defaultSigner(settings: InvoiceSettings, userId: string): string {
  const signed = settings.managers.filter((manager) => manager.has_signature);
  const pool = signed.length > 0 ? signed : settings.managers;
  return (pool.find((manager) => manager.user_id === userId) ?? pool[0])?.user_id ?? "";
}

export function initialState(today: string, settings: InvoiceSettings, userId: string): FormState {
  return {
    customerId: null,
    invoiceDate: today,
    dueDate: "",
    items: [emptyItem()],
    discountOn: false,
    discountType: "percent",
    discountPercent: "",
    discountAmount: null,
    taxOn: false,
    shippingOn: false,
    shipping: null,
    note: "",
    signedBy: defaultSigner(settings, userId),
  };
}

export function stateFromInvoice(invoice: Invoice): FormState {
  return {
    customerId: invoice.customer_id,
    invoiceDate: invoice.invoice_date,
    dueDate: invoice.due_date,
    items: invoice.items.map((item) => ({
      key: newId(),
      description: item.description,
      unit: item.unit ?? "",
      quantity: String(item.quantity),
      unitPrice: item.unit_price,
    })),
    discountOn: invoice.discount_enabled,
    discountType: invoice.discount_type ?? "percent",
    discountPercent: invoice.discount_percent === null ? "" : String(invoice.discount_percent),
    discountAmount: invoice.discount_input,
    taxOn: invoice.tax_enabled,
    shippingOn: invoice.shipping_enabled,
    shipping: invoice.shipping_enabled ? invoice.shipping_amount : null,
    note: invoice.note ?? "",
    signedBy: invoice.signed_by,
  };
}

/** Invalid or empty entries count as 0 so the summary stays readable while someone is typing. */
function calcInput(state: FormState): InvoiceCalcInput {
  const percent = parseDecimal(state.discountPercent, 2);
  return {
    items: state.items.map((item) => {
      const quantity = parseDecimal(item.quantity, 2);
      return { quantity: quantity.ok ? quantity.value : 0, unit_price: item.unitPrice ?? 0 };
    }),
    discount_enabled: state.discountOn,
    discount_type: state.discountType,
    discount_percent: percent.ok ? percent.value : 0,
    discount_input: state.discountAmount ?? 0,
    tax_enabled: state.taxOn,
    shipping_enabled: state.shippingOn,
    shipping_amount: state.shipping ?? 0,
  };
}

export const totalsOf = (state: FormState) => computeInvoiceTotals(calcInput(state));

export function validate(state: FormState, signerOk: (userId: string) => "unknown" | "unsigned" | "ok"): { errors: FormErrors; firstId: string | null } {
  const errors = noErrors();
  const order: string[] = [];
  const fail = (id: string) => order.push(id);

  if (!state.customerId) {
    errors.customer = "Pilih customer.";
    fail(FIELD_ID.customer);
  }
  if (!isIsoDate(state.invoiceDate)) {
    errors.invoiceDate = "Isi tanggal invoice.";
    fail(FIELD_ID.invoiceDate);
  }
  if (!isIsoDate(state.dueDate)) {
    errors.dueDate = "Isi tanggal jatuh tempo.";
    fail(FIELD_ID.dueDate);
  } else if (state.invoiceDate && state.dueDate < state.invoiceDate) {
    errors.dueDate = messageFor("invalid_due_date");
    fail(FIELD_ID.dueDate);
  }

  for (const item of state.items) {
    const found: ItemErrors = {};
    const description = item.description.trim();
    if (!description) found.description = "Isi nama barang.";
    else if (description.length > DESCRIPTION_MAX) found.description = `Nama barang paling banyak ${DESCRIPTION_MAX} huruf.`;
    if (item.unit.trim().length > UNIT_MAX) found.unit = `Satuan paling banyak ${UNIT_MAX} huruf.`;

    const quantity = parseDecimal(item.quantity, 2);
    if (!quantity.ok) {
      found.quantity =
        quantity.reason === "empty"
          ? "Isi jumlah barang."
          : quantity.reason === "decimals"
            ? "Jumlah paling banyak 2 angka di belakang koma."
            : quantity.reason === "large"
              ? "Jumlah terlalu besar. Paling banyak 10 angka sebelum koma."
              : "Jumlah harus berupa angka, contoh 1,5.";
    } else if (Number(quantity.value) <= 0) {
      found.quantity = messageFor("invalid_quantity");
    }
    if (item.unitPrice === null) found.price = "Isi harga satuan.";

    if (Object.keys(found).length > 0) {
      errors.items[item.key] = found;
      for (const field of ["description", "unit", "quantity", "price"] as const) if (found[field]) fail(FIELD_ID.item(item.key, field));
    }
  }

  const totals = totalsOf(state);
  let lineTooLarge = false;
  state.items.forEach((item, index) => {
    if (totals.line_totals[index] <= MAX_AMOUNT) return;
    lineTooLarge = true;
    errors.items[item.key] = { ...errors.items[item.key], price: `Jumlah dikali harga paling banyak ${formatIDR(MAX_AMOUNT)}.` };
    fail(FIELD_ID.item(item.key, "price"));
  });
  const lastKey = state.items[state.items.length - 1]?.key;
  if (!lineTooLarge && lastKey && totals.subtotal > MAX_AMOUNT) {
    errors.items[lastKey] = { ...errors.items[lastKey], price: `Subtotal semua barang paling banyak ${formatIDR(MAX_AMOUNT)}.` };
    fail(FIELD_ID.item(lastKey, "price"));
  }

  if (state.discountOn) {
    if (state.discountType === "percent") {
      const percent = parseDecimal(state.discountPercent, 2);
      if (!percent.ok) errors.discount = percent.reason === "empty" ? "Isi besar diskon dalam persen." : messageFor("invalid_discount");
      else if (Number(percent.value) <= 0 || Number(percent.value) > 100) errors.discount = messageFor("invalid_discount");
    } else if (!state.discountAmount) {
      errors.discount = "Isi nominal diskon.";
    } else {
      const subtotal = totals.subtotal;
      if (state.discountAmount > subtotal) errors.discount = `Diskon tidak boleh lebih dari subtotal (${formatIDR(subtotal)}).`;
    }
    if (errors.discount) fail(FIELD_ID.discount);
  }

  if (state.shippingOn && state.shipping === null) {
    errors.shipping = "Isi ongkos kirim.";
    fail(FIELD_ID.shipping);
  }

  if (state.note.trim().length > NOTE_MAX) {
    errors.note = `Catatan paling banyak ${NOTE_MAX} huruf.`;
    fail(FIELD_ID.note);
  }

  const signer = state.signedBy ? signerOk(state.signedBy) : "unknown";
  if (signer === "unknown") {
    errors.signer = "Pilih penanda tangan.";
    fail(FIELD_ID.signer);
  } else if (signer === "unsigned") {
    errors.signer = "Pilih manager yang tanda tangannya sudah diunggah.";
    fail(FIELD_ID.signer);
  }

  return { errors, firstId: order[0] ?? null };
}

/** Call only after `validate` passed. */
export function toPayload(state: FormState, id: string, expectedVersion: number | null): SaveInvoicePayload {
  const percent = parseDecimal(state.discountPercent, 2);
  const percentValue = state.discountOn && state.discountType === "percent" && percent.ok ? Number(percent.value) : null;
  return {
    id,
    expected_version: expectedVersion,
    header: {
      customer_id: state.customerId as string,
      invoice_date: state.invoiceDate,
      due_date: state.dueDate,
      signed_by: state.signedBy,
      discount_enabled: state.discountOn,
      discount_type: state.discountOn ? state.discountType : null,
      discount_percent: percentValue,
      discount_input: state.discountOn && state.discountType === "amount" ? state.discountAmount : null,
      tax_enabled: state.taxOn,
      shipping_enabled: state.shippingOn,
      shipping_amount: state.shippingOn ? state.shipping : null,
      note: state.note.trim() || null,
    },
    items: state.items.map((item) => {
      const quantity = parseDecimal(item.quantity, 2);
      return {
        description: item.description.trim(),
        unit: item.unit.trim() || null,
        quantity: quantity.ok ? Number(quantity.value) : 0,
        unit_price: item.unitPrice ?? 0,
      };
    }),
  };
}

/**
 * The invoice as it would be stored, for showing before it is saved. Call only after `validate` passed and the
 * company profile exists. `number` is empty until the server assigns one.
 */
export function buildPreviewInvoice(state: FormState, context: { settings: InvoiceSettings; customer: Customer; number: string }): Invoice {
  const { settings, customer, number } = context;
  const company = settings.company as CompanyProfile;
  const payload = toPayload(state, "", null);
  const { header } = payload;
  const totals = totalsOf(state);
  return {
    id: "",
    number,
    invoice_date: state.invoiceDate,
    due_date: state.dueDate,
    customer_id: customer.id,
    customer_name: customer.name,
    customer_address: customer.address,
    customer_phone: customer.phone,
    company_name: company.name,
    company_address: company.address,
    company_phone: company.phone,
    signed_by: state.signedBy,
    signer_name: settings.managers.find((manager) => manager.user_id === state.signedBy)?.name ?? "",
    discount_enabled: state.discountOn,
    discount_type: header.discount_type ?? null,
    discount_percent: header.discount_percent ?? null,
    discount_input: header.discount_input ?? null,
    tax_enabled: state.taxOn,
    tax_rate: totals.tax_rate,
    shipping_enabled: state.shippingOn,
    shipping_amount: totals.shipping_amount,
    note: header.note ?? null,
    subtotal: totals.subtotal,
    discount_amount: totals.discount_amount,
    tax_base: totals.tax_base,
    tax_amount: totals.tax_amount,
    grand_total: totals.grand_total,
    status: "active",
    payment_status: "unpaid",
    paid_on: null,
    paid_at: null,
    paid_by: null,
    paid_by_name: null,
    void_reason: null,
    voided_at: null,
    voided_by: null,
    voided_by_name: null,
    created_at: "",
    created_by: null,
    created_by_name: null,
    updated_at: "",
    updated_by: null,
    version: 0,
    items: payload.items.map((item, index) => ({
      position: index + 1,
      description: item.description,
      unit: item.unit ?? null,
      quantity: item.quantity,
      unit_price: item.unit_price,
      line_total: totals.line_totals[index],
    })),
  };
}

export const stateKey = (state: FormState): string => JSON.stringify(state);
