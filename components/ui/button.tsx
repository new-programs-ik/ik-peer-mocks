import type { ButtonHTMLAttributes } from "react";
import { cn } from "./cn";

// Presentational button. Variants: primary (IK-blue CTA), secondary (bordered
// surface), subtle (quiet/ghost), accent (hero blue), inverse (white, for use on
// the blue hero block), danger (the confirm button of a destructive step).
// Token-driven; accessible focus ring; disabled state
// dims + blocks pointer. Sinks a little while pressed. No business logic.

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "subtle"
  | "accent"
  | "inverse"
  | "inverseOutline"
  | "danger";
export type ButtonSize = "sm" | "md" | "lg";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-md font-semibold cursor-pointer " +
  "transition-[background-color,box-shadow,scale,translate] duration-200 " +
  "active:translate-y-px active:scale-[0.97] " +
  "focus-visible:outline-none focus-visible:ring-2 " +
  "focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background " +
  "disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100 disabled:active:translate-y-0";

const SIZES: Record<ButtonSize, string> = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-11 px-5 text-base",
};

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover",
  secondary: "bg-surface text-foreground border border-border-strong hover:border-foreground/40 hover:bg-surface-muted",
  subtle: "text-muted hover:bg-surface-muted hover:text-foreground",
  accent: "bg-hero text-on-hero hover:brightness-110",
  inverse: "bg-white text-[#0b1a2b] hover:bg-white/90",
  inverseOutline: "border border-white/70 text-white hover:bg-white/10",
  danger: "bg-danger text-on-danger hover:brightness-110",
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
