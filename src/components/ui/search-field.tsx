import { Search } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "./cn";
import { controlClasses } from "./field";

export type SearchFieldProps = Omit<ComponentProps<"input">, "type" | "size" | "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
  label?: string;
};

export function SearchField({ value, onChange, label = "Cari", className, ...rest }: SearchFieldProps) {
  return (
    <label className={cn("flex items-center gap-2 text-base font-bold text-ink", className)}>
      <span className="flex shrink-0 items-center gap-1.5">
        <Search aria-hidden className="size-5" />
        {label}
      </span>
      <input
        {...rest}
        type="search"
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        className={cn(controlClasses, "min-w-0 flex-1 font-normal sm:w-64 sm:flex-none")}
      />
    </label>
  );
}
