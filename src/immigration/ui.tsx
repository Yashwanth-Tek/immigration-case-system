/** Small pieces the screens share: badges, the stage bar, dates (always MM/DD/YYYY), money. */
import { Check } from "lucide-react";
import { type ReactNode, useCallback, useSyncExternalStore } from "react";

import type { Case } from "./data";
import { plural } from "./format";
import type { Deadline, Waiting } from "./rules";
import { SIDE_STATES, STAGE_ORDER, STAGES, type Tone, WAITER_LABEL } from "./workflow";

const pad = (n: number) => String(n).padStart(2, "0");

/** MM/DD/YYYY for a YYYY-MM-DD date or a YYYY-MM-DDTHH:mm timestamp. Other values (like "D/S") show as they are. */
export function day(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? `${m[2]}/${m[3]}/${m[1]}` : value || "—";
}

/** A date typed as MM/DD/YYYY: digits only, with the slashes put in as the digits come. */
export function maskDate(raw: string): string {
  const d = raw.replace(/\D/g, "").slice(0, 8);
  return d.slice(0, 2) + (d.length > 2 ? `/${d.slice(2, 4)}` : "") + (d.length > 4 ? `/${d.slice(4)}` : "");
}

/** What a typed date is kept as: YYYY-MM-DD once it's a whole, real date, and the typed MM/DD/YYYY text until then
 * (which the form's checks report). */
export function typedDate(raw: string): string {
  const text = maskDate(raw);
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  if (!m) return text;
  const [month, date, year] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const when = new Date(Date.UTC(year, month - 1, date));
  const real = when.getUTCFullYear() === year && when.getUTCMonth() === month - 1 && when.getUTCDate() === date;
  return real ? `${m[3]}-${m[1]}-${m[2]}` : text;
}

/** A kept date as it shows in a typed date field: MM/DD/YYYY, or the text typed so far. */
export function shownDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? day(value) : value;
}

/** Whether the screen is at most this wide (a phone, by default). For text that has to be shorter there, like a
 * dropdown's options: a phone shows them in a list as wide as the longest one, and CSS can't restyle them. */
export function useNarrow(maxWidth = 600): boolean {
  const query = `(max-width: ${maxWidth}px)`;
  const subscribe = useCallback(
    (onChange: () => void) => {
      const watch = window.matchMedia(query);
      watch.addEventListener("change", onChange);
      return () => watch.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** Any YYYY-MM-DD dates inside a sentence (cross-check details, review reasons, notes) as MM/DD/YYYY. */
export function usDates(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$2/$3/$1");
}

/** MM/DD/YYYY, h:mm AM */
export function dayTime(value: string): string {
  const m = /T(\d{2}):(\d{2})/.exec(value);
  if (!m) return day(value);
  const hour = Number(m[1]);
  return `${day(value)}, ${hour % 12 || 12}:${pad(Number(m[2]))} ${hour < 12 ? "AM" : "PM"}`;
}

export function money(n: number): string {
  return `$${n.toLocaleString("en-US")}`;
}

/** "in 12 days", "today", "5 days ago" */
export function relative(daysLeft: number): string {
  if (daysLeft === 0) return "today";
  if (daysLeft === 1) return "tomorrow";
  if (daysLeft === -1) return "yesterday";
  return daysLeft > 0 ? `in ${daysLeft} days` : `${-daysLeft} days ago`;
}

/** "Check due today", "Check 3 days overdue", "Next check 12/11/2026" */
export function dueText(daysLeft: number, dueOn: string): string {
  if (daysLeft === 0) return "Check due today";
  if (daysLeft < 0) return `Check ${plural(-daysLeft, "day")} overdue`;
  return `Next check ${day(dueOn)}`;
}

export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function SideBadge({ c }: { c: Case }) {
  if (!c.side_state) return null;
  const { label, tone } = SIDE_STATES[c.side_state];
  return <Badge tone={tone}>{label}</Badge>;
}

export function WaitingBadge({ waiting }: { waiting: Waiting }) {
  return (
    <span className={`waiting ${waiting.tone}`}>
      <b>{WAITER_LABEL[waiting.who]}</b>
      {waiting.who !== "nobody" && <span>{waiting.what}</span>}
    </span>
  );
}

export function DeadlineChip({ deadline }: { deadline: Deadline }) {
  return (
    <span className={`deadline ${deadline.tone}`} title={`${deadline.what} ${day(deadline.date)}`}>
      {deadline.what} · {day(deadline.date)} <small>({relative(deadline.daysLeft)})</small>
    </span>
  );
}

/** The 8 stages as a compact bar: done, current, still to come. */
export function StageDots({ c }: { c: Case }) {
  const at = STAGE_ORDER.indexOf(c.stage);
  return (
    <span className="stage-dots" aria-hidden title={`Stage ${at + 1} of 8: ${STAGES[c.stage].label}`}>
      {STAGE_ORDER.map((s, i) => (
        <i key={s} className={i < at ? "done" : i === at ? `now ${c.side_state ? SIDE_STATES[c.side_state].tone : ""}` : ""} />
      ))}
    </span>
  );
}

/** The full stage bar on the case page. */
export function StageBar({ c }: { c: Case }) {
  const at = STAGE_ORDER.indexOf(c.stage);
  const side = c.side_state ? SIDE_STATES[c.side_state] : null;
  return (
    <ol className="stage-bar">
      {STAGE_ORDER.map((s, i) => {
        const state = i < at || (i === at && c.stage === "decision") ? "done" : i === at ? "now" : "next";
        return (
          <li key={s} aria-current={i === at ? "step" : undefined} className={`${state} ${i === at && side ? side.tone : ""}`}>
            <span className="dot" aria-hidden>{state === "done" ? <Check size={13} strokeWidth={3} /> : i + 1}</span>
            <span className="name">{STAGES[s].label}</span>
            <span className="sr-only">{state === "done" ? "Complete" : state === "next" ? "Upcoming" : "Current stage"}</span>
            {i === at && side && <span className="side">{side.label}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function Initials({ name }: { name: string }) {
  const letters = name
    .split(" ")
    .map((part) => part.charAt(0))
    .slice(0, 2)
    .join("");
  return <span className="initials" aria-hidden>{letters}</span>;
}

/** Label and value rows. */
export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts">
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
