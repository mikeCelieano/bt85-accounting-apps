"use client";

import { Check } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { cn } from "./cn";

export type ComboOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
};

const OPTION_HEIGHT = 44;
const LIST_MAX_HEIGHT = 256;

const fold = (text: string) => text.toLocaleLowerCase("id").normalize("NFD").replace(new RegExp("[\u0300-\u036f]", "g"), "");

export function foldedStartsWith(text: string, start: string): boolean {
  return fold(text).startsWith(fold(start));
}

export function filterOptions(options: ComboOption[], query: string): ComboOption[] {
  const needle = fold(query.trim());
  if (needle === "") return options;
  return options.filter((option) => fold(`${option.label} ${option.description ?? ""}`).includes(needle));
}

/**
 * Tells whether the list belongs above the field, measured on the visual viewport so an on-screen keyboard counts,
 * and closes it on a press anywhere outside.
 */
export function useListPlacement(open: boolean, rootRef: RefObject<HTMLElement | null>, optionCount: number, extraHeight: number, dismiss: () => void): boolean {
  const [above, setAbove] = useState(false);
  const dismissRef = useRef(dismiss);

  useEffect(() => {
    dismissRef.current = dismiss;
  });

  useLayoutEffect(() => {
    if (!open) return;
    const listHeight = Math.min(optionCount * OPTION_HEIGHT + 8, LIST_MAX_HEIGHT) + extraHeight;
    const place = () => {
      const box = rootRef.current?.getBoundingClientRect();
      if (!box) return;
      const viewport = window.visualViewport;
      const top = viewport?.offsetTop ?? 0;
      const bottom = top + (viewport?.height ?? window.innerHeight);
      const below = bottom - box.bottom;
      setAbove(below < listHeight && box.top - top > below);
    };
    const pressed = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) dismissRef.current();
    };
    place();
    window.visualViewport?.addEventListener("resize", place);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", pressed);
    return () => {
      window.visualViewport?.removeEventListener("resize", place);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", pressed);
    };
  }, [open, optionCount, extraHeight, rootRef]);

  return above;
}

// Scrolls only the list; scrollIntoView would also move the page and the field away from under the finger.
export function useKeepActiveVisible(expanded: boolean, active: number, listId: string): void {
  useEffect(() => {
    const option = expanded && active >= 0 ? document.getElementById(`${listId}-${active}`) : null;
    const list = option?.parentElement;
    if (!option || !list) return;
    if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop;
    else if (option.offsetTop + option.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = option.offsetTop + option.offsetHeight - list.clientHeight;
  }, [expanded, active, listId]);
}

export function optionId(listId: string, index: number): string {
  return `${listId}-${index}`;
}

type ListProps = {
  listId: string;
  label: string;
  options: ComboOption[];
  emptyText: string;
  value: string | null;
  active: number;
  onActive: (index: number) => void;
  onChoose: (option: ComboOption) => void;
};

export function OptionList({ listId, label, options, emptyText, value, active, onActive, onChoose }: ListProps) {
  return (
    <ul id={listId} role="listbox" aria-label={label} className="relative max-h-64 overflow-y-auto overscroll-contain py-1">
      {options.length === 0 ? (
        <li role="option" aria-selected="false" aria-disabled="true" className="flex min-h-target items-center px-3 py-2 text-base text-ink-soft">
          {emptyText}
        </li>
      ) : (
        options.map((option, index) => {
          const chosen = option.value === value;
          return (
            <li
              key={option.value}
              id={optionId(listId, index)}
              role="option"
              aria-selected={chosen}
              aria-disabled={option.disabled || undefined}
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => onActive(index)}
              onClick={() => onChoose(option)}
              className={cn(
                "flex min-h-target cursor-pointer items-center gap-2 px-3 py-2",
                index === active && "bg-primary-soft",
                option.disabled && "cursor-not-allowed text-placeholder",
              )}
            >
              <span className="flex min-w-0 flex-1 flex-col [overflow-wrap:anywhere]">
                <span className={cn("text-base", chosen && "font-bold")}>{option.label}</span>
                {option.description && <span className="text-base text-ink-soft">{option.description}</span>}
              </span>
              {chosen && <Check aria-hidden className="size-5 shrink-0 text-primary" strokeWidth={3} />}
            </li>
          );
        })
      )}
    </ul>
  );
}
