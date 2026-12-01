"use client";

import { useMemo, type ReactNode } from "react";
import { Combobox } from "@/components/ui";
import type { Customer } from "@/lib/api";
import { FIELD_ID } from "./form-model";

export type InvoiceCustomerFieldProps = {
  customers: Customer[];
  value: string | null;
  onChange: (customerId: string) => void;
  error?: string | null;
  belowField?: ReactNode;
};

export function InvoiceCustomerField({ customers, value, onChange, error, belowField }: InvoiceCustomerFieldProps) {
  const options = useMemo(
    () => customers.map((customer) => ({ value: customer.id, label: customer.is_active ? customer.name : `${customer.name} (diarsipkan)`, description: customer.phone })),
    [customers],
  );
  const selected = customers.find((customer) => customer.id === value) ?? null;

  return (
    <div className="flex flex-col gap-2">
      <Combobox
        id={FIELD_ID.customer}
        label="Customer"
        options={options}
        value={value}
        onChange={onChange}
        placeholder="Pilih customer"
        emptyText="Customer tidak ditemukan"
        error={error}
      />
      {belowField}
      {selected && (
        <div className="flex flex-col gap-0.5 rounded-control bg-sunken px-[12px] py-2 text-base text-ink [overflow-wrap:anywhere]">
          <p>
            <span className="font-bold">Alamat</span> {selected.address}
          </p>
          <p>
            <span className="font-bold">Telepon</span> {selected.phone}
          </p>
          <p className="text-ink-soft">Diisi otomatis dari Daftar Customer</p>
        </div>
      )}
    </div>
  );
}
