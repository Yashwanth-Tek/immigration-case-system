/** What each case is waiting on, and the dates that need watching. Worked out from the case's stage, side state,
 * checklist, reviews, envelopes and RFEs, so it always matches the data. */
import {
  applicantOf,
  type Case,
  type Role,
  SIDE_STATES,
  type State,
  type StatusCheck,
  STAGE_ORDER,
  type Stage,
  TODAY,
  type Tone,
  type User,
  userById,
} from "./data";
import { openChecks } from "./draft";
import { currentReviews } from "./review";

export type Waiter = Role | "uscis" | "nobody";

export type Waiting = { who: Waiter; what: string; tone: Tone };

const REVIEW_STEPS: { role: Role; what: string }[] = [
  { role: "paralegal", what: "Paralegal check of the draft" },
  { role: "applicant", what: "Applicant check of the draft" },
  { role: "attorney", what: "Attorney approval" },
];

export const WAITER_LABEL: Record<Waiter, string> = {
  firm_admin: "Firm admin",
  attorney: "Attorney",
  paralegal: "Paralegal",
  employer_signatory: "Employer",
  applicant: "Applicant",
  uscis: "USCIS",
  nobody: "Closed",
};

export function isClosed(c: Case): boolean {
  return c.stage === "decision";
}

/** "a", "a and b", "a, b and c". */
function listWords(words: string[]): string {
  return words.length < 3 ? words.join(" and ") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}

export function waitingOn(c: Case, state: State): Waiting {
  if (c.side_state === "approved" || c.side_state === "denied") {
    return { who: "nobody", what: SIDE_STATES[c.side_state].label, tone: SIDE_STATES[c.side_state].tone };
  }
  if (c.side_state === "on_hold") return { who: "attorney", what: "On hold", tone: "grey" };

  switch (c.stage) {
    case "documents_intake": {
      const slots = state.checklist.filter((s) => s.case_id === c.case_id);
      const toReview = slots.filter((s) => s.status === "needs_review").length;
      if (toReview > 0) return { who: "paralegal", what: `Review ${plural(toReview, "document")}`, tone: "amber" };
      const missing = slots.filter((s) => s.status === "not_uploaded" || s.status === "rejected");
      const fromApplicant = missing.filter((s) => s.uploaded_by === "applicant").length;
      const fromEmployer = missing.length - fromApplicant;
      if (fromApplicant > 0 && fromEmployer > 0)
        return { who: "applicant", what: `${plural(missing.length, "document")} to upload (applicant and employer)`, tone: "blue" };
      if (fromApplicant > 0) return { who: "applicant", what: `${plural(fromApplicant, "document")} to upload`, tone: "blue" };
      if (fromEmployer > 0) return { who: "employer_signatory", what: `${plural(fromEmployer, "document")} to upload`, tone: "blue" };
      return { who: "paralegal", what: "All documents in: fill the forms", tone: "teal" };
    }
    case "forms_filled":
      if (c.side_state === "needs_revision") return { who: "paralegal", what: "Fix the draft: changes requested", tone: "amber" };
      return { who: "paralegal", what: "Check the I-129 draft", tone: "teal" };
    case "under_review": {
      const done = currentReviews(c, state).filter((r) => r.decision === "approved").map((r) => r.step);
      const next = REVIEW_STEPS.find((_, i) => !done.includes(i + 1)) ?? REVIEW_STEPS[2];
      return { who: next.role, what: next.what, tone: "teal" };
    }
    case "sent_for_signing": {
      const waiting = state.envelopes.filter((e) => e.case_id === c.case_id && e.status === "sent");
      if (waiting.length === 0) return { who: "paralegal", what: "All signed: mark as signed", tone: "teal" };
      const roles = [...new Set(waiting.map((e) => e.signer_role as Role))];
      return {
        who: roles[0],
        what: `Signature from ${listWords(roles.map((r) => WAITER_LABEL[r].toLowerCase()))}`,
        tone: "blue",
      };
    }
    case "signed":
      return { who: "paralegal", what: "File with USCIS", tone: "teal" };
    case "submitted_to_uscis":
      return c.receipt_number
        ? { who: "uscis", what: "Receipt logged", tone: "violet" }
        : { who: "uscis", what: "Waiting for the receipt notice", tone: "violet" };
    case "uscis_processing":
      if (c.side_state === "rfe_received") return { who: "attorney", what: "Answer the RFE", tone: "red" };
      if (c.side_state === "rfe_responded") return { who: "uscis", what: "RFE answered, waiting for USCIS", tone: "violet" };
      return { who: "uscis", what: c.premium_processing ? "Processing (premium)" : "Processing", tone: "violet" };
    case "decision":
      return { who: "nobody", what: "Decided", tone: "grey" };
  }
}

/** Whether a case waits on this person: their role, and (except the firm admin) their own case. */
export function waitsOnMe(c: Case, state: State, user: User): boolean {
  if (c.side_state === "on_hold") return false;
  const { who } = waitingOn(c, state);
  if (user.role === "firm_admin") return who === "attorney" || who === "paralegal" || who === "firm_admin";
  if (who !== user.role) return false;
  return c.attorney_id === user.user_id || c.paralegal_id === user.user_id;
}

export function isMine(c: Case, user: User): boolean {
  return user.role === "firm_admin" || c.attorney_id === user.user_id || c.paralegal_id === user.user_id;
}

// ---------------------------------------------------------------- dates to watch

export type Deadline = {
  case_id: string;
  kind: "rfe" | "i94" | "passport";
  what: string;
  date: string;
  daysLeft: number;
  tone: Tone;
};

/** Whole days from the sample "today" to a YYYY-MM-DD date (negative once it has passed). */
export function daysFromToday(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const [ty, tm, td] = TODAY.split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);

function monthsAfter(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const next = new Date(Date.UTC(y, m - 1 + months, d));
  return next.toISOString().slice(0, 10);
}

/** RFE due dates, I-94 end dates and passport expiry for one open case. */
export function deadlines(c: Case, state: State): Deadline[] {
  if (isClosed(c)) return [];
  const found: Deadline[] = [];
  for (const rfe of state.rfes.filter((r) => r.case_id === c.case_id && r.status === "open")) {
    const left = daysFromToday(rfe.response_due);
    found.push({ case_id: c.case_id, kind: "rfe", what: "RFE response due", date: rfe.response_due, daysLeft: left, tone: left <= 30 ? "red" : "amber" });
  }
  const a = applicantOf(state, c.applicant_id);
  // Only before filing: once the petition is in, the applicant's status is protected while it's pending.
  const beforeFiling = STAGE_ORDER.indexOf(c.stage) < STAGE_ORDER.indexOf("submitted_to_uscis");
  if (a && beforeFiling && a.in_us && isDate(a.i94_admit_until)) {
    const left = daysFromToday(a.i94_admit_until);
    if (left <= 90)
      found.push({
        case_id: c.case_id,
        kind: "i94",
        what: left < 0 ? "I-94 status ended" : "I-94 status ends",
        date: a.i94_admit_until,
        daysLeft: left,
        tone: left <= 30 ? "red" : "amber",
      });
  }
  if (a && isDate(a.passport_expiry_date)) {
    const left = daysFromToday(a.passport_expiry_date);
    const sixMonthsPastStart = monthsAfter(c.requested_start, 6);
    if (left < 0) {
      found.push({ case_id: c.case_id, kind: "passport", what: "Passport expired", date: a.passport_expiry_date, daysLeft: left, tone: "red" });
    } else if (a.passport_expiry_date < sixMonthsPastStart || left <= 180) {
      found.push({
        case_id: c.case_id,
        kind: "passport",
        what: "Passport expires soon",
        date: a.passport_expiry_date,
        daysLeft: left,
        tone: "amber",
      });
    }
  }
  return found;
}

/** The nearest date to watch on a case, if any. */
export function nextDeadline(c: Case, state: State): Deadline | null {
  return deadlines(c, state).sort((x, y) => x.daysLeft - y.daysLeft)[0] ?? null;
}

// ---------------------------------------------------------------- USCIS status checks

/** There's no USCIS API: someone checks the portal by hand. How often, in days. */
export const CHECK_EVERY = { regular: 7, premium: 2, rfeAnswered: 2 };
/** An RFE answered within this many days counts as "just answered" (USCIS often decides soon after). */
const RFE_RECENT_DAYS = 30;

export type CheckDue = {
  case_id: string;
  last: StatusCheck | null;
  /** The last check, or the filing date if nobody has checked yet. */
  since: string;
  every: number;
  why: string;
  dueOn: string;
  /** Days until the next check is due (0 or less: due now). */
  daysLeft: number;
  due: boolean;
};

/** Cases whose USCIS status needs checking: filed, not decided, not on hold, and not waiting on the firm's RFE answer. */
export function tracksUscis(c: Case): boolean {
  return (c.stage === "submitted_to_uscis" || c.stage === "uscis_processing") && c.side_state !== "on_hold" && c.side_state !== "rfe_received";
}

export function lastStatusCheck(c: Case, state: State): StatusCheck | null {
  const mine = state.checks.filter((x) => x.case_id === c.case_id).sort((x, y) => y.at.localeCompare(x.at));
  return mine[0] ?? null;
}

function daysAfter(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/** When this case's next portal check is due, or null if the case isn't being tracked. */
export function checkDue(c: Case, state: State): CheckDue | null {
  if (!tracksUscis(c)) return null;
  const last = lastStatusCheck(c, state);
  // An imported case nobody here has checked yet: the first check is due the day it came in, not counted from a filing
  // date months back.
  const freshImport = !last && c.source === "import" && c.opened_on > c.stage_entered_on;
  const since = last?.checked_on ?? (freshImport ? c.opened_on : c.stage_entered_on);
  const rfeJustAnswered = state.rfes.some(
    (r) => r.case_id === c.case_id && r.status === "responded" && isDate(r.responded_on) && -daysFromToday(r.responded_on) <= RFE_RECENT_DAYS,
  );
  const [every, why] = c.premium_processing
    ? [CHECK_EVERY.premium, "Premium processing: every 2 days"]
    : rfeJustAnswered
      ? [CHECK_EVERY.rfeAnswered, "RFE just answered: every 2 days"]
      : [CHECK_EVERY.regular, "Every 7 days"];
  const dueOn = freshImport ? c.opened_on : daysAfter(since, every);
  const daysLeft = daysFromToday(dueOn);
  return { case_id: c.case_id, last, since, every, why, dueOn, daysLeft, due: daysLeft <= 0 };
}

/** Who logs USCIS status on a case: its paralegal, or the firm admin. */
export function canLogUscis(c: Case, user: User): boolean {
  return user.role === "firm_admin" || (user.role === "paralegal" && c.paralegal_id === user.user_id);
}

export function canSetHold(c: Case, user: User): boolean {
  return (user.role === "attorney" || user.role === "firm_admin") && !isClosed(c) && (c.side_state === "" || c.side_state === "on_hold");
}

/** Cross-checks on the latest draft that don't pass and nobody has overridden (re-run on the draft's current values). */
export function failedChecks(c: Case, state: State) {
  return openChecks(c, state).filter((check) => !check.override);
}

export function stageCounts(cases: Case[]): Record<Stage, number> {
  const counts = Object.fromEntries(STAGE_ORDER.map((s) => [s, 0])) as Record<Stage, number>;
  for (const c of cases) counts[c.stage]++;
  return counts;
}

export function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

export function personName(id: string): string {
  return userById(id)?.name ?? "—";
}
