/** Engine mode's cases: loading the engine's list, and what the home page and the case list work out from a row (who
 * the case waits on, its dates to watch, the filter a link asks for). The engine sends one row per case; what a row
 * doesn't carry (RFE, I-94 and passport dates) isn't shown. */
import { useEffect, useState } from "react";

import { type Role, type Stage, STAGE_ORDER, STAGES, type Tone } from "../immigration/workflow";
import { type EngineCase, listCases, WAITING_LABEL } from "./api";
import { type Loaded, useSession } from "./session";

export function useCases(): Loaded<EngineCase[]> {
  const { token } = useSession();
  const [loaded, setLoaded] = useState<Loaded<EngineCase[]>>({ state: "loading" });
  useEffect(() => {
    let live = true;
    token()
      .then(listCases)
      .then(
        (value) => live && setLoaded({ state: "ok", value }),
        (error: Error) => live && setLoaded({ state: "failed", problem: error.message }),
      );
    return () => {
      live = false;
    };
  }, [token]);
  return loaded;
}

// ---------------------------------------------------------------- dates

const pad = (n: number) => String(n).padStart(2, "0");

/** The date this many days from today on this device, as YYYY-MM-DD. */
export function inDays(days: number): string {
  const when = new Date();
  when.setDate(when.getDate() + days);
  return `${when.getFullYear()}-${pad(when.getMonth() + 1)}-${pad(when.getDate())}`;
}

/** Today on this device, as YYYY-MM-DD. */
export function today(): string {
  return inDays(0);
}

/** Whole days from today to a date (negative once it has passed). Takes YYYY-MM-DD, or a timestamp that starts so. */
export function daysUntil(date: string): number {
  const [y, m, d] = date.slice(0, 10).split("-").map(Number);
  const [ty, tm, td] = today().split("-").map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86_400_000);
}

// ---------------------------------------------------------------- who a case waits on

const ON_HOLD = "on_hold";
const RFE_OPEN = "rfe_received";

export function isOpen(c: EngineCase): boolean {
  return c.outcome === null && c.stage !== "decision";
}

export function hasOpenRfe(c: EngineCase): boolean {
  return isOpen(c) && c.side_state === RFE_OPEN;
}

/** Whether an open case waits on this party ("applicant", "uscis"…), as the engine names them. */
export function waitsOn(c: EngineCase, who: string): boolean {
  return isOpen(c) && c.waiting_on === who;
}

/** Whether a case waits on the signed-in person. The list holds only the cases they're on (every case for the firm
 * admin), so their role is enough. Signatures aren't counted: a row doesn't say which signer is still to sign. */
export function waitsOnMe(c: EngineCase, roles: Role[]): boolean {
  if (!isOpen(c) || c.side_state === ON_HOLD) return false;
  if (roles.includes("firm_admin")) return c.waiting_on === "paralegal" || c.waiting_on === "attorney";
  return roles.some((role) => role === c.waiting_on);
}

export type Waiting = { who: string; what: string; tone: Tone };

const words = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/_/g, " ");

/** Who a case waits on and for what: the case workflow's own rule, in words. */
export function waitingFor(c: EngineCase): Waiting {
  if (!isOpen(c)) return { who: "Closed", what: c.outcome ? words(c.outcome) : "Decided", tone: "grey" };
  const who = WAITING_LABEL[c.waiting_on] ?? words(c.waiting_on);
  if (c.side_state === ON_HOLD) return { who, what: "On hold", tone: "grey" };
  const rfe = c.side_state === RFE_OPEN;
  switch (c.waiting_on) {
    case "applicant":
      return { who, what: rfe ? "Documents for the RFE" : c.stage === "forms_filled" ? "Confirm their details" : "Documents to upload", tone: "blue" };
    case "employer":
      return { who, what: "Company documents to upload", tone: "blue" };
    case "signers":
      return { who, what: "Signatures", tone: "blue" };
    case "paralegal":
      if (rfe) return { who, what: "Check the RFE documents", tone: "amber" };
      if (c.stage === "documents_intake") return { who, what: "Check the documents", tone: "amber" };
      if (c.stage === "signed") return { who, what: "File with USCIS", tone: "teal" };
      return { who, what: "Check the I-129 draft", tone: "teal" };
    case "attorney":
      return rfe ? { who, what: "Answer the RFE", tone: "red" } : { who, what: "Attorney approval", tone: "teal" };
    case "uscis":
      return {
        who,
        what: c.side_state === "rfe_responded" ? "RFE answered" : c.receipt_number ? "Processing" : "Waiting for the receipt notice",
        tone: "violet",
      };
    default:
      return { who, what: STAGES[c.stage]?.label ?? c.stage, tone: "grey" };
  }
}

// ---------------------------------------------------------------- dates to watch

export type CaseDate = { c: EngineCase; kind: "documents" | "check"; what: string; date: string; daysLeft: number; tone: Tone };

/** The dates a row carries: when the documents are due (while they're being collected) and the next USCIS status
 * check. */
export function datesOf(c: EngineCase): CaseDate[] {
  if (!isOpen(c)) return [];
  const found: CaseDate[] = [];
  const add = (kind: CaseDate["kind"], what: string, date: string) => {
    const daysLeft = daysUntil(date);
    found.push({ c, kind, what, date: date.slice(0, 10), daysLeft, tone: daysLeft < 0 ? "red" : daysLeft <= 7 ? "amber" : "grey" });
  };
  const collecting = c.stage === "documents_intake" && (c.waiting_on === "applicant" || c.waiting_on === "employer");
  if (collecting && c.side_state !== ON_HOLD) add("documents", "Documents due", c.due_at);
  if (c.next_check_on) add("check", "USCIS status check", c.next_check_on);
  return found;
}

export function stageCounts(cases: EngineCase[]): Record<Stage, number> {
  const counts = Object.fromEntries(STAGE_ORDER.map((s) => [s, 0])) as Record<Stage, number>;
  for (const c of cases) if (c.stage in counts) counts[c.stage] += 1;
  return counts;
}

// ---------------------------------------------------------------- the case list's filters

export type CaseFilter = { label: string; test: (c: EngineCase) => boolean };

/** The filter a link to the case list asks for (?case=, ?stage=, ?waiting=, ?side=, ?open=1), or null for every
 * case. */
export function caseFilter(params: URLSearchParams, roles: Role[]): CaseFilter | null {
  const parts: CaseFilter[] = [];
  const only = params.get("case");
  if (only) parts.push({ label: `case ${only}`, test: (c) => c.case_number === only });
  const stage = params.get("stage") as Stage | null;
  if (stage && STAGE_ORDER.includes(stage)) {
    parts.push({ label: `stage ${STAGE_ORDER.indexOf(stage) + 1}, ${STAGES[stage].label}`, test: (c) => c.stage === stage });
  }
  const waiting = params.get("waiting");
  if (waiting === "me") parts.push({ label: "cases waiting on you", test: (c) => waitsOnMe(c, roles) });
  else if (waiting && waiting in WAITING_LABEL) parts.push({ label: `cases waiting on: ${WAITING_LABEL[waiting]}`, test: (c) => waitsOn(c, waiting) });
  if (params.get("side") === RFE_OPEN) parts.push({ label: "cases with an open RFE", test: hasOpenRfe });
  if (params.get("open") === "1") parts.push({ label: "open cases", test: isOpen });
  if (parts.length === 0) return null;
  return { label: parts.map((p) => p.label).join(", "), test: (c) => parts.every((p) => p.test(c)) };
}
