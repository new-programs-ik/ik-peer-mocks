// Simple, email-safe HTML+text templates (inline styles). Loosely on-brand.

// Same blue as the app's primary buttons (white text on it passes AA contrast).
const BRAND = "#1A6FD1";

export type Email = { subject: string; html: string; text: string };

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function layout(
  bodyHtml: string,
  footer = "You're receiving this because you use IK Peer Mocks.",
): string {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;color:#0f172a;line-height:1.5;">
  <h1 style="font-size:18px;color:#0f172a;margin:0 0 16px;">IK Peer Mocks</h1>
  ${bodyHtml}
  <p style="font-size:12px;color:#64748b;margin-top:28px;border-top:1px solid #e2e8f0;padding-top:12px;">${esc(footer)}</p>
</div>`;
}

function button(href: string, label: string): string {
  return `<p style="margin:20px 0;"><a href="${esc(href)}" style="background:${BRAND};color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;display:inline-block;font-size:14px;">${esc(label)}</a></p>`;
}

export function invitationReceived(p: {
  inviterName: string;
  topic: string | null;
  appUrl: string;
  // The invitee has a profile (imported from IK onboarding) but has never
  // signed in: say what this is, how to get in and how to opt out.
  neverJoined?: boolean;
}): Email {
  const topicLine = p.topic ? ` to practice “${p.topic}”` : "";
  if (p.neverJoined) {
    const subject = `${p.inviterName} invited you to a mock interview on IK Peer Mocks`;
    const what =
      "IK Peer Mocks is Interview Kickstart's tool for learners and alumni to practice interviews with each other: 90-minute mock interviews over Google Meet. It is in a pilot, and you already have a profile there, created from your IK onboarding details.";
    const how = "To see the invitation, sign in with this email address and pick a time that suits you.";
    const out =
      "Not interested? You can ignore this email. If you would rather not get invitations like this, reply to this email and we will take you off the list.";
    const html = layout(
      `<p>Hi,</p>
     <p><strong>${esc(p.inviterName)}</strong> invited you to a mock interview${esc(topicLine)}.</p>
     <p>${esc(what)}</p>
     <p>${esc(how)}</p>
     ${button(`${p.appUrl}/invitations`, "View invitation")}
     <p style="font-size:13px;color:#475569;">${esc(out)}</p>`,
      "You're receiving this because you're an Interview Kickstart learner or alum and an IK Peer Mocks member invited you.",
    );
    const text = `${p.inviterName} invited you to a mock interview${topicLine}.

${what}

${how}
${p.appUrl}/invitations

${out}`;
    return { subject, html, text };
  }
  const subject = `${p.inviterName} invited you to a mock interview`;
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
     ${button(`${p.appUrl}/sessions`, "View your mocks")}`,
  );
  const text = `${p.partnerName} confirmed your mock interview${topicLine}.

When: ${p.timeText}

View your mocks:
${p.appUrl}/sessions`;
  return { subject, html, text };
}

export function handraiseReceived(p: {
  volunteerName: string;
  topic: string | null;
  timeText: string;
  appUrl: string;
}): Email {
  const subject = `${p.volunteerName} wants to practice with you`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const html = layout(
    `<p>Hi,</p>
     <p><strong>${esc(p.volunteerName)}</strong> raised a hand on your mock-interview request${esc(topicLine)} and proposed a time:</p>
     <p style="margin:8px 0;"><strong>Proposed:</strong> ${esc(p.timeText)}</p>
     <p>Open your invitations to confirm that time or decline.</p>
     ${button(`${p.appUrl}/invitations`, "Review the request")}`,
  );
  const text = `${p.volunteerName} raised a hand on your mock-interview request${topicLine} and proposed: ${p.timeText}.

Confirm or decline:
${p.appUrl}/invitations`;
  return { subject, html, text };
}

export function handraiseDeclined(p: { topic: string | null; appUrl: string }): Email {
  const subject = `Your raised hand wasn't booked this time`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const html = layout(
    `<p>Hi,</p>
     <p>The person who posted the request didn't book your raised hand${esc(topicLine)} this time. You can browse other open requests and raise a hand elsewhere.</p>
     ${button(`${p.appUrl}/board`, "Browse open requests")}`,
  );
  const text = `The person who posted the request didn't book your raised hand${topicLine} this time. Browse other open requests:
${p.appUrl}/board`;
  return { subject, html, text };
}

export function requestUpdated(p: {
  variant: "notify" | "reconfirm";
  requesterName: string;
  topic: string | null;
  appUrl: string;
}): Email {
  const topicLine = p.topic ? ` “${p.topic}”` : "";
  if (p.variant === "reconfirm") {
    const subject = `Action needed: times changed for your mock interview`;
    const html = layout(
      `<p>Hi,</p>
       <p><strong>${esc(p.requesterName)}</strong> changed the times for the mock-interview request${esc(topicLine)}.</p>
       <p>If you had a mock booked, it now needs to be <strong>reconfirmed</strong>: open the app to pick one of the new times, or decline. If you had an invitation waiting, it was withdrawn.</p>
       ${button(`${p.appUrl}/sessions`, "Reconfirm your mock")}`,
    );
    const text = `${p.requesterName} changed the times for the mock-interview request${topicLine}.

If you had a mock booked, it now needs to be reconfirmed: pick one of the new times, or decline. If you had an invitation waiting, it was withdrawn.

Reconfirm here:
${p.appUrl}/sessions`;
    return { subject, html, text };
  }
  const subject = `A mock-interview request you're involved in was updated`;
  const html = layout(
    `<p>Hi,</p>
     <p><strong>${esc(p.requesterName)}</strong> updated the details of the mock-interview request${esc(topicLine)} (the times did not change).</p>
     <p>Your invitation or booking still stands. If the change means it no longer works for you, you can cancel from the app.</p>
     ${button(`${p.appUrl}/sessions`, "Open IK Peer Mocks")}`,
  );
  const text = `${p.requesterName} updated the details of the mock-interview request${topicLine} (the times did not change).

Your invitation or booking still stands. If it no longer works for you, you can cancel from the app:
${p.appUrl}/sessions`;
  return { subject, html, text };
}

export function rescheduleProposed(p: {
  proposerName: string;
  topic: string | null;
  timeText: string;
  appUrl: string;
  sessionId: string;
}): Email {
  const subject = `${p.proposerName} proposed a new time for your mock interview`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const html = layout(
    `<p>Hi,</p>
     <p><strong>${esc(p.proposerName)}</strong> proposed a new time for your mock interview${esc(topicLine)}:</p>
     <p style="margin:8px 0;"><strong>Proposed:</strong> ${esc(p.timeText)}</p>
     <p>Your mock stays at its current time until you confirm. Open the mock to confirm the new time or keep the current one.</p>
     ${button(`${p.appUrl}/sessions/${p.sessionId}`, "Review the new time")}`,
  );
  const text = `${p.proposerName} proposed a new time for your mock interview${topicLine}: ${p.timeText}.

Your mock stays at its current time until you confirm. Confirm the new time or keep the current one:
${p.appUrl}/sessions/${p.sessionId}`;
  return { subject, html, text };
}

export function rescheduleConfirmed(p: {
  topic: string | null;
  timeText: string;
  appUrl: string;
  sessionId: string;
}): Email {
  const subject = `Your mock interview has a new time`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const html = layout(
    `<p>Hi,</p>
     <p>Your mock interview${esc(topicLine)} has moved to:</p>
     <p style="margin:8px 0;"><strong>${esc(p.timeText)}</strong></p>
     <p>The calendar invite has been updated.</p>
     ${button(`${p.appUrl}/sessions/${p.sessionId}`, "View your mock")}`,
  );
  const text = `Your mock interview${topicLine} has moved to: ${p.timeText}. The calendar invite was updated.

${p.appUrl}/sessions/${p.sessionId}`;
  return { subject, html, text };
}

export function feedbackReceived(p: {
  reviewerName: string;
  topic: string | null;
  rating: number;
  body: string;
  appUrl: string;
  sessionId: string;
}): Email {
  const subject = `You received a scorecard from your mock interview`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const stars = "★".repeat(p.rating) + "☆".repeat(5 - p.rating);
  // Preserve the reviewer's / polished line breaks in HTML.
  const bodyHtml = esc(p.body).replace(/\n/g, "<br/>");
  const html = layout(
    `<p>Hi,</p>
     <p><strong>${esc(p.reviewerName)}</strong> left you a scorecard from your mock interview${esc(topicLine)}.</p>
     <p style="margin:8px 0;"><strong>Rating:</strong> ${stars} (${p.rating}/5)</p>
     <p style="margin:12px 0;white-space:pre-line;">${bodyHtml}</p>
     ${button(`${p.appUrl}/sessions/${p.sessionId}`, "View scorecard")}`,
  );
  const text = `${p.reviewerName} left you a scorecard from your mock interview${topicLine}.

Rating: ${p.rating}/5

${p.body}

View it here:
${p.appUrl}/sessions/${p.sessionId}`;
  return { subject, html, text };
}

export function sessionCancelled(p: {
  cancellerName: string;
  topic: string | null;
  timeText: string;
  reason: string;
  appUrl: string;
  // Closing line. Omitted (undefined) → the generic "free time is open again" line (admin /
  // leave-the-platform callers); null → no closing line; string → that line.
  note?: string | null;
}): Email {
  const subject = `Your mock interview was cancelled`;
  const topicLine = p.topic ? ` (“${p.topic}”)` : "";
  const note = p.note === undefined ? "That free time is open again, so someone else can book it." : p.note;
  const html = layout(
    `<p>Heads up —</p>
     <p><strong>${esc(p.cancellerName)}</strong> cancelled your mock interview${esc(topicLine)}.</p>
     <p style="margin:8px 0;"><strong>Original time:</strong> ${esc(p.timeText)}</p>
     <p style="margin:8px 0;"><strong>Reason:</strong> ${esc(p.reason)}</p>
     ${note ? `<p>${esc(note)}</p>` : ""}
     ${button(`${p.appUrl}/sessions`, "View your mocks")}`,
  );
  const text = `${p.cancellerName} cancelled your mock interview${topicLine}.

Original time: ${p.timeText}
Reason: ${p.reason}
${note ? `\n${note}\n` : ""}
View your mocks:
${p.appUrl}/sessions`;
  return { subject, html, text };
}

// Member invites a classmate to their peer cohort (fixed text — no member-written
// content, so nothing to moderate). Different footer: the recipient may not use
// the app yet.
export function cohortInvite(p: { inviterName: string; cohortName: string; joinUrl: string }): Email {
  const subject = `${p.inviterName} invited you to practice mock interviews`;
  const html = layout(
    `<p>Hi,</p>
     <p><strong>${esc(p.inviterName)}</strong> invited you to join <strong>${esc(p.cohortName)}</strong> on IK Peer Mocks — 90-minute mock interviews with Interview Kickstart peers, matched to your role and time zone.</p>
     ${button(p.joinUrl, `Join ${p.cohortName}`)}
     <p style="font-size:13px;color:#475569;">If you weren't expecting this, you can ignore it.</p>`,
    "You're receiving this because an IK Peer Mocks member entered your email address.",
  );
  const text = `${p.inviterName} invited you to join ${p.cohortName} on IK Peer Mocks — 90-minute mock interviews with Interview Kickstart peers, matched to your role and time zone.

Join: ${p.joinUrl}

If you weren't expecting this, you can ignore it.`;
  return { subject, html, text };
}

// "Send feedback" alert to the IK team (the support inbox). Their words are
// escaped and kept as written. Who sent it is on Admin → Feedback; the email
// carries a name and address only when they said the team may contact them.
export function productFeedbackAlert(p: {
  // The types they ticked, named together ("An idea, Something's wrong").
  kindsLabel: string;
  rating: number;
  pageLabel: string;
  page: string | null;
  message: string;
  contact: { name: string; email: string } | null;
  isTest: boolean;
  adminUrl: string;
}): Email {
  const subject = `${p.isTest ? "[Test account] " : ""}Feedback: ${p.kindsLabel} · ${p.rating}/5 · ${p.pageLabel}`;
  const where = p.page ? `${p.pageLabel} (${p.page})` : p.pageLabel;
  const who = p.contact
    ? `OK to contact them: ${p.contact.name}, ${p.contact.email}`
    : "They didn't ask to be contacted. Who sent it is on the admin page.";
  const html = layout(
    `<p><strong>${esc(p.kindsLabel)}</strong> · rated ${p.rating}/5 · sent from ${esc(where)}${p.isTest ? " · <strong>test account</strong>" : ""}</p>
     <div style="margin:16px 0;padding:12px 14px;border-left:3px solid ${BRAND};background:#f8fafc;white-space:normal;">${esc(p.message).replace(/\n/g, "<br>")}</div>
     <p style="font-size:14px;">${esc(who)}</p>
     ${button(p.adminUrl, "Open Admin → Feedback")}`,
    "Sent to the IK team when a member uses Send feedback in IK Peer Mocks.",
  );
  const text = `${p.kindsLabel} · rated ${p.rating}/5 · sent from ${where}${p.isTest ? " · test account" : ""}

${p.message}

${who}

All feedback: ${p.adminUrl}`;
  return { subject, html, text };
}
