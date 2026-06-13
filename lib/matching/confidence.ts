// Combine the deterministic and AI scores into one 0-100 number, and bracket it
// into a confidence label. Weights + thresholds are the single source of truth.

export const COMBINE_WEIGHT_AI = 0.5;
export const COMBINE_WEIGHT_DETERMINISTIC = 0.5;

// Bracket thresholds (inclusive lower bounds).
export const HIGH = 80;
export const MEDIUM = 60;
export const FAIR = 40;

export type ConfidenceLabel = "High" | "Medium" | "Fair" | "Low";

const clamp = (n: number) => Math.max(0, Math.min(100, n));

// Final score. With an AI relevance score, average 50/50 with the normalized
// deterministic score; without it (fallback path), use the deterministic score.
export function combineScores(
  normalizedDeterministic: number,
  aiRelevance: number | null,
): number {
  if (aiRelevance === null) return clamp(Math.round(normalizedDeterministic));
  return clamp(
    Math.round(
      COMBINE_WEIGHT_DETERMINISTIC * normalizedDeterministic + COMBINE_WEIGHT_AI * aiRelevance,
    ),
  );
}

export function confidenceFor(finalScore: number): ConfidenceLabel {
  if (finalScore >= HIGH) return "High";
  if (finalScore >= MEDIUM) return "Medium";
  if (finalScore >= FAIR) return "Fair";
  return "Low";
}
