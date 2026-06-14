// User-facing copy for moderation outcomes. Kept in its own module (no server
// imports) so client components can use it without pulling in the agent.

export const BLOCKED_MESSAGE =
  "This couldn't be posted because it may violate our community guidelines. Please rephrase and try again.";

export const NOTE_REMOVED_MESSAGE =
  "Your note was removed for inappropriate content, but the action went through.";
