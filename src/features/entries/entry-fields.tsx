"use client";

import { CircleHelp } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Banner, Button, Checkbox, Combobox, DateField, FieldError, LayerLink, MoneyInput, Select, TextArea, ToneTag } from "@/components/ui";
import type { EntryKind, ReferenceData, ReferenceEmployee } from "@/lib/api";
import { useMe } from "@/lib/auth";
import { formatIDR } from "@/lib/format";
import type { DropLinesRequest } from "./drop-lines-confirm";
import { asksItem, findCategory, findSubcategory, isPerEmployee, NOTE_MAX, type DateRules, type FormErrors, type FormValues } from "./form-model";
import { KIND_LABEL, KIND_TONE } from "./labels";
import { LinesEditor } from "./line-fields";
import { anyLineHoldsData, otherLinesHoldData, startLines } from "./line-model";

type SourceBalance = { name: string; amount: number };

type Props = {
  mode: "create" | "edit";
  kind: EntryKind;
  /** The kas of the page the form was opened from; shown next to the type when creating. */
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
  /** `apply` runs once the person agrees to lose the list. */
  onDropLines: (request: DropLinesRequest) => void;
  disabled?: boolean;
};

const STAFF_WINDOW_REASON = "Staf hanya bisa mengisi 7 hari terakhir";

const IN_OUT_SUMMARY = "Pengeluaran diambil dari hasil penjualan.";

const IN_OUT_HELP =
  "Centang jika pengeluaran ini diambil dari hasil penjualan sebelum uangnya dihitung. Jangan centang jika uang langsung dipotong dari saldo kas.";

const NEEDS_TWO_KAS = "Transfer butuh minimal 2 kas.";
const NO_SALES_NAMES = "Belum ada nama sales.";
const NO_EMPLOYEES = "Belum ada karyawan.";

const MULTI_LABEL = "Beberapa barang sekaligus";
const MULTI_HINT = "Satu pembelian berisi beberapa barang. Totalnya dihitung otomatis.";

function InOutField({ checked, disabled, onChange }: { checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void }) {
  const [explained, setExplained] = useState(false);
  const helpId = useId();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <div className="min-w-0 flex-1 basis-56">
          <Checkbox label="Transaksi In-Out" description={IN_OUT_SUMMARY} checked={checked} disabled={disabled} onChange={onChange} />
        </div>
        <Button variant="ghost" size="sm" icon={CircleHelp} aria-expanded={explained} aria-controls={helpId} onClick={() => setExplained((value) => !value)}>
          Apa ini?
        </Button>
      </div>
      <p id={helpId} hidden={!explained} className="text-base text-ink-soft">
        {IN_OUT_HELP}
      </p>
    </div>
  );
}

/** Each field sits in a `data-field` box so the first invalid one can take focus. */
export function EntryFields({
  mode,
  kind,
  accountName,
  values,
  errors,
  onChange,
  reference,
  rules,
  sourceBalance,
  afterDate,
  currentEmployee,
  onDropLines,
  disabled,
}: Props) {
  const me = useMe();
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const manager = me.role === "manager";
  const isTransfer = kind === "transfer";
  const editing = mode === "edit";
  const usable = reference.accounts.filter((account) => account.can_use);
  const destinations = reference.accounts.filter((account) => account.id !== values.accountId);
  const category = isTransfer ? undefined : findCategory(reference, values.categoryId);
  const categories = reference.categories.filter((item) => item.kind === kind);
  const noSalesNames = category?.code === "SALES_TO" && category.subcategories.every((sub) => sub.code === "OTHERS");
  const perEmployee = kind === "outflow" && isPerEmployee(reference, values.categoryId, values.subcategoryId);
  const perItem = kind === "outflow" && asksItem(reference, values.categoryId, values.subcategoryId);
  const items = findSubcategory(reference, values.categoryId, values.subcategoryId)?.items ?? [];
  const purchase = kind === "outflow" && category?.code === "PURCHASE";
  const multi = purchase && values.lines.length > 0;

  const toggleLines = (checked: boolean) => {
    if (checked) {
      const seeded = startLines({
        subcategoryId: perEmployee ? "" : values.subcategoryId,
        itemId: perEmployee ? "" : values.itemId,
        amount: values.amount,
      });
      setFocusKey(seeded[1].key);
      onChange({ lines: seeded });
      return;
    }
    const [first] = values.lines;
    const apply = () => {
      setFocusKey(null);
      onChange({ lines: [], subcategoryId: first.subcategoryId, itemId: first.itemId, amount: first.amount });
    };
    if (otherLinesHoldData(values.lines)) onDropLines({ reason: "single", count: values.lines.length - 1, apply });
    else apply();
  };

  const changeCategory = (categoryId: string) => {
    const patch = { categoryId, subcategoryId: "", employeeId: "", itemId: "" };
    if (!multi || categoryId === values.categoryId) {
      onChange(patch);
      return;
    }
    const apply = () => {
      setFocusKey(null);
      onChange({ ...patch, lines: [], amount: null });
    };
    if (anyLineHoldsData(values.lines)) onDropLines({ reason: "category", count: values.lines.length, apply });
    else apply();
  };
  const employees = [...(reference.employees ?? [])];
  if (currentEmployee && !employees.some((employee) => employee.id === currentEmployee.id)) employees.push(currentEmployee);

  const typeLine = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <ToneTag kind={KIND_TONE[kind]} label={KIND_LABEL[kind]} />
      {!editing && (
        <p className="min-w-0 text-base text-ink-soft [overflow-wrap:anywhere]">
          {isTransfer ? "Dari kas" : "Kas"}: <span className="font-bold text-ink">{accountName}</span>
        </p>
      )}
    </div>
  );

  if (isTransfer && !editing && destinations.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        {typeLine}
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
      {typeLine}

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
          hideLongDateOnPhone
        />
      </div>
      {afterDate}

      {isTransfer ? (
        <>
          {editing && (
            <div data-field="account">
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
            </div>
          )}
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
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="min-w-0 text-base text-ink [overflow-wrap:anywhere]">
                Saldo {sourceBalance.name} saat ini: <span className="font-bold tabular-nums">{formatIDR(sourceBalance.amount)}</span>
              </p>
              <Button variant="secondary" size="sm" disabled={disabled || sourceBalance.amount <= 0} onClick={() => onChange({ amount: sourceBalance.amount })}>
                Pakai seluruh saldo
              </Button>
            </div>
          )}
        </>
      ) : (
        editing && (
          <div data-field="account">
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
          </div>
        )
      )}

      {!multi && (
        <div data-field="amount">
          <MoneyInput label="Nominal" value={values.amount} onChange={(amount) => onChange({ amount })} error={errors.amount} disabled={disabled} />
        </div>
      )}

      {!isTransfer && (
        <>
          <div data-field="category">
            <Select
              label="Kategori"
              value={values.categoryId}
              placeholder="Pilih kategori"
              disabled={disabled}
              error={errors.category}
              onChange={(event) => changeCategory(event.currentTarget.value)}
            >
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </Select>
          </div>
          {purchase && <Checkbox label={MULTI_LABEL} description={MULTI_HINT} checked={multi} disabled={disabled} onChange={toggleLines} />}
          {multi && category && <LinesEditor lines={values.lines} category={category} errors={errors} onChange={(lines) => onChange({ lines })} focusKeyOnShow={focusKey} disabled={disabled} />}
          {category && !multi && (
            <div data-field="subcategory">
              <Combobox
                label={category.code === "SALES_TO" ? "Nama sales" : "Rincian"}
                value={values.subcategoryId || null}
                options={category.subcategories.map((sub) => ({ value: sub.id, label: sub.name }))}
                onChange={(subcategoryId) =>
                  onChange({
                    subcategoryId,
                    employeeId: category.subcategories.find((sub) => sub.id === subcategoryId)?.per_employee ? values.employeeId : "",
                    itemId: subcategoryId === values.subcategoryId ? values.itemId : "",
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

      {perItem && !multi && (
        <div data-field="item">
          <Combobox
            label="Nama barang"
            value={values.itemId || null}
            options={items.map((item) => ({ value: item.id, label: item.name }))}
            onChange={(itemId) => onChange({ itemId })}
            error={errors.item}
            disabled={disabled}
          />
        </div>
      )}

      {perEmployee && !multi && (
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
        <InOutField checked={values.isInOut} disabled={disabled} onChange={(isInOut) => onChange({ isInOut })} />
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
