"use client";

import { FileX } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ButtonLink, EmptyState, PageHeader, Skeleton } from "@/components/ui";
import { ErrorBanner } from "@/features/manager/ui";
import { useApi } from "@/features/manager/use-api";
import { getInvoice, getInvoiceSettings, listCustomers } from "@/lib/api";
import { InvoiceForm } from "./invoice-form";

const PAID_MESSAGE = "Invoice ini sudah lunas, jadi tidak bisa diubah. Batalkan tanda lunas dulu di Daftar Invoice.";
const CANCELLED_MESSAGE = "Invoice ini sudah dibatalkan, jadi tidak bisa diubah.";

function FormSkeleton({ title }: { title: string }) {
  return (
    <div className="flex flex-col gap-4" role="status">
      <PageHeader title={title} />
      <span className="sr-only">Memuat…</span>
      <Skeleton className="h-24" />
      <Skeleton className="h-40" />
      <Skeleton className="h-64" />
    </div>
  );
}

function NotFound() {
  return (
    <EmptyState
      icon={FileX}
      title="Invoice tidak ditemukan."
      description="Mungkin alamat halamannya kurang lengkap. Buka lagi dari Daftar Invoice."
      action={
        <ButtonLink href="/invoice/" size="lg">
          Ke Daftar Invoice
        </ButtonLink>
      }
    />
  );
}

/** `/invoice/baru/`: the form starts over by itself after each save. */
export function NewInvoiceView() {
  const settings = useApi(() => getInvoiceSettings(), "invoice-settings");
  const customers = useApi(() => listCustomers(true), "invoice-customers");

  if (settings.data && customers.data) {
    return <InvoiceForm settings={settings.data} customers={customers.data} />;
  }
  const failed = settings.state.status === "error" ? settings : customers.state.status === "error" ? customers : null;
  if (failed && failed.state.status === "error") {
    return <ErrorBanner error={failed.state.error} onRetry={() => { settings.reload(); customers.reload(); }} />;
  }
  return <FormSkeleton title="Buat Invoice" />;
}

function EditLoader({ id, onReload }: { id: string; onReload: () => void }) {
  const invoice = useApi(() => getInvoice(id), `invoice-${id}`);
  const settings = useApi(() => getInvoiceSettings(), "invoice-settings");
  const customers = useApi(() => listCustomers(true), "invoice-customers");

  const failed = [invoice, settings, customers].find((item) => item.state.status === "error");
  if (failed && failed.state.status === "error" && !(invoice.data !== undefined && settings.data && customers.data)) {
    return (
      <ErrorBanner
        error={failed.state.error}
        onRetry={() => {
          invoice.reload();
          settings.reload();
          customers.reload();
        }}
      />
    );
  }
  if (invoice.data === undefined || !settings.data || !customers.data) return <FormSkeleton title="Ubah Invoice" />;
  if (invoice.data === null) return <NotFound />;

  const found = invoice.data;
  const lockedReason = found.status === "void" ? CANCELLED_MESSAGE : found.payment_status === "paid" ? PAID_MESSAGE : undefined;
  return <InvoiceForm invoice={found} settings={settings.data} customers={customers.data} onReload={onReload} lockedReason={lockedReason} />;
}

/** `/invoice/ubah/?id=`: reloads from the server after a version conflict. */
export function EditInvoiceView() {
  const id = useSearchParams().get("id");
  const [session, setSession] = useState(0);
  if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) return <NotFound />;
  return <EditLoader key={`${id}-${session}`} id={id} onReload={() => setSession((value) => value + 1)} />;
}
