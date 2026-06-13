// Simple, email-safe HTML+text templates (inline styles). Loosely on-brand.

const BRAND = "#0e7490";

export type Email = { subject: string; html: string; text: string };

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layout(bodyHtml: string): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#0f172a;line-height:1.5;">
  <h1 style="font-size:18px;color:#0f172a;margin:0 0 16px;">IK Peer Mocks</h1>
  ${bodyHtml}
  <p style="font-size:12px;color:#64748b;margin-top:28px;border-top:1px solid #e2e8f0;padding-top:12px;">You're receiving this because you use IK Peer Mocks.</p>
</div>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:20px 0;"><a href="${esc(href)}" style="background:${BRAND};color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block;font-size:14px;">${esc(label)}</a></p>`;
}

export function invitationReceived(p: {
  inviterName: string;
  topic: string | null;
  appUrl: string;
}): Email {
  const subject = `${p.inviterName} invited you to a mock interview`;
  const topicLine = p.topic ? ` to practice “${p.topic}”` : "";
  const html = layout(
    `<p>Hi,</p>
     <p><strong>${esc(p.inviterName)}</strong> invited you to a mock interview${esc(topicLine)}.</p>
     <p>Open your invitations to pick a time and confirm.</p>
     ${button(`${p.appUrl}/invitations`, "View invitation")}`,
  );
  const text = `${p.inviterName} invited you to a mock interview${topicLine}.

Open your invitations to pick a time and confirm:
${p.appUrl}/invitations`;
  return { subject, html, text };
}

export function invitationAccepted(p: {
  partnerName: string;
  topic: string | null;
  timeText: string;
  appUrl: string;
}): Email {
  const subject = `${p.partnerName} confirmed your mock interview`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const html = layout(
    `<p>Good news —</p>
     <p><strong>${esc(p.partnerName)}</strong> confirmed your mock interview${esc(topicLine)}.</p>
     <p style="margin:8px 0;"><strong>When:</strong> ${esc(p.timeText)}</p>
     ${button(`${p.appUrl}/sessions`, "View your sessions")}`,
  );
  const text = `${p.partnerName} confirmed your mock interview${topicLine}.

When: ${p.timeText}

View your sessions:
${p.appUrl}/sessions`;
  return { subject, html, text };
}

export function sessionCancelled(p: {
  cancellerName: string;
  topic: string | null;
  timeText: string;
  reason: string;
  appUrl: string;
}): Email {
  const subject = `Your mock interview was cancelled`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const html = layout(
    `<p>Heads up —</p>
     <p><strong>${esc(p.cancellerName)}</strong> cancelled your mock interview${esc(topicLine)}.</p>
     <p style="margin:8px 0;"><strong>Original time:</strong> ${esc(p.timeText)}</p>
     <p style="margin:8px 0;"><strong>Reason:</strong> ${esc(p.reason)}</p>
     <p>The time slot has been freed, so it can be booked again.</p>
     ${button(`${p.appUrl}/sessions`, "View your sessions")}`,
  );
  const text = `${p.cancellerName} cancelled your mock interview${topicLine}.

Original time: ${p.timeText}
Reason: ${p.reason}

The time slot has been freed, so it can be booked again.

View your sessions:
${p.appUrl}/sessions`;
  return { subject, html, text };
}
