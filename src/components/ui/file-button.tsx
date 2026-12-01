"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { buttonClasses, type ButtonSize, type ButtonVariant } from "./button";
import { cn } from "./cn";

export type FileButtonProps = {
  children: ReactNode;
  accept: string;
  /** Called with the chosen file; choosing the same file again calls it again. */
  onFile: (file: File) => void;
  icon?: LucideIcon;
  variant?: Extract<ButtonVariant, "primary" | "secondary" | "ghost">;
  size?: ButtonSize;
  disabled?: boolean;
  className?: string;
};

/** The input stays in the page (visually hidden) so keyboards, screen readers and iOS all reach it. */
export function FileButton({ children, accept, onFile, icon: Icon, variant = "secondary", size, disabled = false, className }: FileButtonProps) {
  return (
    <label
      className={cn(
        buttonClasses({ variant, size }),
        "relative cursor-pointer has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-focus",
        "has-disabled:cursor-not-allowed has-disabled:border-line has-disabled:bg-sunken has-disabled:text-placeholder",
        className,
      )}
    >
      {Icon && <Icon aria-hidden className="size-5 shrink-0" />}
      <span>{children}</span>
      <input
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) onFile(file);
        }}
      />
    </label>
  );
}
