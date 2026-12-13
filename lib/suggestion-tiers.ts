// Rules for the "Show next 5" button under a request's suggestions. Pure (no
// imports), so the rule check can load it: scripts/checks/suggestion-tiers.check.mts.
//
// Suggestions are shown in batches of five, at most three batches (15 people).
// Whether another batch exists used to be guessed from "the last batch was
// full", which is wrong when the people who can be suggested number exactly 5
// or 10: the button stayed and did nothing. Now the number of people left is
// counted when each batch is built, and saved with the list.

export const TIER_SIZE = 5;
export const MAX_TIERS = 3;

// People still to show after a batch: everyone who could be suggested at that
// point, minus the ones just shown.
export function leftAfter(eligibleCount: number, shown: number): number {
  return Math.max(0, eligibleCount - shown);
}

// `left` is that count for the latest batch, or null when it was never
// recorded (a list saved before this was tracked). With null the old guess
// applies; the first click that then finds nobody records 0.
export function canRevealMore(tierSizes: number[], left: number | null): boolean {
  if (tierSizes.length === 0 || tierSizes.length >= MAX_TIERS) return false;
  if (left !== null) return left > 0;
  return tierSizes[tierSizes.length - 1] === TIER_SIZE;
}

// Reads the saved count out of a stored list ({ tiers, left }). Anything that
// is not a whole number of zero or more counts as "not recorded".
export function readLeft(results: unknown): number | null {
  const v = (results as { left?: unknown } | null)?.left;
  return typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null;
}

// ---- Building the batches -----------------------------------------------------

export type TierOf<M> = { source: string; matches: M[] };
// What is known about one request's suggestions: the batches built so far and
// how many people were left after the latest (null = not recorded).
export type TierState<M> = { tiers: TierOf<M>[]; left: number | null };
// One answer from the matching engine: the next batch, and how many people
// could be suggested at that point (the earlier batches already set aside).
export type TierAnswer<M> = { source: string; matches: M[]; eligibleCount: number };

// Builds the batches still missing, up to `want` of them (at least 1, at most
// MAX_TIERS), asking `fetchTier` for each with the ids already shown.
// - `changed`: something new is known (a batch, or "nobody is left") and
//   should be saved.
// - `error`: `fetchTier` failed; whatever was built before it is still returned.
// The state handed in is not altered.
export async function fillTiers<M extends { id: string }>(
  start: TierState<M>,
  want: number,
  fetchTier: (excludeIds: string[]) => Promise<TierAnswer<M>>,
): Promise<TierState<M> & { changed: boolean; error: unknown }> {
  const tiers = start.tiers.slice();
  let left = start.left;
  let changed = false;
  let error: unknown = null;
  const target = Math.min(Math.max(want, 1), MAX_TIERS);

  try {
    while (tiers.length < target) {
      // Already known that nobody is left: nothing to look for.
      if (tiers.length > 0 && left === 0) break;
      const answer = await fetchTier(tiers.flatMap((t) => t.matches.map((m) => m.id)));
      if (answer.matches.length === 0) {
        // Nobody left. Remember it (for a list saved without the count, or
        // when people dropped out since), so "Show next 5" does not come back.
        if (tiers.length > 0 && left !== 0) {
          left = 0;
          changed = true;
        }
        break;
      }
      tiers.push({ source: answer.source, matches: answer.matches });
      left = leftAfter(answer.eligibleCount, answer.matches.length);
      changed = true;
      if (answer.matches.length < TIER_SIZE) break; // a part-full batch was everyone
    }
  } catch (err) {
    error = err ?? new Error("unknown failure");
  }
  return { tiers, left, changed, error };
}
