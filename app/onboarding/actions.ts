"use server";

import { after } from "next/server";
import { createClient } from "@/utils/supabase/server";
import { refreshProfileSummary } from "@/lib/profile-summary";
import { retireDuplicateProfiles } from "@/lib/duplicate-profiles";
import { PILOT_COUNTRIES, isTimezoneConsistent } from "../request/timezone";
import { normalizeLinkedIn } from "./linkedin";
import { isValidDomain, canonicalOrOther, toCanonicalDomain } from "@/lib/domains";
import { needsCodingLanguage } from "./options";

export type SaveProfileInput = {
  full_name: string;
  country: string;
  timezone: string;
  linkedin_url: string;
  primary_language: string;
  language_skill: number | null;
  total_experience_years: number | null;
  primary_domain: string;
  primary_domain_years: number | null;
  secondary_domain: string | null;
  role_domain: string | null;
  wants_switch: boolean;
  target_domain: string | null;
  recent_company: string | null;
  recent_title: string | null;
  recent_level: string | null;
  target_companies: string[] | null;
  tech_stack: string[] | null;
  education: string | null;
};

export type SaveProfileResult = { ok: true } | { ok: false; field?: string; message: string };

// Saves the onboarding / profile-edit form. Runs the AUTHORITATIVE validation
// server-side (country must be a pilot country, timezone must be consistent with
// it, LinkedIn must be a valid profile URL, required fields present), then
// updates the caller's OWN learner row (own-row RLS). status='active' marks the
// profile confirmed (engagement marker — does NOT change matchability).
export async function saveProfile(input: SaveProfileInput): Promise<SaveProfileResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Please sign in again." };

  const { data: me } = await supabase.from("learner").select("id").limit(1);
  const id = me?.[0]?.id as string | undefined;
  if (!id) return { ok: false, message: "We couldn't find your profile. Please reload." };

  const name = (input.full_name ?? "").trim();
  if (!name) return { ok: false, field: "full_name", message: "Full name is required." };

  if (!(PILOT_COUNTRIES as readonly string[]).includes(input.country)) {
    return { ok: false, field: "country", message: "Please choose your country." };
  }
  if (!isTimezoneConsistent(input.country, input.timezone)) {
    return {
      ok: false,
      field: "timezone",
      message: "Please choose a time zone that matches your country.",
    };
  }

  const li = normalizeLinkedIn(input.linkedin_url);
  if (!li.ok) {
    return {
      ok: false,
      field: "linkedin_url",
      message: "Please add your LinkedIn profile URL to continue (e.g. linkedin.com/in/your-name).",
    };
  }

  if (!input.primary_domain) {
    return { ok: false, field: "primary_domain", message: "Please choose a primary domain." };
  }
  // Domains must be canonical (lib/domains). The form sends canonical values;
  // coerce defensively so a stale/legacy value can't be stored.
  const primaryDomain = isValidDomain(input.primary_domain)
    ? input.primary_domain
    : canonicalOrOther(input.primary_domain);
  // A coding language is required except for roles whose interviews usually
  // don't involve coding (PM, TPM, EM, data/business analysis).
  const language = (input.primary_language ?? "").trim();
  if (!language && needsCodingLanguage(primaryDomain)) {
    return { ok: false, field: "primary_language", message: "Please choose your primary coding language." };
  }
  const secondaryDomain = toCanonicalDomain(input.secondary_domain);
  const roleDomain = toCanonicalDomain(input.role_domain);
  const targetDomain = toCanonicalDomain(input.target_domain);

  const patch = {
    full_name: name,
    country: input.country,
    timezone: input.timezone,
    linkedin_url: li.value,
    primary_language: language || null,
    language_skill: input.language_skill,
    total_experience_years: input.total_experience_years,
    primary_domain: primaryDomain,
    primary_domain_years: input.primary_domain_years,
    secondary_domain: secondaryDomain,
    role_domain: roleDomain,
    wants_switch: input.wants_switch,
    target_domain: targetDomain,
    recent_company: input.recent_company,
    recent_title: input.recent_title,
    recent_level: input.recent_level,
    target_companies: input.target_companies,
    tech_stack: input.tech_stack,
    education: input.education,
    status: "active",
  };

  const { error } = await supabase.from("learner").update(patch).eq("id", id);
  if (error) {
    // The database's own message is for the logs, not the learner.
    console.error("[action] save_profile failed:", error.message);
    return { ok: false, message: "We couldn't save your profile. Please try again." };
  }

  // After the response is sent (the save never waits on these, and neither can
  // make it fail): hide any leftover imported copy of this person, then write
  // their AI profile summary from what they just saved.
  after(async () => {
    await retireDuplicateProfiles(id, li.value);
    await refreshProfileSummary(id);
  });
  return { ok: true };
}
