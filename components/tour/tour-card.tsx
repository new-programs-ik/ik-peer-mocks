import { Button } from "@/components/ui/button";
import type { TourPicture as PictureName, TourStep } from "@/lib/tours";
import { TourPicture } from "./tour-picture";

// One card of a page tour: what it says, how far along, and the ways on and
// out. A dialog of its own, so a screen reader reads each card as it opens.
export function TourCard({
  step,
  title,
  picture,
  index,
  count,
  onNext,
  onBack,
  onClose,
}: {
  step: TourStep;
  title: string;
  picture: PictureName | null;
  index: number;
  count: number;
  onNext: () => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const last = index === count - 1;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="tour-title"
      aria-describedby="tour-say"
      className={`grid rounded-md border border-border bg-surface text-foreground shadow-pop ${step.welcome ? "gap-3.5 p-5" : "gap-3 p-4"}`}
    >
      {!step.welcome && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs font-semibold tabular-nums text-subtle">
            {index + 1} of {count}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm px-1 text-[13px] font-semibold text-subtle hover:text-foreground hover:underline"
          >
            {last ? "Close" : "Skip tour"}
          </button>
        </div>
      )}

      {picture && <TourPicture name={picture} />}

      <div>
        {/* Focus lands here when the card opens (set by the host). */}
        <h2
          id="tour-title"
          tabIndex={-1}
          data-tour-title
          className={`font-display font-semibold leading-tight tracking-tight outline-none ${step.welcome ? "text-2xl" : "text-lg"}`}
        >
          {title}
        </h2>
        <p id="tour-say" className="mt-1 text-sm text-muted">
          {step.say}
        </p>
      </div>

      {step.welcome ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="subtle" size="sm" onClick={onClose}>
            I&apos;ll look around myself
          </Button>
          <Button type="button" size="sm" onClick={onNext}>
            Show me around
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <span className="mr-auto flex gap-1.5" aria-hidden="true">
            {Array.from({ length: count }, (_, i) => (
              <span
                key={i}
                className={`h-[7px] rounded-full transition-[width,background-color] duration-300 ${i === index ? "w-[18px] bg-primary" : "w-[7px] bg-border-strong"}`}
              />
            ))}
          </span>
          {index > 0 && (
            <Button type="button" variant="subtle" size="sm" onClick={onBack}>
              Back
            </Button>
          )}
          <Button type="button" size="sm" onClick={last ? onClose : onNext}>
            {last ? "Got it" : "Next"}
          </Button>
        </div>
      )}
    </div>
  );
}
