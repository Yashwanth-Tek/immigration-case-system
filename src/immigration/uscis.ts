/** Logging what the USCIS case status portal says. There's no USCIS API: the paralegal looks the receipt number up
 * on the portal and records the result here, and the case moves on from it. */
import { type Case, type Rfe, type Stage, type State, TODAY, type User } from "./data";

/** USCIS case status portal, where the receipt number is looked up. */
export const USCIS_PORTAL_URL = "https://www.uscis.gov/casestatus";

export type UscisStatus =
  | "case_received"
  | "actively_reviewed"
  | "rfe_issued"
  | "rfe_response_received"
  | "approved"
  | "denied"
  | "transferred"
  | "other";

export const USCIS_STATUSES: Record<UscisStatus, { label: string; hint: string }> = {
  case_received: { label: "Case received", hint: "The receipt notice: logs the receipt number and moves the case to USCIS processing" },
  actively_reviewed: { label: "Case is being actively reviewed", hint: "No change to the case" },
  rfe_issued: { label: "Request for Evidence issued", hint: "Opens an RFE for the attorney, with its due date" },
  rfe_response_received: { label: "Response to RFE received", hint: "Records when USCIS received the response" },
  approved: { label: "Case approved", hint: "Moves the case to Decision" },
  denied: { label: "Case denied", hint: "Moves the case to Decision" },
  transferred: { label: "Case transferred to another office", hint: "No change to the case" },
  other: { label: "Other", hint: "Say what the portal shows in the note" },
};

export type UscisUpdate = {
  checked_on: string;
  status: UscisStatus | "no_change";
  /** The date the portal gives for the status. */
  status_date: string;
  note: string;
  notice_file: string;
  receipt_number: string;
  rfe_topic: string;
  rfe_issues: string;
  rfe_due: string;
  valid_from: string;
  valid_to: string;
};

export function blankUpdate(status: UscisUpdate["status"]): UscisUpdate {
  return {
    checked_on: TODAY,
    status,
    status_date: TODAY,
    note: "",
    notice_file: "",
    receipt_number: "",
    rfe_topic: "",
    rfe_issues: "",
    rfe_due: "",
    valid_from: "",
    valid_to: "",
  };
}

/** The portal status applies to the latest RFE. Older answered records without a sender were already logged from USCIS. */
function rfeAwaitingReceipt(c: Case, state: State): Rfe | undefined {
  if (c.stage !== "uscis_processing" || !c.receipt_number) return undefined;
  const rfe = state.rfes.filter((r) => r.case_id === c.case_id).at(-1);
  if (rfe?.status === "open" || (rfe?.sent_by && !rfe.response_received_on)) return rfe;
  return undefined;
}

/** The statuses that make sense for this case right now. Without a receipt number there's nothing to look up yet. */
export function statusesFor(c: Case, state: State): UscisStatus[] {
  if (!c.receipt_number) return ["case_received", "other"];
  const openRfe = state.rfes.some((r) => r.case_id === c.case_id && r.status === "open");
  return (Object.keys(USCIS_STATUSES) as UscisStatus[]).filter((s) => {
    if (s === "case_received") return false;
    if (s === "rfe_issued") return !openRfe;
    if (s === "rfe_response_received") return Boolean(rfeAwaitingReceipt(c, state));
    return true;
  });
}

/** Receipt numbers are 3 letters (the service center) and 10 digits, e.g. EAC2690012345. */
export function cleanReceipt(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** What's wrong with the update, if anything (empty when it can be saved). */
export function problems(u: UscisUpdate): Partial<Record<keyof UscisUpdate, string>> {
  const found: Partial<Record<keyof UscisUpdate, string>> = {};
  const dateFormat = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateFormat.test(u.checked_on)) found.checked_on = "Enter the date you checked the portal.";
  else if (u.checked_on > TODAY) found.checked_on = "The check date can't be in the future.";
  if (u.status === "no_change") return found;
  if (!dateFormat.test(u.status_date)) found.status_date = "Enter the date the portal gives for this status.";
  else if (!found.checked_on && u.status_date > u.checked_on) found.status_date = "The status date can't be after the day you checked.";
  if (u.status === "case_received" && !/^[A-Z]{3}\d{10}$/.test(cleanReceipt(u.receipt_number)))
    found.receipt_number = "Enter 3 letters and 10 digits, as on the receipt notice.";
  if (u.status === "rfe_issued") {
    if (!u.rfe_topic.trim()) found.rfe_topic = "Say what the RFE is about.";
    if (!dateFormat.test(u.rfe_due)) found.rfe_due = "Enter the RFE response due date.";
    else if (!found.status_date && u.rfe_due <= u.status_date) found.rfe_due = "The response due date must be after the RFE date.";
  }
  if (u.status === "approved") {
    if (!dateFormat.test(u.valid_from)) found.valid_from = "Enter the start date from the approval notice.";
    if (!dateFormat.test(u.valid_to)) found.valid_to = "Enter the end date from the approval notice.";
    else if (!found.valid_from && u.valid_to <= u.valid_from) found.valid_to = "The end date must be after the start date.";
  }
  if (u.status === "other" && !u.note.trim()) found.note = "Say what the portal shows in the note.";
  return found;
}

function detailFor(c: Case, u: UscisUpdate): string {
  switch (u.status) {
    case "case_received":
      return c.premium_processing ? `${c.form} received with premium processing` : `${c.form} received`;
    case "rfe_issued":
      return `Request for Evidence: ${u.rfe_topic.trim()}`;
    case "other":
      return u.note.trim();
    case "no_change":
      return "";
    default:
      return USCIS_STATUSES[u.status].label;
  }
}

/** Records a portal check on a case and moves the case on from what the portal said.
 * `at` is the timestamp for the timeline; the change is logged as `user`. */
export function applyUscisUpdate(state: State, caseId: string, u: UscisUpdate, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  if (!c) return state;
  const receivedRfe = u.status === "rfe_response_received" ? rfeAwaitingReceipt(c, state) : undefined;
  if (u.status === "rfe_response_received" && !receivedRfe) return state;
  const id = `${Date.now()}`;
  const note = u.note.trim();
  const next: State = {
    ...state,
    checks: [...state.checks, { check_id: `CHK-L${id}`, case_id: caseId, checked_on: u.checked_on, at, by: user.user_id, result: u.status, note }],
  };
  if (u.status === "no_change") return next;

  const receipt = u.status === "case_received" ? cleanReceipt(u.receipt_number) : c.receipt_number;
  const detail = detailFor(c, u);
  next.uscis = [
    ...state.uscis,
    {
      case_id: caseId,
      receipt_number: receipt,
      date: u.status_date,
      event: u.status,
      detail,
      logged_by: user.user_id,
      note: u.status === "other" ? "" : note,
      notice_file: u.notice_file,
    },
  ];

  const updated: Case = { ...c };
  if (u.status === "case_received") {
    updated.receipt_number = receipt;
    updated.receipt_date = u.status_date;
  }
  if (u.status === "rfe_issued") {
    const rfe: Rfe = {
      rfe_id: `RFE-${caseId.replace("IM-", "")}-${state.rfes.filter((r) => r.case_id === caseId).length + 1}`,
      case_id: caseId,
      issued_on: u.status_date,
      response_due: u.rfe_due,
      topic: u.rfe_topic.trim(),
      issues: u.rfe_issues.trim(),
      responded_on: "",
      status: "open",
    };
    next.rfes = [...state.rfes, rfe];
    updated.side_state = "rfe_received";
    updated.rfe_due = u.rfe_due;
  }
  if (receivedRfe) {
    next.rfes = state.rfes.map((r) =>
      r === receivedRfe
        ? { ...r, status: "responded", responded_on: r.responded_on || u.status_date, response_received_on: u.status_date }
        : r,
    );
    updated.side_state = "rfe_responded";
  }
  if (u.status === "approved" || u.status === "denied") {
    updated.decision = u.status;
    updated.decision_date = u.status_date;
    updated.side_state = u.status;
    if (u.status === "approved") {
      updated.valid_from = u.valid_from;
      updated.valid_to = u.valid_to;
    }
  }

  // Any word from USCIS means it has the case; a decision closes it.
  const to: Stage = u.status === "approved" || u.status === "denied" ? "decision" : "uscis_processing";
  if (to !== c.stage) {
    updated.stage = to;
    updated.stage_entered_on = u.status_date;
    next.events = [
      ...state.events,
      {
        event_id: `EV-L${id}`,
        case_id: caseId,
        at,
        from_stage: c.stage,
        to_stage: to,
        actor_user_id: user.user_id,
        actor_role: user.role,
        note: `From the USCIS portal: ${detail}`,
      },
    ];
  }
  next.cases = state.cases.map((x) => (x.case_id === caseId ? updated : x));
  return next;
}
