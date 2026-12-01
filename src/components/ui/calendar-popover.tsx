"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type RefObject } from "react";
import { MONTH_NAMES, addDaysISO, addMonths, addMonthsKeepDay, formatDateLongSafe, isIsoDate, monthWeeks } from "@/lib/format";
import { Button } from "./button";
import { cn } from "./cn";

const WEEKDAYS = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"] as const;
const GAP = 4;
const EDGE = 8;

export type CalendarPopoverProps = {
  anchorRef: RefObject<HTMLElement | null>;
  panelRef: RefObject<HTMLDivElement | null>;
  value: string;
  min?: string;
  max?: string;
  today: string;
  /** Changes whenever focus should move into the day grid. */
  focusRequest: number;
  onPick: (iso: string) => void;
  onClose: (reason: "escape" | "outside" | "focus-left") => void;
};

const clampDay = (iso: string, min?: string, max?: string): string => {
  if (max && iso > max) return max;
  if (min && iso < min) return min;
  return iso;
};

const monthKey = (iso: string): string => iso.slice(0, 7);

/**
 * A month grid under a text box. It never takes focus by itself, so typing in the box carries on while it is open;
 * the keyboard enters it only on request.
 */
export function CalendarPopover({ anchorRef, panelRef, value, min, max, today, focusRequest, onPick, onClose }: CalendarPopoverProps) {
  const selected = isIsoDate(value) ? value : null;
  const start = clampDay(selected ?? today, min, max);
  const [focused, setFocused] = useState(start);
  const [month, setMonth] = useState(monthKey(start));
  const [inside, setInside] = useState(focusRequest > 0);
  // Invisible rather than hidden until placed: a hidden element cannot take focus.
  const [style, setStyle] = useState<CSSProperties>({ left: 0, top: 0, opacity: 0 });
  const [seen, setSeen] = useState(value);
  const gridRef = useRef<HTMLTableElement>(null);

  // Typing a complete date moves the calendar to it.
  if (seen !== value) {
    setSeen(value);
    if (selected) {
      setMonth(monthKey(selected));
      setFocused(selected);
    }
  }

  const place = () => {
    const anchor = anchorRef.current;
    const panel = panelRef.current;
    if (!anchor || !panel) return;
    const box = anchor.getBoundingClientRect();
    const view = window.visualViewport;
    const width = view?.width ?? window.innerWidth;
    const height = view?.height ?? window.innerHeight;
    const left = Math.min(Math.max(box.left, EDGE), Math.max(EDGE, width - panel.offsetWidth - EDGE));
    const below = box.bottom + GAP;
    const flip = below + panel.offsetHeight > height - EDGE && box.top - GAP - panel.offsetHeight >= EDGE;
    const top = flip ? box.top - GAP - panel.offsetHeight : below;
    setStyle((previous) => (previous.left === left && previous.top === top ? previous : { left, top }));
  };

  useLayoutEffect(place);

  useEffect(() => {
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    window.visualViewport?.addEventListener("resize", place);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      window.visualViewport?.removeEventListener("resize", place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- place only reads refs, so a new closure each render changes nothing
  }, []);

  useEffect(() => {
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (panelRef.current?.contains(target) || anchorRef.current?.contains(target)) return;
      onClose("outside");
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [anchorRef, onClose, panelRef]);

  const [lastRequest, setLastRequest] = useState(focusRequest);
  if (lastRequest !== focusRequest) {
    setLastRequest(focusRequest);
    setInside(true);
  }

  useEffect(() => {
    if (!inside) return;
    gridRef.current?.querySelector<HTMLElement>(`[data-date="${focused}"]`)?.focus({ preventScroll: true });
  }, [inside, focused, month, focusRequest]);

  const [year, monthNumber] = month.split("-").map(Number);
  const weeks = monthWeeks(year, monthNumber);
  const previous = addMonths(month, -1);
  const next = addMonths(month, 1);
  const canGoBack = !min || `${previous}-31` >= min;
  const canGoForward = !max || `${next}-01` <= max;
  const todayAllowed = (!min || today >= min) && (!max || today <= max);

  const moveTo = (iso: string) => {
    const target = clampDay(iso, min, max);
    setFocused(target);
    setMonth(monthKey(target));
  };

  const goToMonth = (delta: number) => {
    const shifted = addMonthsKeepDay(`${month}-01`, delta);
    setMonth(monthKey(shifted));
    setFocused(clampDay(addMonthsKeepDay(focused, delta), min, max));
  };

  const onGridKey = (event: KeyboardEvent<HTMLTableElement>) => {
    const day = (event.target as HTMLElement).dataset.date;
    if (!day) return;
    const weekdayOffset = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
    const moves: Record<string, () => string> = {
      ArrowLeft: () => addDaysISO(day, -1),
      ArrowRight: () => addDaysISO(day, 1),
      ArrowUp: () => addDaysISO(day, -7),
      ArrowDown: () => addDaysISO(day, 7),
      Home: () => addDaysISO(day, -weekdayOffset),
      End: () => addDaysISO(day, 6 - weekdayOffset),
      PageUp: () => addMonthsKeepDay(day, -1),
      PageDown: () => addMonthsKeepDay(day, 1),
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    moveTo(move());
  };

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Pilih tanggal"
      style={style}
      // Clicking inside must not pull the cursor out of the text box.
      onMouseDown={(event) => event.preventDefault()}
      onFocus={() => setInside(true)}
      onBlur={(event) => {
        if (!panelRef.current?.contains(event.relatedTarget) && !anchorRef.current?.contains(event.relatedTarget)) onClose("focus-left");
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onClose("escape");
      }}
      className="fixed z-50 w-[21rem] max-w-[calc(100vw-1rem)] rounded-card border border-edge bg-surface p-[12px] shadow-raised"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-label="Bulan sebelumnya"
          aria-disabled={!canGoBack || undefined}
          tabIndex={inside ? 0 : -1}
          onClick={() => canGoBack && goToMonth(-1)}
          className="flex size-11 items-center justify-center rounded-control border border-edge text-ink hover:bg-sunken aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:text-placeholder aria-disabled:hover:bg-transparent"
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
        <p aria-live="polite" className="min-w-0 flex-1 text-center text-lg font-bold text-ink">
          {MONTH_NAMES[monthNumber - 1]} {year}
        </p>
        <button
          type="button"
          aria-label="Bulan berikutnya"
          aria-disabled={!canGoForward || undefined}
          tabIndex={inside ? 0 : -1}
          onClick={() => canGoForward && goToMonth(1)}
          className="flex size-11 items-center justify-center rounded-control border border-edge text-ink hover:bg-sunken aria-disabled:cursor-not-allowed aria-disabled:border-line aria-disabled:text-placeholder aria-disabled:hover:bg-transparent"
        >
          <ChevronRight aria-hidden className="size-5" />
        </button>
      </div>

      <table ref={gridRef} role="grid" aria-label={`${MONTH_NAMES[monthNumber - 1]} ${year}`} onKeyDown={onGridKey} className="mt-2 w-full table-fixed border-separate border-spacing-0">
        <thead>
          <tr>
            {WEEKDAYS.map((name) => (
              <th key={name} scope="col" className="h-8 text-center text-base font-bold text-ink-soft">
                {name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((week, row) => (
            <tr key={row}>
              {week.map((day, column) => {
                if (day === null) return <td key={column} />;
                const iso = `${month}-${String(day).padStart(2, "0")}`;
                const disabled = Boolean((min && iso < min) || (max && iso > max));
                const chosen = iso === selected;
                const current = iso === today;
                return (
                  <td key={column} role="gridcell" aria-selected={chosen} className="p-0 text-center">
                    <button
                      type="button"
                      data-date={iso}
                      aria-label={`${formatDateLongSafe(iso)}${current ? ", hari ini" : ""}`}
                      aria-current={current ? "date" : undefined}
                      aria-disabled={disabled || undefined}
                      tabIndex={inside && iso === focused ? 0 : -1}
                      onClick={() => !disabled && onPick(iso)}
                      className={cn(
                        "mx-auto flex size-11 items-center justify-center rounded-control text-base tabular-nums transition-colors duration-150",
                        chosen ? "bg-primary font-bold text-white" : "text-ink hover:bg-primary-soft",
                        current && !chosen && "border-2 border-primary font-bold text-primary",
                        disabled && "cursor-not-allowed text-placeholder line-through hover:bg-transparent",
                      )}
                    >
                      {day}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-2 flex flex-wrap justify-between gap-2">
        {todayAllowed ? (
          <Button variant="secondary" tabIndex={inside ? 0 : -1} onClick={() => onPick(today)}>
            Hari ini
          </Button>
        ) : (
          <span />
        )}
        <Button variant="ghost" tabIndex={inside ? 0 : -1} onClick={() => onClose("escape")}>
          Tutup
        </Button>
      </div>
    </div>
  );
}
