// Reusable, SERVER-ONLY email sender via the Gmail API (Mail project's OAuth
// refresh token). Calls the REST API directly with fetch (no extra dependency).
//
// Env vars (server-side only; never NEXT_PUBLIC):
//   GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN, GMAIL_SENDER
//   EMAIL_REDIRECT_TO  — optional TEST-MODE override (route all mail to one addr)
//
// sendEmail NEVER throws: on any failure it logs and returns { ok: false }.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
const TIMEOUT_MS = 8000;

export type SendResult = { ok: boolean; error?: string };

function b64(s: string): string {
  return Buffer.from(s, "utf8").toString("base64");
}
function b64url(s: string): string {
  return Buffer.from(s, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function getAccessToken(): Promise<string> {
  const body = new URLSearchParams({
    client_id: process.env.GMAIL_CLIENT_ID ?? "",
    client_secret: process.env.GMAIL_CLIENT_SECRET ?? "",
    refresh_token: process.env.GMAIL_REFRESH_TOKEN ?? "",
    grant_type: "refresh_token",
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`token ${res.status}: ${await res.text()}`);
    const json = (await res.json()) as { access_token?: string };
    if (!json.access_token) throw new Error("no access_token in token response");
    return json.access_token;
  } finally {
    clearTimeout(timer);
  }
}

export async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<SendResult> {
  try {
    const sender = process.env.GMAIL_SENDER;
    if (
      !sender ||
      !process.env.GMAIL_CLIENT_ID ||
      !process.env.GMAIL_CLIENT_SECRET ||
      !process.env.GMAIL_REFRESH_TOKEN
    ) {
      console.error(`[email] missing Gmail env vars; skipping send to ${to}`);
      return { ok: false, error: "missing_env" };
    }

    // Test-mode routing: send everything to EMAIL_REDIRECT_TO, noting the real to.
    const redirect = process.env.EMAIL_REDIRECT_TO?.trim();
    let actualTo = to;
    let finalHtml = html;
    let finalText = text;
    if (redirect) {
      actualTo = redirect;
      const note = `[TEST MODE] Intended recipient: ${to}`;
      finalHtml = `<p style="background:#fffbeb;color:#92400e;padding:8px 12px;border-radius:6px;font-family:Arial,sans-serif;font-size:13px;">${note}</p>${html}`;
      finalText = `${note}\n\n${text}`;
    }

    const token = await getAccessToken();

    const boundary = "ikpm_boundary_8c1f9a2b";
    const mime = [
      `To: ${actualTo}`,
      `From: ${sender}`,
      `Subject: =?UTF-8?B?${b64(subject)}?=`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${boundary}"`,
      "",
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      b64(finalText),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      "Content-Transfer-Encoding: base64",
      "",
      b64(finalHtml),
      `--${boundary}--`,
      "",
    ].join("\r\n");

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(SEND_URL, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ raw: b64url(mime) }),
        signal: ctrl.signal,
      });
      if (!res.ok) throw new Error(`send ${res.status}: ${await res.text()}`);
      console.log(
        `[email] sent "${subject}" to ${actualTo}${redirect ? ` (redirected from ${to})` : ""}`,
      );
      return { ok: true };
    } finally {
      clearTimeout(timer);
    }
  } catch (err) {
    console.error("[email] send failed:", err instanceof Error ? err.message : err);
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}
