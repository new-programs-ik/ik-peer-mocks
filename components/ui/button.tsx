import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

// Presentational button. Variants: primary (brand CTA), secondary (bordered
// surface), subtle (quiet/ghost). Token-driven; accessible focus ring; disabled
// state dims + blocks pointer. No business logic.

export type ButtonVariant = "primary" | "secondary" | "subtle";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium cursor-pointer " +
  "transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
  "disabled:opacity-50 disabled:pointer-events-none";

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-base",
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "bg-surface text-foreground border border-border-strong hover:bg-surface-muted",
  subtle: "text-muted hover:bg-surface-muted hover:text-foreground",
};

// Reusable class string — also handy for styling a Link as a button.
export function buttonClasses(variant: ButtonVariant = "primary", size: ButtonSize = "md") {
  return cn(BASE, SIZES[size], VARIANTS[variant]);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  return <button className={cn(buttonClasses(variant, size), className)} {...props} />;
}
