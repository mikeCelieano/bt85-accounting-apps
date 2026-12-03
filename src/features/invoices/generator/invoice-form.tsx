"use client";

import { ChevronDown, ChevronUp, Download, Eye, List, Plus, Share2, UserPlus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Banner, Button, ButtonLink, Checkbox, ConfirmDialog, DateField, Dialog, MoneyInput, PageHeader, SegmentedControl, Select, TextArea, TextField } from "@/components/ui";
import { closeLayersThen, type Leave } from "@/components/ui/modal-history";
import { CustomerFormDialog } from "@/features/invoices/customers";
import { useDirtyForm } from "@/features/pwa/dirty-forms";
import { downloadFile } from "@/features/manager/reports/deliver";
import {
  fail,
  messageFor,
  newId,
  saveInvoice,
  type ApiError,
  type CompanyProfile,
  type Customer,
  type Invoice,
  type InvoiceSettings,
} from "@/lib/api";
import { useMe } from "@/lib/auth";
import { addDaysISO, formatIDR, isIsoDate } from "@/lib/format";
import { INVOICE_TAX_RATE } from "../calc";
import { formatPercent } from "../labels";
import { buildInvoiceFile } from "../pdf/file";
import { useInvoiceDelivery } from "../pdf/use-invoice-delivery";
import { InvoiceCustomerField } from "./customer-field";
import { FormCard } from "./form-card";
import {
  DUE_DAY_CHOICES,
  FIELD_ID,
  NOTE_MAX,
  buildPreviewInvoice,
  emptyItem,
  initialState,
  noErrors,
  parseDecimal,
  stateFromInvoice,
  stateKey,
  toPayload,
  totalsOf,
  validate,
  type FormErrors,
  type FormState,
  type ItemDraft,
} from "./form-model";
import { InvoicePreviewDialog } from "./invoice-preview";
import { ItemsEditor } from "./items-editor";
import { SummaryLines } from "./summary-panel";

const SETTINGS_HREF = "/pengaturan/invoice/";
const USERS_HREF = "/pengaturan/pengguna/";
const NO_SIGNER =
  "Belum ada manager yang bisa menandatangani invoice. Manager yang ikut tanda tangan perlu login dan menyimpan tanda tangannya di Pengaturan → Pengguna.";

export type InvoiceFormProps = {
  settings: InvoiceSettings;
  /** Every customer, archived ones included; an archived one stays selectable only on an invoice that already uses it. */
  customers: Customer[];
  /** Set when editing. */
  invoice?: Invoice;
  /** Loads the invoice again after someone else changed it. */
  onReload?: () => void;
  /** Why this invoice can no longer be changed; the form is then shown for reading only. */
  lockedReason?: string;
};

function focusField(id: string) {
  const element = document.getElementById(id);
  element?.scrollIntoView({ block: "center" });
  element?.focus({ preventScroll: true });
}

const TEXT_ACTION =
  "inline-flex min-h-target items-center gap-1 rounded-control text-base font-bold text-primary underline-offset-2 hover:underline";

/** Who the invoice comes from, on one line; the address and the link to change it are one tap away. */
function FromLine({ company }: { company: CompanyProfile | null }) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  return (
    <div className="flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="min-w-0 text-base text-ink-soft [overflow-wrap:anywhere]">
          Dari: <span className="font-bold">{company ? company.name : "Belum diisi"}</span>
        </p>
        {company ? (
          <button type="button" aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((current) => !current)} className={TEXT_ACTION}>
            {open ? "Sembunyikan alamat" : "Lihat alamat"}
            <ChevronDown aria-hidden className={`size-5 transition-transform duration-150 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
          </button>
        ) : (
          <Link href={SETTINGS_HREF} className={TEXT_ACTION}>
            Ubah di Pengaturan
          </Link>
        )}
      </div>
      {company && open && (
        <div id={detailsId} className="flex flex-col gap-0.5 rounded-control bg-sunken px-[12px] py-2 text-base text-ink [overflow-wrap:anywhere]">
          <p>{company.address}</p>
          {company.phone && <p>Telepon {company.phone}</p>}
          <Link href={SETTINGS_HREF} className={`${TEXT_ACTION} self-start`}>
            Ubah di Pengaturan
          </Link>
        </div>
      )}
    </div>
  );
}

export function InvoiceForm({ settings, customers, invoice, onReload, lockedReason }: InvoiceFormProps) {
  const me = useMe();
  const router = useRouter();
  const delivery = useInvoiceDelivery();

  const [initial] = useState(() => (invoice ? stateFromInvoice(invoice) : initialState(me.today, settings, me.user_id)));
  const [form, setForm] = useState<FormState>(initial);
  const [savedKey, setSavedKey] = useState(() => stateKey(initial));
  const [saved, setSaved] = useState<Invoice | null>(invoice ?? null);
  const [clientId, setClientId] = useState(() => invoice?.id ?? newId());
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [formError, setFormError] = useState<ApiError | null>(null);
  const [justSaved, setJustSaved] = useState<Invoice | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [pdfError, setPdfError] = useState<ApiError | null>(null);
  const [submitting, setSubmitting] = useState<"save" | "download" | null>(null);
  const [leaving, setLeaving] = useState<((leave?: Leave) => void) | null>(null);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [preview, setPreview] = useState<Invoice | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  const dirty = stateKey(form) !== savedKey;
  useDirtyForm(dirty);
  useEffect(() => {
    if (!formError && !justSaved) return;
    window.scrollTo({ top: 0 });
    topRef.current?.focus({ preventScroll: true });
  }, [formError, justSaved]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const company = settings.company;
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [addedCustomers, setAddedCustomers] = useState<Customer[]>([]);
  const selectable = useMemo(
    () =>
      [...customers, ...addedCustomers.filter((added) => !customers.some((customer) => customer.id === added.id))].filter(
        (customer) => customer.is_active || customer.id === invoice?.customer_id,
      ),
    [customers, addedCustomers, invoice],
  );
  const totals = useMemo(() => totalsOf(form), [form]);
  const signer = settings.managers.find((manager) => manager.user_id === form.signedBy) ?? null;

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((current) => ({ ...current, [key]: value }));
  const patchItem = (key: string, patch: Partial<Omit<ItemDraft, "key">>) =>
    setForm((current) => ({ ...current, items: current.items.map((item) => (item.key === key ? { ...item, ...patch } : item)) }));

  const percent = parseDecimal(form.discountPercent, 2);
  const summaryOptions = {
    discountOn: form.discountOn,
    discountText: form.discountType === "percent" ? `Diskon (${percent.ok ? `${formatPercent(Number(percent.value))}%` : "%"})` : "Diskon (Nominal)",
    taxOn: form.taxOn,
    taxText: `PPN ${INVOICE_TAX_RATE}%`,
    shippingOn: form.shippingOn,
  };

  function showError(error: ApiError) {
    const next = noErrors();
    let target: string | null = null;
    switch (error.key) {
      case "invalid_customer":
        next.customer = error.message;
        target = FIELD_ID.customer;
        break;
      case "invalid_due_date":
        next.dueDate = error.message;
        target = FIELD_ID.dueDate;
        break;
      case "invalid_discount":
        next.discount = error.message;
        target = FIELD_ID.discount;
        break;
      case "invalid_signer":
      case "missing_signature":
        next.signer = error.message;
        target = FIELD_ID.signer;
        break;
      default:
        setFormError(error);
    }
    setErrors(next);
    if (target) focusField(target);
  }

  /** The checks saving needs; showing the preview uses the same ones. On failure the page already shows what to fix. */
  function passesChecks(): boolean {
    if (!company) {
      showError(fail("missing_company_profile").error);
      return false;
    }
    const check = validate(form, (userId) => {
      const manager = settings.managers.find((item) => item.user_id === userId);
      return manager ? (manager.has_signature ? "ok" : "unsigned") : "unknown";
    });
    setErrors(check.errors);
    if (check.firstId) {
      focusField(check.firstId);
      return false;
    }
    return true;
  }

  function openPreview() {
    if (submitting || !passesChecks()) return;
    const customer = selectable.find((item) => item.id === form.customerId);
    if (!customer) {
      showError(fail("invalid_customer").error);
      return;
    }
    setPreview(buildPreviewInvoice(form, { settings, customer, number: invoice?.number ?? "" }));
  }

  function saveFromPreview(afterSave: "none" | "download") {
    setPreview(null);
    void submit(afterSave);
  }

  async function submit(afterSave: "none" | "download") {
    if (submitting) return;
    setFormError(null);
    setJustSaved(null);
    setPdfError(null);
    setDownloaded(false);

    if (!passesChecks()) return;

    setSubmitting(afterSave === "download" ? "download" : "save");
    const result = await saveInvoice(toPayload(form, clientId, saved?.version ?? null));
    if (!result.ok) {
      setSubmitting(null);
      showError(result.error);
      return;
    }

    const stored = result.data;
    if (invoice) {
      const next = stateFromInvoice(stored);
      setSaved(stored);
      setForm(next);
      setSavedKey(stateKey(next));
      setErrors(noErrors());
      setJustSaved(stored);
      if (afterSave === "download") await delivery.deliver(stored.id, { invoice: stored, settings }, "download");
      setSubmitting(null);
      return;
    }

    if (afterSave === "download") {
      const built = await buildInvoiceFile({ invoice: stored, settings });
      if (built instanceof File) {
        downloadFile(built);
        setDownloaded(true);
      } else {
        setPdfError(built);
      }
    }
    // The next invoice starts from a clean form and a new id, so saving again can never overwrite this one.
    const blank = initialState(me.today, settings, me.user_id);
    setForm(blank);
    setSavedKey(stateKey(blank));
    setClientId(newId());
    setSaved(null);
    setErrors(noErrors());
    setJustSaved(stored);
    setSubmitting(null);
  }

  const guard = (action: (leave?: Leave) => void) => (dirty ? setLeaving(() => action) : action());
  const leaveToList = (leave?: Leave) => (leave?.replace ? router.replace("/invoice/") : router.push("/invoice/"));

  const renderActions = (placement: "bar" | "panel") => {
    const busy = submitting !== null;
    const size = placement === "bar" ? "touch" : "lg";
    const buttons = (
      <div className={placement === "bar" ? "flex flex-wrap gap-2 [&>*:first-child]:flex-none [&>*:last-child]:flex-1" : "flex flex-wrap gap-2 [&>*]:flex-1"}>
        <Button type="submit" size={size} loading={submitting === "save"} disabled={busy && submitting !== "save"}>
          Simpan
        </Button>
        <Button size={size} variant="secondary" icon={Download} loading={submitting === "download"} loadingLabel="Menyiapkan PDF…" disabled={busy && submitting !== "download"} onClick={() => void submit("download")}>
          Simpan &amp; Unduh
        </Button>
        {placement === "panel" &&
          (dirty ? (
            <Button size="lg" variant="ghost" disabled={busy} onClick={() => setLeaving(() => leaveToList)}>
              Batal
            </Button>
          ) : (
            <ButtonLink size="lg" variant="ghost" href="/invoice/">
              Batal
            </ButtonLink>
          ))}
      </div>
    );
    if (placement === "bar") return buttons;
    return (
      <div className="flex flex-col gap-2">
        <Button size="lg" variant="secondary" icon={Eye} fullWidth disabled={busy} onClick={openPreview}>
          Lihat preview
        </Button>
        {buttons}
      </div>
    );
  };

  const conflict = formError?.key === "version_conflict";

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      <PageHeader
        dense
        title={invoice ? `${lockedReason ? "Invoice" : "Ubah Invoice"} ${invoice.number}` : "Buat Invoice"}
        backHref={dirty ? undefined : "/invoice/"}
        onBack={dirty ? () => guard(leaveToList) : undefined}
        backLabel="Daftar Invoice"
      />

      <div ref={topRef} tabIndex={-1} className="flex flex-col gap-3 outline-none empty:hidden">
        {lockedReason && (
          <Banner tone="warning" action={{ label: "Ke Daftar Invoice", href: "/invoice/" }}>
            {lockedReason}
          </Banner>
        )}
        {!company && (
          <Banner tone="warning" title="Profil perusahaan belum lengkap" action={{ label: "Ubah di Pengaturan", href: SETTINGS_HREF }}>
            {messageFor("missing_company_profile")}
          </Banner>
        )}
        {!lockedReason && !settings.managers.some((manager) => manager.has_signature) && (
          <Banner tone="warning" title="Penanda tangan belum ada">
            <div className="flex flex-col gap-2">
              <p>{NO_SIGNER}</p>
              <div className="flex flex-wrap gap-x-4">
                <Link href={USERS_HREF} className={TEXT_ACTION}>
                  Ke Pengaturan Pengguna
                </Link>
              </div>
            </div>
          </Banner>
        )}
        {formError && (
          <Banner tone="danger" action={conflict ? { label: "Muat ulang", onClick: onReload ?? (() => router.push(`/invoice/ubah/?id=${clientId}`)) } : undefined}>
            {formError.message}
          </Banner>
        )}
        {justSaved && (
          <Banner tone="success" title={`Invoice ${justSaved.number} ${downloaded ? "tersimpan dan diunduh." : "tersimpan."}`}>
            <div className="mt-1 flex flex-wrap gap-2">
              {!invoice && (
                <ButtonLink href="/invoice/" icon={List}>
                  Lihat di Daftar Invoice
                </ButtonLink>
              )}
              <Button variant={invoice ? "primary" : "secondary"} icon={Download} loading={delivery.isBusy("download", justSaved.id)} loadingLabel="Menyiapkan PDF…" onClick={() => void delivery.deliver(justSaved.id, { invoice: justSaved, settings }, "download")}>
                Unduh PDF
              </Button>
              <Button variant="secondary" icon={Share2} loading={delivery.isBusy("share", justSaved.id)} loadingLabel="Menyiapkan PDF…" onClick={() => void delivery.deliver(justSaved.id, { invoice: justSaved, settings }, "share")}>
                Bagikan
              </Button>
              {invoice && (
                <ButtonLink href="/invoice/baru/" variant="secondary" icon={Plus}>
                  Buat invoice baru
                </ButtonLink>
              )}
            </div>
          </Banner>
        )}
        {pdfError && (
          <Banner tone="danger" title="PDF belum jadi">
            {pdfError.message}
          </Banner>
        )}
        {delivery.status}
      </div>

      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submit("none");
        }}
        className="grid grid-cols-1 items-start gap-3 sm:gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]"
      >
        <fieldset disabled={Boolean(lockedReason)} className="contents">
          <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
            <FormCard label="Penagihan">
              <div className="flex flex-col gap-2 sm:gap-3">
                <FromLine company={company} />
                <InvoiceCustomerField
                  customers={selectable}
                  value={form.customerId}
                  onChange={(id) => set("customerId", id)}
                  error={errors.customer}
                  belowField={
                    <Button variant="secondary" size="sm" icon={UserPlus} onClick={() => setAddingCustomer(true)} className="self-start">
                      Tambah customer baru
                    </Button>
                  }
                />
                <div className="grid grid-cols-2 items-start gap-2 sm:gap-4">
                  <DateField compact hideLongDateOnPhone id={FIELD_ID.invoiceDate} label="Tanggal invoice" value={form.invoiceDate} onChange={(value) => set("invoiceDate", value)} today={me.today} error={errors.invoiceDate} />
                  <DateField
                    compact
                    hideLongDateOnPhone
                    id={FIELD_ID.dueDate}
                    label="Jatuh tempo"
                    value={form.dueDate}
                    onChange={(value) => set("dueDate", value)}
                    today={me.today}
                    defaultToday={false}
                    min={form.invoiceDate || undefined}
                    minReason="Jatuh tempo tidak boleh sebelum tanggal invoice"
                    error={errors.dueDate}
                  />
                </div>
                <div role="group" aria-label="Pilih jatuh tempo dari tanggal invoice" className="flex flex-wrap gap-2">
                  {DUE_DAY_CHOICES.map((days) => (
                    <Button key={days} variant="secondary" size="sm" disabled={!isIsoDate(form.invoiceDate)} onClick={() => set("dueDate", addDaysISO(form.invoiceDate, days))}>
                      +{days} hari
                    </Button>
                  ))}
                </div>
              </div>
            </FormCard>

            <FormCard title="Barang">
              <ItemsEditor
                items={form.items}
                errors={errors.items}
                lineTotals={totals.line_totals}
                onChange={patchItem}
                onAdd={() => setForm((current) => ({ ...current, items: [...current.items, emptyItem()] }))}
                onRemove={(key) => setForm((current) => ({ ...current, items: current.items.length > 1 ? current.items.filter((item) => item.key !== key) : current.items }))}
              />
            </FormCard>

            <FormCard label="Diskon, pajak, dan ongkos kirim">
              <div className="flex flex-col gap-2">
                <Checkbox label="Diskon" checked={form.discountOn} onChange={(checked) => set("discountOn", checked)} />
                {form.discountOn && (
                  <div className="flex flex-col gap-2 pl-1">
                    <SegmentedControl
                      legend="Jenis diskon"
                      showLegend
                      value={form.discountType}
                      onChange={(value) => set("discountType", value)}
                      options={[
                        { value: "percent", label: "Persen (%)" },
                        { value: "amount", label: "Nominal (IDR)" },
                      ]}
                    />
                    {form.discountType === "percent" ? (
                      <TextField
                        id={FIELD_ID.discount}
                        label="Diskon (%)"
                        inputMode="decimal"
                        autoComplete="off"
                        value={form.discountPercent}
                        hint="Boleh pakai koma atau titik, contoh 12,5."
                        error={errors.discount}
                        onChange={(event) => set("discountPercent", event.currentTarget.value)}
                      />
                    ) : (
                      <MoneyInput id={FIELD_ID.discount} label="Diskon (IDR)" value={form.discountAmount} error={errors.discount} onChange={(value) => set("discountAmount", value)} />
                    )}
                  </div>
                )}
                <Checkbox label={`PPN ${INVOICE_TAX_RATE}%`} checked={form.taxOn} onChange={(checked) => set("taxOn", checked)} />
                {form.taxOn && <p className="pl-1 text-base text-ink-soft">PPN dihitung dari subtotal setelah diskon.</p>}
                <Checkbox label="Ongkos kirim" checked={form.shippingOn} onChange={(checked) => set("shippingOn", checked)} />
                {form.shippingOn && (
                  <div className="flex flex-col gap-2 pl-1">
                    <MoneyInput id={FIELD_ID.shipping} label="Ongkos kirim" value={form.shipping} error={errors.shipping} onChange={(value) => set("shipping", value)} />
                    <p className="text-base text-ink-soft">Ongkos kirim tidak kena PPN.</p>
                  </div>
                )}
              </div>
            </FormCard>

            <FormCard label="Catatan dan tanda tangan">
              <div className="flex flex-col gap-2 sm:gap-3">
                <TextArea
                  id={FIELD_ID.note}
                  label="Catatan / info pembayaran"
                  optional
                  rows={2}
                  maxLength={NOTE_MAX}
                  hint="Contoh: nomor rekening untuk pembayaran."
                  value={form.note}
                  error={errors.note}
                  onChange={(event) => set("note", event.currentTarget.value)}
                />
                <Select
                  id={FIELD_ID.signer}
                  label="Ditandatangani oleh"
                  placeholder="Pilih manager"
                  value={signer ? form.signedBy : ""}
                  error={errors.signer}
                  onChange={(event) => set("signedBy", event.currentTarget.value)}
                >
                  {settings.managers.map((manager) => (
                    <option key={manager.user_id} value={manager.user_id}>
                      {manager.name}
                    </option>
                  ))}
                </Select>
                {signer && !signer.has_signature && (
                  <Banner tone="warning" action={{ label: "Ke Pengaturan Pengguna", href: USERS_HREF }}>
                    Tanda tangan {signer.name} belum ada. Hanya {signer.name} yang bisa menyimpannya, di Pengaturan → Pengguna.
                  </Banner>
                )}
              </div>
            </FormCard>

            {!lockedReason && (
              <div className="flex flex-wrap gap-2 lg:hidden">
                <Button variant="secondary" size="touch" icon={Eye} disabled={submitting !== null} onClick={openPreview}>
                  Lihat preview
                </Button>
                {dirty ? (
                  <Button variant="ghost" onClick={() => setLeaving(() => leaveToList)}>
                    Batal
                  </Button>
                ) : (
                  <ButtonLink href="/invoice/" variant="ghost">
                    Batal
                  </ButtonLink>
                )}
              </div>
            )}
          </div>

          <aside aria-label="Ringkasan invoice" className="hidden min-w-0 flex-col gap-4 lg:sticky lg:top-[calc(var(--shell-top,0px)+1.5rem)] lg:flex">
            <FormCard title="Ringkasan">
              <div className="flex flex-col gap-4">
                <SummaryLines totals={totals} options={summaryOptions} />
                {!lockedReason && renderActions("panel")}
              </div>
            </FormCard>
          </aside>

          <div className="sticky bottom-0 z-20 -mx-1 border-t-2 border-line bg-surface px-1 pb-[max(4px,env(safe-area-inset-bottom))] pt-1 lg:hidden">
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <p className="flex min-w-0 flex-wrap items-baseline gap-x-2">
                <span className="text-base font-bold text-ink">Grand total</span>
                <span className="text-xl font-bold tabular-nums text-ink">{formatIDR(totals.grand_total)}</span>
              </p>
              <Button variant="ghost" size="sm" icon={ChevronUp} aria-haspopup="dialog" onClick={() => setSummaryOpen(true)}>
                Rincian
              </Button>
            </div>
            {!lockedReason && <div className="pt-0.5">{renderActions("bar")}</div>}
          </div>
        </fieldset>
      </form>

      <Dialog open={summaryOpen} title="Ringkasan invoice" onClose={() => setSummaryOpen(false)}>
        <SummaryLines totals={totals} options={summaryOptions} />
      </Dialog>

      <InvoicePreviewDialog
        invoice={preview}
        logoDataUrl={company?.logo_data_url ?? null}
        companyEmail={company?.email ?? null}
        note={invoice ? (dirty ? "Perubahan ini belum tersimpan." : null) : "Invoice ini belum tersimpan. Nomornya dibuat otomatis saat disimpan."}
        onClose={() => setPreview(null)}
        onSave={() => saveFromPreview("none")}
        onSaveAndDownload={() => saveFromPreview("download")}
      />

      {/* Outside the invoice form: the dialog has its own form, and a nested submit would bubble into this one. */}
      <CustomerFormDialog
        open={addingCustomer}
        customer={null}
        onClose={() => setAddingCustomer(false)}
        onSaved={(customer) => {
          setAddedCustomers((current) => [...current, customer]);
          set("customerId", customer.id);
          setAddingCustomer(false);
        }}
      />

      <ConfirmDialog
        open={leaving !== null}
        title="Tutup tanpa menyimpan?"
        confirmLabel="Tutup"
        dismissLabel="Kembali ke form"
        variant="danger"
        onDismiss={() => setLeaving(null)}
        onConfirm={() => {
          const action = leaving;
          setLeaving(null);
          if (action) closeLayersThen(action);
        }}
      >
        <p>Isian yang belum disimpan akan hilang.</p>
      </ConfirmDialog>
    </div>
  );
}
