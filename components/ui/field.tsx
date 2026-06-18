import { cn } from "./cn";

/**
 * Shared required-field markers (design system). Define the asterisk + the
 * "* indicates required" note ONCE here so every form is consistent.
 *
 * Accessibility: the asterisk is decorative (aria-hidden) — required status is
 * conveyed to screen readers via aria-required / required on the input itself,
 * NOT by color or the visual "*" alone.
 */

// Red asterisk placed immediately after a field label.
export function RequiredMark({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" title="Required" className={cn("text-danger", className)}>
      {" *"}
    </span>
  );
}

// Subtle "* indicates required" note for the top of a multi-field form.
export function RequiredNote({ className }: { className?: string }) {
  return (
    <p className={cn("text-xs text-subtle", className)}>
      <span aria-hidden="true" className="text-danger">
        *
      </span>{" "}
      indicates a required field
    </p>
  );
}

// Convenience label that appends the asterisk when required. Forms with their own
// label markup can use <RequiredMark/> inline instead.
export function FieldLabel({
  children,
  required,
  htmlFor,
  className,
}: {
  children: React.ReactNode;
  required?: boolean;
  htmlFor?: string;
  className?: string;
}) {
  return (
    <label htmlFor={htmlFor} className={cn("block text-sm font-medium", className)}>
      {children}
      {required && <RequiredMark />}
    </label>
  );
}
