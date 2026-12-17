"use client";

import { useState } from "react";
import type { TourPicture as Name } from "@/lib/tours";

// Small moving pictures for tour cards: they show what will happen on a page
// that is still empty. Each plays once, in under five seconds, and stays on its
// last frame; "Play again" restarts it. Under "reduce motion" only the last
// frame is shown. Screen readers get one sentence instead.

const SAYS: Record<Name, string> = {
  swap: "You interview your partner for 45 minutes, then you swap roles for 45 more.",
  fit: "A list of people who fit appears, and one is invited.",
  accept: "An invitation arrives. You tap a start time, then Confirm, and the mock is booked.",
  join: "The countdown reaches zero, you press Join, and both of you are on the call.",
  score: "Each skill gets a rating, and a note says what went well.",
  profile: "Your role, level and skills fill in. Then you switch your name off, and peers see “IK Learner” until a mock is booked.",
  post: "You say what you want to practice, tap a day and a part of the day, and post the request.",
};

// When a piece comes in, goes or is tapped (the --d of the CSS in globals.css).
const at = (d: string) => ({ "--d": d }) as React.CSSProperties;

// A small button in a picture. `tap`: when a finger taps it (a ring), and it
// turns blue. `go`: when it fades away.
function Chip({ children, tap, blue = false }: { children: React.ReactNode; tap?: string; blue?: boolean }) {
  return (
    <span
      className={`relative whitespace-nowrap rounded-sm border px-2 py-0.5 text-xs font-medium ${
        blue ? "border-primary bg-primary text-on-primary" : "border-border-strong bg-surface text-foreground"
      } ${tap ? "tour-pick" : ""}`}
      style={tap ? at(tap) : undefined}
    >
      {children}
      {tap && <span className="tour-tap" style={at(tap)} />}
    </span>
  );
}

// Things that sit on top of each other: one goes, the next comes in its place.
const STACK = "grid [&>*]:[grid-area:1/1]";

// The tick of a booked mock or a posted request.
function Tick() {
  return (
    <svg viewBox="0 0 52 52" className="booked-tick h-9 w-9 shrink-0" aria-hidden="true">
      <circle cx="26" cy="26" r="23" />
      <path d="M15 27l8 8 15-17" />
    </svg>
  );
}

function Person({ label, me = false, first, then }: { label: string; me?: boolean; first: string; then: string }) {
  return (
    <span className="grid justify-items-center gap-1.5">
      <span
        className={`grid h-11 w-11 place-content-center rounded-full text-sm font-semibold ${
          me ? "bg-primary text-on-primary" : "bg-primary-soft text-primary"
        }`}
      >
        {label}
      </span>
      {/* The two roles sit on top of each other; half-way one replaces the other. */}
      <span className="grid justify-items-center text-[13px] font-semibold text-foreground [&>*]:[grid-area:1/1]">
        <span className="tour-go" style={{ "--d": "2.1s" } as React.CSSProperties}>{first}</span>
        <span className="tour-come" style={{ "--d": "2.2s" } as React.CSSProperties}>{then}</span>
      </span>
    </span>
  );
}

function Swap() {
  return (
    <>
      <span className="grid grid-cols-[1fr_auto_1fr] items-center justify-items-center gap-2">
        <Person label="You" me first="Interviewer" then="Candidate" />
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="h-6 w-6 text-subtle">
          <path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5" />
        </svg>
        <Person label="DK" first="Candidate" then="Interviewer" />
      </span>
      <span className="block h-[7px] overflow-hidden rounded bg-border">
        <span className="tour-fill block h-full bg-primary" />
      </span>
      <span className="-mt-1 flex justify-between text-xs text-subtle">
        <span>Start</span>
        <span>45 min: swap</span>
        <span>90 min</span>
      </span>
    </>
  );
}

function Match({ initials, name, score, d, invite }: { initials: string; name: string; score: number; d: string; invite?: boolean }) {
  return (
    <span className="tour-come flex items-center gap-2.5 rounded-md border border-border bg-surface px-2.5 py-2" style={at(d)}>
      <span className="grid h-7 w-7 shrink-0 place-content-center rounded-full bg-primary-soft text-[11px] font-semibold text-primary">
        {initials}
      </span>
      <span className="text-[13px] font-semibold text-foreground">{name}</span>
      <span className="ml-auto font-display text-base font-semibold text-primary">{score}</span>
      {invite ? (
        <span className={`${STACK} justify-items-end`}>
          <span className="tour-go" style={at("2.4s")}>
            <Chip tap="2.2s">Invite</Chip>
          </span>
          <span className="tour-come self-center text-xs font-semibold text-success" style={at("2.5s")}>
            Invited ✓
          </span>
        </span>
      ) : (
        <Chip>Invite</Chip>
      )}
    </span>
  );
}

// My Requests: who fits, and one of them invited.
function Fit() {
  return (
    <>
      <Match initials="PS" name="Priya S." score={86} d="0.3s" invite />
      <Match initials="MR" name="Marco R." score={78} d="0.65s" />
    </>
  );
}

// My Mocks, invitations: pick a start, confirm, booked.
function Accept() {
  return (
    <span className={STACK}>
      <span className="tour-go grid gap-2" style={at("3.1s")}>
        <span className="text-[13px] font-semibold text-foreground">Daniel K. invited you to practice</span>
        <span className="flex flex-wrap gap-1.5">
          <Chip>6:00 PM</Chip>
          <Chip tap="1.1s">6:30 PM</Chip>
          <Chip>7:00 PM</Chip>
        </span>
        <span className="flex">
          <Chip tap="2.5s">Confirm</Chip>
        </span>
      </span>
      <span className="tour-come flex items-center gap-3 self-center" style={at("3.2s")}>
        <Tick />
        <span className="text-[13px] font-semibold text-foreground">Booked for 6:30 PM</span>
      </span>
    </span>
  );
}

// My Mocks, booked: the countdown runs out, Join, and both are on the call.
function Join() {
  return (
    <span className={STACK}>
      <span className="tour-go flex items-center justify-between gap-3 self-center" style={at("2.4s")}>
        <span className="font-display text-3xl font-semibold text-foreground">0:05</span>
        <Chip tap="2s" blue>
          Join Google Meet
        </Chip>
      </span>
      <span className="tour-come grid grid-cols-2 gap-2" style={at("2.5s")}>
        {["You", "Daniel K."].map((who) => (
          <span key={who} className="grid h-16 place-content-center rounded-md bg-sidebar font-display text-[15px] font-semibold text-white">
            {who}
          </span>
        ))}
      </span>
    </span>
  );
}

// My Mocks, past: a scorecard filling in.
function Score() {
  const skills: [string, number, string][] = [
    ["Problem solving", 4, "0.3s"],
    ["System design", 5, "0.8s"],
    ["Communication", 4, "1.3s"],
  ];
  return (
    <>
      {skills.map(([skill, n, d]) => (
        <span key={skill} className="grid grid-cols-[104px_1fr_28px] items-center gap-2 text-[13px] text-foreground">
          <span>{skill}</span>
          <span className="block h-[7px] overflow-hidden rounded bg-border">
            <span className="tour-bar block h-full bg-primary" style={{ ...at(d), width: `${n * 20}%` }} />
          </span>
          <span className="text-right font-display font-semibold">{n}/5</span>
        </span>
      ))}
      <span className="tour-come block text-[13px] text-foreground" style={at("2.2s")}>
        <span className="font-semibold">Went well:</span> clear trade-offs, said them out loud.
      </span>
    </>
  );
}

// Help, step 1: a profile filling in, then the name switched off.
function Field({ label, d, children }: { label: string; d: string; children: React.ReactNode }) {
  return (
    <span className="tour-come grid grid-cols-[52px_1fr] items-center gap-2 text-[13px]" style={at(d)}>
      <span className="text-subtle">{label}</span>
      {children}
    </span>
  );
}
function Switch({ on }: { on: boolean }) {
  return (
    <span className={`relative block h-5 w-9 rounded-full ${on ? "bg-primary" : "bg-border-strong"}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white ${on ? "left-[18px]" : "left-0.5"}`} />
    </span>
  );
}
function Profile() {
  return (
    <>
      <Field label="Role" d="0.3s">
        <span className="font-semibold text-foreground">Backend Engineering</span>
      </Field>
      <Field label="Level" d="0.7s">
        <span className="font-semibold text-foreground">Senior</span>
      </Field>
      <Field label="Skills" d="1.1s">
        <span className="flex flex-wrap gap-1.5">
          <Chip>Python</Chip>
          <span className="tour-come" style={at("1.4s")}>
            <Chip>System design</Chip>
          </span>
        </span>
      </Field>
      <span className="tour-come flex items-center justify-between gap-3 border-t border-border pt-2.5 text-[13px] text-foreground" style={at("1.9s")}>
        <span className={STACK}>
          <span className="tour-go" style={at("2.9s")}>
            Peers see <span className="font-semibold">Sam A.</span>
          </span>
          <span className="tour-come" style={at("3s")}>
            Peers see <span className="font-semibold">IK Learner</span>
          </span>
        </span>
        <span className={`${STACK} relative`}>
          <span className="tour-go" style={at("2.9s")}>
            <Switch on />
          </span>
          <span className="tour-come" style={at("3s")}>
            <Switch on={false} />
          </span>
          <span className="tour-tap" style={at("2.6s")} />
        </span>
      </span>
    </>
  );
}

// Help, step 2: a request put together and posted.
function Post() {
  return (
    <span className={STACK}>
      <span className="tour-go grid gap-2" style={at("3.2s")}>
        <span className="tour-come rounded-sm border border-border-strong bg-surface px-2.5 py-1.5 text-[13px] text-foreground" style={at("0.3s")}>
          Design a news feed
        </span>
        <span className="flex flex-wrap gap-1.5">
          <Chip>Fri 18</Chip>
          <Chip tap="1.1s">Sat 19</Chip>
          <Chip>Sun 20</Chip>
          <Chip tap="1.8s">Evening</Chip>
        </span>
        <span className="tour-come text-xs font-medium text-muted" style={at("2.2s")}>
          Sat, Dec 19 · 5:00 – 9:00 PM
        </span>
        <span className="flex">
          <Chip tap="2.8s">Post request</Chip>
        </span>
      </span>
      <span className="tour-come flex items-center gap-3 self-center" style={at("3.3s")}>
        <Tick />
        <span className="text-[13px] font-semibold text-foreground">Posted. People who fit come next.</span>
      </span>
    </span>
  );
}

export function TourPicture({ name }: { name: Name }) {
  // A new key draws the picture afresh, which plays it from the start.
  const [round, setRound] = useState(0);
  return (
    <div className="grid gap-1">
      <div role="img" aria-label={SAYS[name]} className="rounded-md bg-surface-muted p-3.5">
        <div key={round} aria-hidden="true" className="grid gap-2.5">
          {name === "swap" && <Swap />}
          {name === "fit" && <Fit />}
          {name === "accept" && <Accept />}
          {name === "join" && <Join />}
          {name === "score" && <Score />}
          {name === "profile" && <Profile />}
          {name === "post" && <Post />}
        </div>
      </div>
      <button
        key={`again-${round}`}
        type="button"
        onClick={() => setRound((r) => r + 1)}
        className="tour-again justify-self-end rounded-sm text-xs font-semibold text-subtle hover:text-foreground hover:underline motion-reduce:hidden"
      >
        Play again
      </button>
    </div>
  );
}
