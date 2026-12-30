"use client";

import type { ButtonHTMLAttributes, Ref } from "react";

export type ButtonVariant = "primary" | "secondary";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>;
  variant?: ButtonVariant;
  /** Busy: shows a spinner, keeps the text, ignores clicks. Not the same as `disabled`. */
  loading?: boolean;
};

// Variants and states: DESIGN.md, section "ปุ่ม". Tokens only, no colour values.
// Hover and pressed apply only to a button that is neither disabled nor busy.
const BASE =
  "inline-flex min-h-12 min-w-11 select-none items-center justify-center gap-2 rounded-field px-6 text-body font-semibold transition-colors disabled:cursor-not-allowed";

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary:
    "bg-primary text-primary-content enabled:not-aria-busy:hover:bg-[color-mix(in_srgb,var(--color-primary)_88%,var(--color-base-100))] enabled:not-aria-busy:active:bg-[color-mix(in_srgb,var(--color-primary)_76%,var(--color-base-100))] disabled:bg-base-300 disabled:text-muted",
  secondary:
    "border-2 border-base-content bg-transparent text-base-content enabled:not-aria-busy:hover:bg-base-200 enabled:not-aria-busy:active:bg-base-300 disabled:border-line disabled:text-muted",
};

export function Button({
  variant = "primary",
  loading = false,
  type = "button",
  className,
  onClick,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-busy={loading || undefined}
      aria-disabled={loading || undefined}
      onClick={(event) => {
        if (loading) {
          event.preventDefault();
          return;
        }
        onClick?.(event);
      }}
      className={[BASE, VARIANT_CLASS[variant], className].filter(Boolean).join(" ")}
    >
      {loading && <span className="loading loading-spinner size-5" aria-hidden="true" />}
      {children}
    </button>
  );
}
