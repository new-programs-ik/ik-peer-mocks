import type { ConfidenceLabel } from "@/lib/matching/confidence";

// One open request shown as a selectable tab.
export type RequestTab = {
  id: string;
  topic: string | null;
  role_domain: string | null;
  level: string | null;
  interview_types: string[] | null;
};

// A match as rendered in the UI (serializable; returned by the server action).
export type UiMatch = {
  id: string;
  name: string | null;
  domain: string | null;
  seniority: string;
  country: string | null;
  reasons: string[];
  rawScore: number;
  normalizedDeterministic: number;
  aiRelevance: number | null;
  finalScore: number;
  confidence: ConfidenceLabel;
  rationale: string | null;
  reliabilityTier: string | null;
  reliabilityCompleted: number | null;
  linkedinUrl: string | null;
  // IK-picked pilot partner (optional: suggestion lists cached before 0029 lack it).
  pilotPartner?: boolean;
  // Cohort ordering + labels (optional: lists cached before 0031 lack them).
  rankGroup?: number;
  sameCohort?: boolean;
  joined?: boolean;
};

// Result of loading one request's matches on demand.
export type LoadResult =
  | {
      ok: true;
      source: "deterministic" | "ai" | "fallback";
      matches: UiMatch[];
      computedAt: string;
    }
  | { ok: false; kind: "not_found" | "error"; message?: string };

// Result of loading one request's lazily-computed suggestion TIERS.
export type TieredResult =
  | {
      ok: true;
      source: "deterministic" | "ai" | "fallback";
      tiers: UiMatch[][]; // tier 0 = top 5, tier 1 = ranks 6–10, tier 2 = 11–15
      computedAt: string;
      canRevealMore: boolean;
      // Already invited to this request and not answered yet: learner id ->
      // invitation id (so a card can show "Invited" + Withdraw after a reload).
      invited: Record<string, string>;
    }
  | { ok: false; kind: "not_found" | "error"; message?: string };
