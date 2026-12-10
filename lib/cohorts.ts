// Pure helpers for peer cohorts (spec 2026-12-11, migration 0031). No server-only
// imports, so node checks, server code and client components can all use it.

export const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
export const JOIN_CODE_LENGTH = 8;
export const JOIN_INTENT_COOKIE = "join_intent";
export const JOIN_INTENT_MAX_AGE = 60 * 60; // 1 hour, in seconds
export const INVITES_PER_DAY = 10;

const CODE_RE = new RegExp(`^[${JOIN_CODE_ALPHABET}]{${JOIN_CODE_LENGTH}}$`);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeJoinCode(raw: string | null | undefined): string | null {
  const c = String(raw ?? "").trim().toUpperCase();
  return CODE_RE.test(c) ? c : null;
}

export function isUuid(v: string | null | undefined): v is string {
  return UUID_RE.test(String(v ?? ""));
}

// randomInt(max) must return an integer in [0, max). Server code passes
// node:crypto's randomInt; checks pass a stub.
export function generateJoinCode(randomInt: (max: number) => number): string {
  let out = "";
  for (let i = 0; i < JOIN_CODE_LENGTH; i++) out += JOIN_CODE_ALPHABET[randomInt(JOIN_CODE_ALPHABET.length)];
  return out;
}

export function buildJoinUrl(appUrl: string, code: string, by?: string | null): string {
  const base = `${appUrl.replace(/\/+$/, "")}/join/${code}`;
  return by && isUuid(by) ? `${base}?by=${by}` : base;
}

// Cookie value carrying a join link through sign-in: "CODE" or "CODE.<uuid>".
export function encodeJoinIntent(code: string, by?: string | null): string {
  return by && isUuid(by) ? `${code}.${by}` : code;
}

export function parseJoinIntent(value: string | null | undefined): { code: string; by: string | null } | null {
  if (!value) return null;
  const [rawCode, rawBy] = decodeURIComponent(value).split(".");
  const code = normalizeJoinCode(rawCode);
  if (!code) return null;
  return { code, by: isUuid(rawBy) ? rawBy.toLowerCase() : null };
}

// Split a free-form list (commas, semicolons, spaces, new lines), lowercase,
// de-duplicate, and separate valid from invalid addresses.
export function parseInviteEmails(text: string): { valid: string[]; invalid: string[] } {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const part of String(text ?? "").split(/[\s,;]+/)) {
    const e = part.trim().toLowerCase();
    if (!e || seen.has(e)) continue;
    seen.add(e);
    (EMAIL_RE.test(e) ? valid : invalid).push(e);
  }
  return { valid, invalid };
}

// Server-side base URL for links in emails and admin pages.
export function appUrl(): string {
  return process.env.APP_URL || "https://ik-peer-mocks.vercel.app";
}
