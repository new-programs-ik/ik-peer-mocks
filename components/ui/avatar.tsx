import { cn } from "./cn";

// Circular initials avatar with a deterministic background color per name (same
// name → same color). Decorative (the name is shown as text alongside), so it's
// aria-hidden. Defined accessible palette (soft bg + strong fg), not ad-hoc.

const PALETTE: Array<{ bg: string; fg: string }> = [
  { bg: "#e0f2fe", fg: "#075985" }, // sky
  { bg: "#ede9fe", fg: "#5b21b6" }, // violet
  { bg: "#dcfce7", fg: "#166534" }, // green
  { bg: "#ffe4e6", fg: "#9f1239" }, // rose
  { bg: "#fef3c7", fg: "#92400e" }, // amber
  { bg: "#cffafe", fg: "#155e75" }, // cyan
];

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function colorFor(name: string): { bg: string; fg: string } {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return PALETTE[sum % PALETTE.length];
}

const SIZES = { sm: "h-8 w-8 text-xs", md: "h-10 w-10 text-sm", lg: "h-12 w-12 text-base" };

export function Avatar({
  name,
  size = "md",
  className,
}: {
  name: string | null;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  const safe = name?.trim() || "?";
  const { bg, fg } = colorFor(safe);
  return (
    <span
      aria-hidden="true"
      className={cn("inline-flex shrink-0 items-center justify-center rounded-full font-semibold", SIZES[size], className)}
      style={{ backgroundColor: bg, color: fg }}
    >
      {initials(safe)}
    </span>
  );
}
