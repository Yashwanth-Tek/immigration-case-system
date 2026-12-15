/** After the form (Phase 4): signatures (stage 4 to 5), filing with USCIS (5 to 6), answering an RFE, and importing a
 * case that is already under way somewhere else. */
import { type Case, type Envelope, type Rfe, type Slot, type Stage, type State, TODAY, type User } from "./data";
import { canHandleDocs } from "./docs";
import { allProblems, applicantFor, checklistFor, type NewCaseInput, oneLineAddress, requestedAction, visaLabel, whereNow } from "./newCase";
import { cleanReceipt } from "./uscis";

const isDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value));
const paused = (c: Case) => c.side_state === "on_hold";

function event(c: Case, user: User, at: string, to: string, note: string, from: string = c.stage): State["events"][number] {
  return { event_id: `EV-L${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, case_id: c.case_id, at, from_stage: from, to_stage: to, actor_user_id: user.user_id, actor_role: user.role, note };
}

function updateCase(state: State, caseId: string, changes: Partial<Case>): Case[] {
  return state.cases.map((x) => (x.case_id === caseId ? { ...x, ...changes } : x));
}

// ---------------------------------------------------------------- signing

export const SIGNER_LABEL: Record<string, string> = { applicant: "Applicant", employer_signatory: "Employer", attorney: "Attorney" };

export function envelopesOf(c: Case, state: State): Envelope[] {
  return state.envelopes.filter((e) => e.case_id === c.case_id);
}

/** The signer signs on their own page (the attorney in the app, the applicant and employer on theirs). */
export function canSignOwn(c: Case, env: Envelope, user: User): boolean {
  return env.signer_user_id === user.user_id && env.status === "sent" && c.stage === "sent_for_signing" && !paused(c);
}

/** The firm records a signed copy the applicant or employer sent back another way (e.g. a signed PDF by email). */
export function canRecordSignature(c: Case, env: Envelope, user: User): boolean {
  return canHandleDocs(c, user) && env.signer_role !== "attorney" && env.status === "sent" && c.stage === "sent_for_signing" && !paused(c);
}

/** Signs one envelope. Once every envelope on the case is signed, the case moves to Signed. */
export function applySign(state: State, caseId: string, envelopeId: string, signature: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const env = state.envelopes.find((e) => e.envelope_id === envelopeId && e.case_id === caseId);
  if (!c || !env || !signature.trim()) return state;
  const own = canSignOwn(c, env, user);
  if (!own && !canRecordSignature(c, env, user)) return state;
  const signed: Envelope = {
    ...env,
    status: "signed",
    signed_at: at,
    signed_via: own ? "own_page" : "recorded",
    recorded_by: own ? undefined : user.user_id,
    signature: signature.trim(),
  };
  const envelopes = state.envelopes.map((e) => (e === env ? signed : e));
  const allSigned = envelopes.filter((e) => e.case_id === caseId).every((e) => e.status === "signed");
  const events = own ? state.events : [...state.events, event(c, user, at, c.stage, `Recorded a signed copy from the ${SIGNER_LABEL[env.signer_role]?.toLowerCase() ?? env.signer_role}: ${env.documents} (${signature.trim()})`)];
  if (!allSigned) return { ...state, envelopes, events };
  return {
    ...state,
    envelopes,
    cases: updateCase(state, caseId, { stage: "signed", stage_entered_on: TODAY }),
    events: [...events, event(c, user, at, "signed", "All signatures in; ready to file with USCIS")],
  };
}

// ---------------------------------------------------------------- filing

/** "Online (USCIS account)" mid-sentence: lower the first letter only, so USCIS stays in capitals. */
export function midSentence(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}

export const FILING_METHODS = ["Online (USCIS account)", "Courier to the USCIS lockbox", "Mail to the USCIS lockbox"];

export type FilingInput = { filed_on: string; method: string; ref: string; premium: boolean; note: string };

export function blankFiling(c: Case): FilingInput {
  return { filed_on: TODAY, method: FILING_METHODS[0], ref: "", premium: c.premium_processing, note: "" };
}

export function canFile(c: Case, user: User): boolean {
  return canHandleDocs(c, user) && c.stage === "signed" && !paused(c);
}

export function filingProblems(c: Case, f: FilingInput): Partial<Record<keyof FilingInput, string>> {
  const found: Partial<Record<keyof FilingInput, string>> = {};
  if (!isDate(f.filed_on)) found.filed_on = "Enter the date it was filed.";
  else if (f.filed_on > TODAY) found.filed_on = "The filing date can't be in the future.";
  else if (f.filed_on < c.stage_entered_on) found.filed_on = "It can't be filed before it was signed.";
  if (!FILING_METHODS.includes(f.method)) found.method = "Pick how it was filed.";
  return found;
}

/** Stage 5 to 6: the petition is with USCIS, waiting for the receipt notice. Status checks start from the filing date. */
export function applyFiling(state: State, caseId: string, f: FilingInput, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  if (!c || !canFile(c, user) || Object.keys(filingProblems(c, f)).length) return state;
  const ref = f.ref.trim();
  return {
    ...state,
    cases: updateCase(state, caseId, {
      stage: "submitted_to_uscis",
      stage_entered_on: f.filed_on,
      filed_on: f.filed_on,
      filed_by: user.user_id,
      filing_method: f.method,
      filing_ref: ref,
      premium_processing: f.premium,
    }),
    events: [
      ...state.events,
      event(
        c,
        user,
        at,
        "submitted_to_uscis",
        `Filed with USCIS, ${midSentence(f.method)}${f.premium ? " with premium processing" : ""}${ref ? ` (${ref})` : ""}${f.note.trim() ? `. ${f.note.trim()}` : ""}`,
      ),
    ],
  };
}

// ---------------------------------------------------------------- RFE response

export const RFE_SEND_METHODS = ["Online (USCIS account)", "Courier", "Mail"];

function canActOnRfe(c: Case): boolean {
  return c.stage === "uscis_processing" && !paused(c);
}

/** The attorney and the paralegal on the case (and the firm admin) work on the response. */
export function canWorkOnRfe(c: Case, user: User): boolean {
  return canActOnRfe(c) && (canHandleDocs(c, user) || (user.role === "attorney" && c.attorney_id === user.user_id));
}

/** Only the attorney on the case (or the firm admin) sends it. */
export function canSendRfe(c: Case, user: User): boolean {
  return canActOnRfe(c) && (user.role === "firm_admin" || (user.role === "attorney" && c.attorney_id === user.user_id));
}

export type EvidenceChange = { add: string } | { toggle: number } | { remove: number };

export function applyEvidence(state: State, caseId: string, rfeId: string, change: EvidenceChange, user: User): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const rfe = state.rfes.find((r) => r.rfe_id === rfeId && r.case_id === caseId);
  if (!c || !rfe || rfe.status !== "open" || !canWorkOnRfe(c, user)) return state;
  const list = [...(rfe.evidence ?? [])];
  if ("add" in change) {
    if (!change.add.trim()) return state;
    list.push({ item: change.add.trim(), done: false, by: user.user_id });
  } else if ("toggle" in change) {
    if (!list[change.toggle]) return state;
    list[change.toggle] = { ...list[change.toggle], done: !list[change.toggle].done };
  } else {
    if (!list[change.remove]) return state;
    list.splice(change.remove, 1);
  }
  return { ...state, rfes: state.rfes.map((r) => (r === rfe ? { ...r, evidence: list } : r)) };
}

export type RfeSent = { sent_on: string; method: string; file: string; note: string };

export function rfeSentProblems(rfe: Rfe, s: RfeSent): Partial<Record<keyof RfeSent, string>> {
  const found: Partial<Record<keyof RfeSent, string>> = {};
  if (!isDate(s.sent_on)) found.sent_on = "Enter the date the response was sent.";
  else if (s.sent_on > TODAY) found.sent_on = "The date can't be in the future.";
  else if (s.sent_on < rfe.issued_on) found.sent_on = "It can't be sent before the RFE was issued.";
  if (!RFE_SEND_METHODS.includes(s.method)) found.method = "Pick how it was sent.";
  return found;
}

/** The response is with USCIS: the RFE is answered and status checks go back to every 2 days. */
export function applyRfeSent(state: State, caseId: string, rfeId: string, s: RfeSent, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const rfe = state.rfes.find((r) => r.rfe_id === rfeId && r.case_id === caseId);
  if (!c || !rfe || rfe.status !== "open" || !canSendRfe(c, user) || Object.keys(rfeSentProblems(rfe, s)).length) return state;
  const late = s.sent_on > rfe.response_due;
  return {
    ...state,
    rfes: state.rfes.map((r) =>
      r === rfe
        ? { ...r, status: "responded", responded_on: s.sent_on, sent_by: user.user_id, sent_method: s.method, response_file: s.file, response_note: s.note.trim() }
        : r,
    ),
    cases: updateCase(state, caseId, { side_state: "rfe_responded" }),
    events: [
      ...state.events,
      event(c, user, at, c.stage, `Sent the RFE response (${midSentence(s.method)})${s.file ? `: ${s.file}` : ""}${late ? ". Sent after the due date" : ""}${s.note.trim() ? `. ${s.note.trim()}` : ""}`),
    ],
  };
}

// ---------------------------------------------------------------- importing a case

/** Where an imported case is: filed and waiting for the receipt, with USCIS (receipt in hand), or decided. */
export const IMPORT_STAGES: { stage: Stage; label: string; hint: string }[] = [
  { stage: "submitted_to_uscis", label: "Filed, no receipt yet", hint: "Status checks start from the filing date" },
  { stage: "uscis_processing", label: "With USCIS", hint: "The receipt notice has come; status checks go on from here" },
  { stage: "decision", label: "Decided", hint: "For the record: approved or denied" },
];

export type ImportInput = NewCaseInput & {
  stage: Stage | "";
  filed_on: string;
  receipt_number: string;
  receipt_date: string;
  decision: "" | "approved" | "denied";
  decision_date: string;
  valid_from: string;
  valid_to: string;
  note: string;
};

export type ImportProblems = Partial<Record<keyof ImportInput, string>>;

export function blankImport(input: NewCaseInput): ImportInput {
  return { ...input, stage: "", filed_on: "", receipt_number: "", receipt_date: "", decision: "", decision_date: "", valid_from: "", valid_to: "", note: "" };
}

/** The firm admin brings in cases started elsewhere. */
export function canImport(user: User): boolean {
  return user.role === "firm_admin";
}

/** What's wrong on the "Where it is now" step. */
export function importStageProblems(input: ImportInput, state: State): ImportProblems {
  const found: ImportProblems = {};
  if (!IMPORT_STAGES.some((s) => s.stage === input.stage)) {
    found.stage = "Pick where the case is now.";
    return found;
  }
  if (!isDate(input.filed_on)) found.filed_on = "Enter the date it was filed.";
  else if (input.filed_on > TODAY) found.filed_on = "The filing date can't be in the future.";
  if (input.stage !== "submitted_to_uscis") {
    const receipt = cleanReceipt(input.receipt_number);
    if (!/^[A-Z]{3}\d{10}$/.test(receipt)) found.receipt_number = "Enter 3 letters and 10 digits, as on the receipt notice.";
    else if (state.cases.some((c) => c.receipt_number === receipt)) found.receipt_number = "A case with this receipt number is already in the system.";
    if (!isDate(input.receipt_date)) found.receipt_date = "Enter the date on the receipt notice.";
    else if (input.receipt_date > TODAY) found.receipt_date = "The receipt date can't be in the future.";
    else if (!found.filed_on && input.receipt_date < input.filed_on) found.receipt_date = "The receipt can't be before the filing date.";
  }
  if (input.stage === "decision") {
    if (!input.decision) found.decision = "Pick the decision.";
    if (!isDate(input.decision_date)) found.decision_date = "Enter the decision date.";
    else if (input.decision_date > TODAY) found.decision_date = "The decision date can't be in the future.";
    else if (!found.receipt_date && isDate(input.receipt_date) && input.decision_date < input.receipt_date) found.decision_date = "The decision can't be before the receipt.";
    if (input.decision === "approved") {
      if (!isDate(input.valid_from)) found.valid_from = "Enter the start date from the approval notice.";
      if (!isDate(input.valid_to)) found.valid_to = "Enter the end date from the approval notice.";
      else if (!found.valid_from && input.valid_to <= input.valid_from) found.valid_to = "The end date must be after the start date.";
    }
  }
  return found;
}

/** Adds an imported case at the stage it's at. Its checklist lines are marked "not needed": the documents were dealt
 * with before it came here. The receipt and decision go into its USCIS history. */
export function applyImport(state: State, input: ImportInput, caseId: string, user: User, at: string): State {
  if (!canImport(user) || Object.keys({ ...allProblems(input, state, true), ...importStageProblems(input, state) }).length) return state;
  if (state.cases.some((c) => c.case_id === caseId)) return state;
  const where = whereNow(input, state)!;
  const visa = input.visa_type as Exclude<NewCaseInput["visa_type"], "">;
  const { applicantId, added, addedUsers } = applicantFor(input, state);
  const stage = input.stage as Stage;
  const receipt = stage === "submitted_to_uscis" ? "" : cleanReceipt(input.receipt_number);
  const decided = stage === "decision";
  const approved = decided && input.decision === "approved";
  const imported: Case = {
    case_id: caseId,
    visa_type: visa,
    visa_label: visaLabel(visa, where.inUs, state.templates),
    form: "I-129",
    classification: visa.startsWith("H1B") ? "H-1B" : visa === "L1A" ? "L-1A" : "O-1A",
    applicant_id: applicantId,
    employer_id: input.employer_id,
    attorney_id: input.attorney_id,
    paralegal_id: input.paralegal_id,
    stage,
    side_state: decided ? (input.decision as "approved" | "denied") : "",
    source: "import",
    opened_on: TODAY,
    stage_entered_on: decided ? input.decision_date : stage === "uscis_processing" ? input.receipt_date : input.filed_on,
    requested_action: requestedAction(visa, where.inUs),
    job_title: input.job_title.trim(),
    soc_code: "",
    annual_wage: Number(input.annual_wage.replace(/[$,\s]/g, "")),
    worksite: oneLineAddress(input.worksite),
    requested_start: input.requested_start,
    requested_end: input.requested_end,
    premium_processing: input.premium_processing,
    receipt_number: receipt,
    receipt_date: receipt ? input.receipt_date : "",
    decision: decided ? input.decision : "",
    decision_date: decided ? input.decision_date : "",
    valid_from: approved ? input.valid_from : "",
    valid_to: approved ? input.valid_to : "",
    rfe_due: "",
    note: input.note.trim(),
    filed_on: input.filed_on,
  };
  const lines: Slot[] = checklistFor(visa, where.inUs, state.templates).map((line) => ({ ...line, case_id: caseId, status: "not_required_import" }));
  const uscis: State["uscis"] = [];
  if (receipt) uscis.push({ case_id: caseId, receipt_number: receipt, date: input.receipt_date, event: "case_received", detail: "I-129 received (imported)", logged_by: user.user_id });
  if (decided)
    uscis.push({
      case_id: caseId,
      receipt_number: receipt,
      date: input.decision_date,
      event: input.decision,
      detail: input.decision === "approved" ? "Case approved (imported)" : "Case denied (imported)",
      logged_by: user.user_id,
    });
  const stub = { ...imported, stage: "" as Stage };
  return {
    ...state,
    cases: [...state.cases, imported],
    addedApplicants: [...state.addedApplicants, ...added],
    addedUsers: [...state.addedUsers, ...addedUsers],
    checklist: [...state.checklist, ...lines],
    uscis: [...state.uscis, ...uscis],
    events: [...state.events, event(stub, user, at, stage, `Imported, already filed on ${input.filed_on}${input.note.trim() ? `. ${input.note.trim()}` : ""}`, "")],
  };
}
