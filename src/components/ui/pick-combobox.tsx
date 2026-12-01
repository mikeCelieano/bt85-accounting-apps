"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { cn } from "./cn";
import type { ComboboxProps } from "./combobox";
import { filterOptions, foldedStartsWith, OptionList, optionId, useKeepActiveVisible, useListPlacement, type ComboOption } from "./combobox-parts";
import { Field, controlClasses, describedBy, fieldIds } from "./field";

/** Short lists need no search; from this many options up the list gets one. */
const SEARCH_FROM = 9;
const SEARCH_BOX_HEIGHT = 64;

const hasFinePointer = () => typeof window.matchMedia === "function" && window.matchMedia("(pointer: fine)").matches;

/**
 * Picks one option. The field is a button, never a text input, so a tap cannot select text or raise the keyboard.
 * A long list has a search box that starts empty and takes focus only with a mouse or trackpad.
 */
export function PickCombobox({
  label,
  options,
  value,
  onChange,
  placeholder = "Pilih salah satu",
  emptyText = "Tidak ditemukan",
  hint,
  error,
  optional,
  id,
  disabled,
}: ComboboxProps) {
  const generated = useId();
  const ids = fieldIds(id ?? generated);
  const listId = `${ids.control}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);

  const searchable = options.length >= SEARCH_FROM;
  const selected = options.find((option) => option.value === value) ?? null;
  const filtered = useMemo(() => filterOptions(options, query), [options, query]);

  const close = (returnFocus = false) => {
    setOpen(false);
    setQuery("");
    if (returnFocus) triggerRef.current?.focus({ preventScroll: true });
  };
  const above = useListPlacement(open, rootRef, options.length, searchable ? SEARCH_BOX_HEIGHT : 0, () => close());
  useKeepActiveVisible(open, active, listId);

  useEffect(() => {
    if (open && searchable && hasFinePointer()) searchRef.current?.focus({ preventScroll: true });
  }, [open, searchable]);

  const reveal = () => {
    setQuery("");
    setActive(Math.max(options.findIndex((option) => option.value === value), 0));
    setOpen(true);
  };

  const choose = (option: ComboOption) => {
    if (option.disabled) return;
    onChange(option.value);
    close(true);
  };

  const move = (delta: number) => {
    if (filtered.length === 0) return;
    setActive((index) => (index + delta + filtered.length) % filtered.length);
  };

  const navigate = (event: KeyboardEvent<HTMLElement>, typing: boolean): boolean => {
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        if (!open) reveal();
        else move(1);
        return true;
      case "ArrowUp":
        event.preventDefault();
        if (!open) reveal();
        else move(-1);
        return true;
      case "Enter":
        if (!open) return false;
        event.preventDefault();
        if (filtered[active]) choose(filtered[active]);
        else close(true);
        return true;
      case "Escape":
        // Keep Esc from closing a dialog around the field while only the list is open.
        if (!open) return false;
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return true;
      case "Tab":
        close();
        return false;
      case "Home":
      case "End":
        if (!open || typing) return false;
        event.preventDefault();
        setActive(event.key === "Home" ? 0 : filtered.length - 1);
        return true;
      default:
        return false;
    }
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (navigate(event, false)) return;
    if (event.key === " " && open) {
      event.preventDefault();
      if (filtered[active]) choose(filtered[active]);
      return;
    }
    // Without a search box, typing a letter jumps to the first option that starts with it.
    if (!searchable && event.key.length === 1 && event.key !== " " && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const hit = options.findIndex((option) => foldedStartsWith(option.label, event.key));
      if (hit >= 0) {
        if (!open) reveal();
        setActive(hit);
      }
    }
  };

  const onBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!rootRef.current?.contains(event.relatedTarget as Node | null)) close();
  };

  const activeId = open && filtered[active] ? optionId(listId, active) : undefined;

  return (
    <Field ids={ids} label={label} hint={hint} error={error} optional={optional}>
      <div ref={rootRef} className="relative" onBlur={onBlur}>
        <button
          ref={triggerRef}
          id={ids.control}
          type="button"
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={activeId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, { hint: Boolean(hint), error: Boolean(error) })}
          disabled={disabled}
          onClick={() => (open ? close() : reveal())}
          onKeyDown={onTriggerKeyDown}
          className={cn(controlClasses, "flex cursor-pointer items-center justify-between gap-2 text-left")}
        >
          <span className={cn("min-w-0 flex-1 [overflow-wrap:anywhere]", !selected && "text-placeholder")}>{selected ? selected.label : placeholder}</span>
          <ChevronDown aria-hidden className={cn("size-5 shrink-0 text-ink-soft transition-transform duration-150 motion-reduce:transition-none", open && "rotate-180")} />
        </button>
        {open && (
          <div className={cn("absolute inset-x-0 z-30 overflow-hidden rounded-card border border-edge bg-surface shadow-raised", above ? "bottom-full mb-1" : "top-full mt-1")}>
            {searchable && (
              <div className="border-b border-line p-2">
                <input
                  ref={searchRef}
                  type="search"
                  aria-label="Cari pilihan"
                  aria-controls={listId}
                  aria-activedescendant={activeId}
                  placeholder="Ketik untuk mencari"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.currentTarget.value);
                    setActive(0);
                  }}
                  onKeyDown={(event) => void navigate(event, true)}
                  className={controlClasses}
                />
              </div>
            )}
            <OptionList listId={listId} label={label} options={filtered} emptyText={emptyText} value={value} active={active} onActive={setActive} onChoose={choose} />
          </div>
        )}
      </div>
      <span role="status" className="sr-only">
        {open ? (filtered.length === 0 ? emptyText : `${filtered.length} pilihan`) : ""}
      </span>
    </Field>
  );
}
