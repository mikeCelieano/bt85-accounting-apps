"use client";

import type { ReactNode } from "react";
import { Banner, Button, Checkbox, Combobox, DateField, FieldError, LayerLink, MoneyInput, Select, TextArea } from "@/components/ui";
import type { EntryKind, ReferenceData, ReferenceEmployee } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatIDR } from "@/lib/format";
import { findCategory, isPerEmployee, NOTE_MAX, type DateRules, type FormErrors, type FormValues } from "./form-model";
import { KIND_LABEL } from "./labels";

type SourceBalance = { name: string; amount: number };

type Props = {
  mode: "create" | "edit";
  kind: EntryKind;
  onKindChange?: (kind: EntryKind) => void;
  /** The kas of the page the form was opened from; shown as plain text when creating. */
  accountName: string;
  values: FormValues;
  errors: FormErrors;
  onChange: (patch: Partial<FormValues>) => void;
  reference: ReferenceData;
  rules: DateRules;
  sourceBalance?: SourceBalance | null;
  /** Shown right under the date, e.g. the note that another date needs approval. */
  afterDate?: ReactNode;
  /** The employee an entry already has, kept in the list even after that person was deactivated. */
  currentEmployee?: ReferenceEmployee | null;
  disabled?: boolean;
};

const STAFF_WINDOW_REASON = "Staf hanya bisa mengisi 7 hari terakhir";

const IN_OUT_HELP =
  "Centang jika uang ini diambil dari hasil jualan sebelum uangnya dihitung. Jangan centang jika uang langsung dipotong dari saldo kas.";

const KINDS: EntryKind[] = ["inflow", "outflow", "transfer"];

const NEEDS_TWO_KAS = "Transfer butuh minimal 2 kas.";
const NO_SALES_NAMES = "Belum ada nama sales.";
const NO_EMPLOYEES = "Belum ada karyawan.";

function FixedText({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="text-base text-ink">
      <span className="font-bold">{label}:</span> {children}
    </p>
  );
}

/** Each field sits in a `data-field` box so the first invalid one can take focus. */
export function EntryFields({
  mode,
  kind,
  onKindChange,
  accountName,
  values,
  errors,
  onChange,
  reference,
  rules,
  sourceBalance,
  afterDate,
  currentEmployee,
  disabled,
}: Props) {
  const me = useMe();
  const manager = me.role === "manager";
  const isTransfer = kind === "transfer";
  const editing = mode === "edit";
  const usable = reference.accounts.filter((account) => account.can_use);
  const destinations = reference.accounts.filter((account) => account.id !== values.accountId);
  const category = isTransfer ? undefined : findCategory(reference, values.categoryId);
  const categories = reference.categories.filter((item) => item.kind === kind);
  const noSalesNames = category?.code === "SALES_TO" && category.subcategories.every((sub) => sub.code === "OTHERS");
  const perEmployee = kind === "outflow" && isPerEmployee(reference, values.categoryId, values.subcategoryId);
  const employees = [...(reference.employees ?? [])];
  if (currentEmployee && !employees.some((employee) => employee.id === currentEmployee.id)) employees.push(currentEmployee);

  const kindField = (
    <div data-field="kind">
      {editing || !onKindChange ? (
        <FixedText label="Tipe">{KIND_LABEL[kind]}</FixedText>
      ) : (
        <Select label="Tipe" value={kind} disabled={disabled} onChange={(event) => onKindChange(event.currentTarget.value as EntryKind)}>
          {KINDS.map((item) => (
            <option key={item} value={item}>
              {KIND_LABEL[item]}
            </option>
          ))}
        </Select>
      )}
    </div>
  );

  if (isTransfer && !editing && destinations.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {kindField}
        <Banner tone="warning">
          {manager ? (
            <>
              <p>{NEEDS_TWO_KAS}</p>
              <LayerLink href="/pengaturan/kas/">Tambah kas</LayerLink>
            </>
          ) : (
            `${NEEDS_TWO_KAS} Hubungi manager.`
          )}
        </Banner>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {kindField}

      <div data-field="date">
        <DateField
          label="Tanggal"
          value={values.date}
          onChange={(date) => onChange({ date })}
          min={rules.min ?? undefined}
          minReason={rules.min ? STAFF_WINDOW_REASON : undefined}
          max={rules.today}
          today={rules.today}
          error={errors.date}
          disabled={disabled}
        />
      </div>
      {afterDate}

      {isTransfer ? (
        <>
          <div data-field="account">
            {editing ? (
              <Select
                label="Dari kas"
                value={values.accountId}
                disabled={disabled}
                error={errors.account}
                onChange={(event) => {
                  const accountId = event.currentTarget.value;
                  onChange({ accountId, destinationId: values.destinationId === accountId ? "" : values.destinationId });
                }}
              >
                {usable.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
            ) : (
              <FixedText label="Dari kas">{accountName}</FixedText>
            )}
          </div>
          <div data-field="destination">
            <Select
              label="Ke kas"
              value={values.destinationId}
              placeholder="Pilih kas tujuan"
              disabled={disabled}
              error={errors.destination}
              onChange={(event) => onChange({ destinationId: event.currentTarget.value })}
            >
              {destinations.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          </div>
          {sourceBalance && (
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-card border border-line bg-sunken/60 p-3">
              <p className="min-w-0 text-base text-ink [overflow-wrap:anywhere]">
                Saldo {sourceBalance.name} saat ini: <span className="font-bold tabular-nums">{formatIDR(sourceBalance.amount)}</span>
              </p>
              <Button variant="secondary" disabled={disabled || sourceBalance.amount <= 0} onClick={() => onChange({ amount: sourceBalance.amount })}>
                Pakai seluruh saldo
              </Button>
            </div>
          )}
        </>
      ) : (
        <div data-field="account">
          {editing ? (
            <Select
              label="Kas"
              value={values.accountId}
              disabled={disabled}
              error={errors.account}
              onChange={(event) => onChange({ accountId: event.currentTarget.value })}
            >
              {usable.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </Select>
          ) : (
            <FixedText label="Kas">{accountName}</FixedText>
          )}
        </div>
      )}

      <div data-field="amount">
        <MoneyInput label="Nominal" value={values.amount} onChange={(amount) => onChange({ amount })} error={errors.amount} disabled={disabled} />
      </div>

      {!isTransfer && (
        <>
          <div data-field="category">
            <Select
              label="Kategori"
              value={values.categoryId}
              placeholder="Pilih kategori"
              disabled={disabled}
              error={errors.category}
              onChange={(event) => onChange({ categoryId: event.currentTarget.value, subcategoryId: "", employeeId: "" })}
            >
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </div>
          {category && (
            <div data-field="subcategory">
              <Combobox
                label={category.code === "SALES_TO" ? "Nama sales" : "Rincian"}
                value={values.subcategoryId || null}
                options={category.subcategories.map((sub) => ({ value: sub.id, label: sub.name }))}
                onChange={(subcategoryId) =>
                  onChange({
                    subcategoryId,
                    employeeId: category.subcategories.find((sub) => sub.id === subcategoryId)?.per_employee ? values.employeeId : "",
                  })
                }
                error={errors.subcategory}
                disabled={disabled}
              />
              {noSalesNames && (
                <div className="mt-1 text-base text-ink-soft">
                  {manager ? (
                    <>
                      <p>{NO_SALES_NAMES}</p>
                      <LayerLink href="/pengaturan/kategori/">Tambah nama sales</LayerLink>
                    </>
                  ) : (
                    <p>{`${NO_SALES_NAMES} Hubungi manager.`}</p>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {perEmployee && (
        <div data-field="employee">
          {employees.length > 0 ? (
            <Combobox
              label="Untuk karyawan"
              value={values.employeeId || null}
              options={employees.map((employee) => ({ value: employee.id, label: employee.name }))}
              onChange={(employeeId) => onChange({ employeeId })}
              error={errors.employee}
              disabled={disabled}
            />
          ) : (
            <div className="flex flex-col gap-1 text-base text-ink-soft">
              {manager ? (
                <>
                  <p>{NO_EMPLOYEES}</p>
                  <LayerLink href="/pengaturan/karyawan/">Tambah karyawan</LayerLink>
                </>
              ) : (
                <p>{`${NO_EMPLOYEES} Hubungi manager.`}</p>
              )}
              {errors.employee && <FieldError>{errors.employee}</FieldError>}
            </div>
          )}
        </div>
      )}

      {kind === "outflow" && (
        <Checkbox label="Transaksi In-Out" description={IN_OUT_HELP} checked={values.isInOut} disabled={disabled} onChange={(isInOut) => onChange({ isInOut })} />
      )}

      <TextArea
        label="Deskripsi"
        optional
        maxLength={NOTE_MAX}
        value={values.note}
        disabled={disabled}
        onChange={(event) => onChange({ note: event.currentTarget.value })}
      />
    </div>
  );
}

export function focusField(root: HTMLElement | null, field: string): void {
  root?.querySelector<HTMLElement>(`[data-field="${field}"] :is(input, select, textarea, button)`)?.focus();
}
