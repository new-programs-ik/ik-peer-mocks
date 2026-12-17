// The "Your first mock" checklist on Home: which steps are done, which one is
// next, and what it says to do. Pure (no imports), so every situation can be
// checked: scripts/checks/first-mock.check.mts.
//
// Only what is true right now counts. A request that expired or a mock that was
// cancelled un-ticks its step, so the list always names the real next step.

export type FirstMockFacts = {
  agreed: boolean; // the rules are agreed to, and how to take part is chosen
  openRequests: number; // my requests that are open and not expired
  staleRequests: number; // of those, how many have no free time anyone can still book
  staleRequestId: string | null; // one of them, to add new times to
  invitesSent: number; // my invitations still waiting for an answer
  handsRaised: number; // hands I raised, still waiting for an answer
  invitedBy: (string | null)[]; // who invited me and waits for my answer
  handsFrom: (string | null)[]; // who raised a hand on my request and waits
  toReconfirm: number; // my mocks that need a new time
  next: { id: string; who: string | null; when: string } | null; // my next booked mock
  owed: { id: string; who: string | null } | null; // a finished mock without my scorecard
  finished: number; // finished mocks with my scorecard
};

// "Hide" (and "Got it" once it is finished) puts the list away on this device.
// The cookie holds a piece of the learner id, so it only counts for the person
// who pressed it.
export const LIST_OFF_COOKIE = "first_mock_off";
export const LIST_OFF_MAX_AGE = 60 * 60 * 24 * 365; // one year

export type FirstMockAction = { label: string; href: string; main?: boolean };
export type FirstMockStep = {
  key: "profile" | "part" | "partner" | "book" | "finish";
  title: string;
  state: "done" | "now" | "later";
  // Only the next step says what to do.
  body?: string;
  actions?: FirstMockAction[];
};
export type FirstMock = {
  steps: FirstMockStep[];
  done: number;
  finished: boolean;
  // The waiting thing the next step already names. Home leaves exactly this out
  // of its "Needs you" list; everything else that waits stays listed there.
  covers: "answers" | "reconfirm" | "scorecard" | null;
};

type Todo = { body: string; actions: FirstMockAction[]; covers?: FirstMock["covers"] };

const BROWSE: FirstMockAction = { label: "Browse requests", href: "/browse" };
const SUGGESTIONS: FirstMockAction = { label: "See who fits", href: "/requests" };

function bookTodo(f: FirstMockFacts): Todo {
  const waiting = f.invitedBy.length + f.handsFrom.length;
  if (waiting > 0) {
    const body =
      waiting > 1
        ? `${waiting} people are waiting for your answer.`
        : f.invitedBy.length === 1
          ? `${f.invitedBy[0] ?? "A peer"} invited you. Pick a start time and confirm.`
          : `${f.handsFrom[0] ?? "A peer"} raised a hand on your request. Confirm the time they proposed.`;
    const answer: FirstMockAction = { label: "Answer", href: "/mocks?tab=invitations", main: true };
    return { body, actions: f.openRequests > 0 ? [answer, SUGGESTIONS] : [answer], covers: "answers" };
  }
  if (f.toReconfirm > 0) {
    return {
      body: "A time changed. Pick a new one to keep your mock.",
      actions: [{ label: "Pick a new time", href: "/mocks?tab=upcoming", main: true }],
      covers: "reconfirm",
    };
  }
  if (f.openRequests > 0) {
    if (f.staleRequests >= f.openRequests) {
      return {
        body: "Your free times have all passed, so nobody can book you. Add new ones.",
        actions: [
          {
            label: "Add new times",
            href: f.staleRequestId ? `/request/${f.staleRequestId}/edit` : "/requests",
            main: true,
          },
        ],
      };
    }
    return {
      body:
        f.invitesSent > 0
          ? "Waiting for a reply. Inviting a few more people helps."
          : "Invite a few people from your suggestions. Whoever accepts first is booked.",
      actions: [{ ...SUGGESTIONS, main: true }],
    };
  }
  return {
    body: "Waiting for an answer to your raised hand. You can raise a hand on other requests too.",
    actions: [{ ...BROWSE, main: true }],
  };
}

function finishTodo(f: FirstMockFacts): Todo {
  if (f.owed) {
    return {
      body: `Tell ${f.owed.who ?? "your partner"} how it went while it's fresh.`,
      actions: [{ label: "Write the scorecard", href: `/sessions/${f.owed.id}`, main: true }],
      covers: "scorecard",
    };
  }
  return {
    // The time ends the sentence, not the name: some names end in an initial.
    body: `With ${f.next?.who ?? "your partner"} on ${f.next?.when ?? ""}. Join from the mock's page.`,
    actions: [{ label: "Open the mock", href: `/sessions/${f.next?.id ?? ""}`, main: true }],
  };
}

export function firstMock(f: FirstMockFacts): FirstMock {
  const finished = f.finished > 0;
  const booked = finished || f.next !== null || f.owed !== null;
  const waiting = f.invitedBy.length + f.handsFrom.length > 0 || f.handsRaised > 0 || f.toReconfirm > 0;
  const partner = booked || waiting || f.openRequests > 0;

  const plan: { key: FirstMockStep["key"]; title: string; done: boolean; todo: () => Todo }[] = [
    {
      key: "profile",
      title: "Set up your profile",
      done: true, // Home is only reachable once the profile is saved
      todo: () => ({ body: "", actions: [] }),
    },
    {
      key: "part",
      title: "Choose how you take part",
      done: f.agreed || finished,
      todo: () => ({
        body: "With your name, or anonymously until a mock is booked.",
        actions: [{ label: "Review and choose", href: "/consent", main: true }],
      }),
    },
    {
      key: "partner",
      title: "Find a partner",
      done: partner,
      todo: () => ({
        body: "Post a request, or raise a hand on someone else's.",
        actions: [{ label: "Post a request", href: "/request/new", main: true }, BROWSE],
      }),
    },
    { key: "book", title: "Book a time", done: booked, todo: () => bookTodo(f) },
    { key: "finish", title: "Do the mock and swap scorecards", done: finished, todo: () => finishTodo(f) },
  ];

  const nextIndex = plan.findIndex((p) => !p.done);
  const todo = nextIndex === -1 ? null : plan[nextIndex].todo();
  const steps = plan.map((p, i): FirstMockStep => {
    if (p.done) return { key: p.key, title: p.title, state: "done" };
    if (i !== nextIndex || !todo) return { key: p.key, title: p.title, state: "later" };
    return { key: p.key, title: p.title, state: "now", body: todo.body, actions: todo.actions };
  });
  return { steps, done: plan.filter((p) => p.done).length, finished, covers: todo?.covers ?? null };
}
