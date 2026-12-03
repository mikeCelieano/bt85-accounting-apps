import { ArrowDown, ArrowUp, Equal, Minus, type LucideIcon } from "lucide-react";
import { cn } from "@/components/ui";
import { describeChange, type Direction } from "../numbers";
import { changeFigure, type FigureDirection } from "./breakdown";

const ARROWS: Record<Direction, LucideIcon> = { up: ArrowUp, down: ArrowDown, same: Equal, none: Minus };
const COMPARED_WITH = " dari periode sebelumnya";

/** Up is good for money in and bad for money out; the arrow and the word always say it too, never the colour alone. */
function tone(direction: "up" | "down" | "same" | "none" | "new", goodWhenUp: boolean): string {
  if (direction === "up" || direction === "down") return (direction === "up") === goodWhenUp ? "text-masuk" : "text-keluar";
  return "text-ink-soft";
}

/** "naik 12%" with an arrow, set against the previous period. The page says the comparison once, so screen readers get it spelled out. */
export function ChangeNote({ current, previous, goodWhenUp, className }: { current: number; previous: number; goodWhenUp: boolean; className?: string }) {
  const change = describeChange(current, previous);
  const Arrow = ARROWS[change.direction];
  const trimmed = change.text.endsWith(COMPARED_WITH);
  return (
    <span className={cn("flex items-start gap-1.5 text-base font-bold", tone(change.direction, goodWhenUp), className)}>
      <Arrow aria-hidden className="mt-1 size-4 shrink-0" />
      <span>
        {trimmed ? change.text.slice(0, -COMPARED_WITH.length) : change.text}
        {trimmed && <span className="sr-only">{COMPARED_WITH}</span>}
      </span>
    </span>
  );
}

const FIGURE_ARROWS: Partial<Record<FigureDirection, LucideIcon>> = { up: ArrowUp, down: ArrowDown, same: Equal };
const FIGURE_WORDS: Partial<Record<FigureDirection, string>> = { up: "naik ", down: "turun ", same: "sama " };

export function ChangeFigure({ current, previous, goodWhenUp }: { current: number; previous: number; goodWhenUp: boolean }) {
  const figure = changeFigure(current, previous);
  const Arrow = FIGURE_ARROWS[figure.direction];
  const word = FIGURE_WORDS[figure.direction];
  return (
    <span className={cn("inline-flex items-center gap-1 font-bold tabular-nums", tone(figure.direction, goodWhenUp))}>
      {Arrow && <Arrow aria-hidden className="size-4 shrink-0" />}
      {figure.direction === "none" ? (
        <>
          <span aria-hidden>{figure.text}</span>
          <span className="sr-only">tidak ada perubahan</span>
        </>
      ) : (
        <span>
          {figure.direction !== "same" && word && <span className="sr-only">{word}</span>}
          {figure.text}
        </span>
      )}
    </span>
  );
}
