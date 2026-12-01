"use client";

import { ChevronDown } from "lucide-react";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "./cn";
import { filterOptions, OptionList, optionId, useKeepActiveVisible, useListPlacement, type ComboOption } from "./combobox-parts";
import { Field, controlClasses, describedBy, fieldIds } from "./field";
import { PickCombobox } from "./pick-combobox";

export type { ComboOption } from "./combobox-parts";

export type ComboboxProps = {
  label: string;
  options: ComboOption[];
  value: string | null;
  onChange: (value: string) => void;
  placeholder?: string;
  emptyText?: string;
  hint?: ReactNode;
  error?: string | null;
  optional?: boolean;
  id?: string;
  name?: string;
  disabled?: boolean;
  /**
   * Free text: `value` is whatever is typed and the options are only suggestions, listed by a ▼ button even while
   * the field holds a value. Without it the field is a button that opens a list to pick from.
   */
  allowCustom?: boolean;
  maxLength?: number;
};

export function Combobox(props: ComboboxProps) {
  return props.allowCustom ? <TextCombobox {...props} /> : <PickCombobox {...props} />;
}

function TextCombobox({
  label,
  options,
  value,
  onChange,
  placeholder = "Ketik untuk mencari",
  emptyText = "Tidak ditemukan",
  hint,
  error,
  optional,
  id,
  name,
  disabled,
  maxLength,
}: ComboboxProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);
  const listId = `${ids.control}-list`;
  const rootRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const filtered = useMemo(() => (query === null ? options : filterOptions(options, query)), [options, query]);

  // A typed word that matches nothing needs no "not found" row: it is simply the value.
  const expanded = open && filtered.length > 0;

  const close = () => {
    setOpen(false);
    setQuery(null);
  };
  const above = useListPlacement(open, rootRef, options.length, 0, close);
  useKeepActiveVisible(expanded, active, listId);

  // Always starts from the full list, with the current value highlighted so it is clear what changing it replaces.
  const reveal = (by: "pointer" | "key") => {
    setQuery(null);
    setOpen(true);
    const index = options.findIndex((option) => option.value === value);
    setActive(index >= 0 ? index : by === "pointer" ? -1 : 0);
  };

  const choose = (option: ComboOption) => {
    if (option.disabled) return;
    onChange(option.value);
    close();
  };

  const move = (delta: number) => {
    if (filtered.length === 0) return;
    setActive((index) => (index < 0 ? (delta > 0 ? 0 : filtered.length - 1) : (index + delta + filtered.length) % filtered.length));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!expanded) reveal("key");
        else if (!event.altKey) move(1);
        break;
      case "ArrowUp":
        event.preventDefault();
        if (expanded) move(-1);
        else reveal("key");
        break;
      case "Enter":
        if (expanded) {
          event.preventDefault();
          if (filtered[active]) choose(filtered[active]);
          else close();
        }
        break;
      case "Escape":
        // Keep Esc from closing a dialog around the field while only the list is open.
        if (open) {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
        break;
      case "Tab":
        close();
        break;
    }
  };

  const status = !expanded ? "" : `${filtered.length} pilihan`;

  return (
    <Field ids={ids} label={label} hint={hint} error={error} optional={optional}>
      <div ref={rootRef} className="relative">
        <input
          id={ids.control}
          name={name}
          type="text"
          role="combobox"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={expanded && filtered[active] ? optionId(listId, active) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, { hint: Boolean(hint), error: Boolean(error) })}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="none"
          spellCheck={false}
          enterKeyHint="done"
          disabled={disabled}
          maxLength={maxLength}
          placeholder={placeholder}
          value={value ?? ""}
          onChange={(event) => {
            const text = event.currentTarget.value;
            setQuery(text);
            setOpen(true);
            onChange(text);
            setActive(-1);
          }}
          onClick={() => {
            if (!open) reveal("pointer");
          }}
          onBlur={close}
          onKeyDown={handleKeyDown}
          className={cn(controlClasses, "pr-11")}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Tampilkan semua pilihan"
          disabled={disabled}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => (expanded && query === null ? close() : reveal("pointer"))}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-control text-ink-soft transition-colors duration-150 hover:bg-sunken disabled:text-placeholder"
        >
          <ChevronDown aria-hidden className={cn("size-5 transition-transform duration-150 motion-reduce:transition-none", expanded && "rotate-180")} />
        </button>
        {expanded && (
          <div className={cn("absolute inset-x-0 z-30 overflow-hidden rounded-card border border-edge bg-surface shadow-raised", above ? "bottom-full mb-1" : "top-full mt-1")}>
            <OptionList listId={listId} label={label} options={filtered} emptyText={emptyText} value={value} active={active} onActive={setActive} onChoose={choose} />
          </div>
        )}
      </div>
      <span role="status" className="sr-only">
        {status}
      </span>
    </Field>
  );
}
