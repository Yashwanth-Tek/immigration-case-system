/** Uploading a document to a checklist line and reviewing it (accept, or reject with a reason). The applicant and the
 * employer upload their own lines on their pages; the paralegal can also upload what they sent another way (e.g. email). */
import { type Case, type CaseDoc, type Slot, type SlotStatus, type State, TODAY, type User } from "./data";

/** Reasons a paralegal often rejects a document with. They can also type their own. */
export const REJECT_REASONS = [
  "Blurry or hard to read",
  "Wrong document",
  "Page missing or cut off",
  "Expired",
  "Name doesn't match the passport",
];

/** Who uploads for the applicant or employer and reviews documents: the case's paralegal, or the firm admin. */
export function canHandleDocs(c: Case, user: User): boolean {
  return user.role === "firm_admin" || (user.role === "paralegal" && c.paralegal_id === user.user_id);
}

/** The applicant or the employer's signatory, for their own lines on their own case. */
export function isOwnLine(c: Case, slot: Slot, user: User): boolean {
  if (user.role === "applicant") return slot.uploaded_by === "applicant" && c.applicant_id === user.applicant_id;
  if (user.role === "employer_signatory") return slot.uploaded_by === "employer" && c.employer_id === user.employer_id;
  return false;
}

/** Files can be added while the case is collecting documents. */
export function canUploadTo(c: Case, slot: Slot, user: User): boolean {
  return (
    (canHandleDocs(c, user) || isOwnLine(c, slot, user)) &&
    c.stage === "documents_intake" &&
    c.side_state !== "on_hold" &&
    slot.status !== "accepted" &&
    slot.status !== "not_required_import" &&
    // The applicant or employer can't add a second file while one is waiting for the firm to look at it.
    (canHandleDocs(c, user) || slot.status !== "needs_review")
  );
}

export function canReview(c: Case, doc: CaseDoc, user: User): boolean {
  return canHandleDocs(c, user) && doc.expected_status === "needs_review" && c.side_state !== "on_hold";
}

/** A checklist line's status from its files: any accepted file, else one waiting for review, else rejected. */
function slotStatus(docs: CaseDoc[], current: SlotStatus): SlotStatus {
  if (docs.length === 0) return current;
  if (docs.some((d) => d.expected_status === "accepted")) return "accepted";
  if (docs.some((d) => d.expected_status === "needs_review")) return "needs_review";
  return "rejected";
}

function withSlotStatus(state: State, caseId: string, slotKey: string, docs: CaseDoc[]): Slot[] {
  return state.checklist.map((s) =>
    s.case_id === caseId && s.slot === slotKey ? { ...s, status: slotStatus(docs.filter((d) => d.case_id === caseId && d.slot === slotKey), s.status) } : s,
  );
}

function note(state: State, c: Case, user: User, at: string, text: string): State["events"] {
  return [
    ...state.events,
    { event_id: `EV-L${Date.now()}`, case_id: c.case_id, at, from_stage: c.stage, to_stage: c.stage, actor_user_id: user.user_id, actor_role: user.role, note: text },
  ];
}

/** Adds an uploaded file to a checklist line; it waits for review. */
export function applyUpload(state: State, caseId: string, slotKey: string, docId: string, fileName: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const slot = state.checklist.find((s) => s.case_id === caseId && s.slot === slotKey);
  if (!c || !slot || !canUploadTo(c, slot, user)) return state;
  const doc: CaseDoc = {
    doc_id: docId,
    file: `uploads/${fileName}`,
    doc_type: slot.doc_type,
    case_id: caseId,
    slot: slotKey,
    uploaded_by: slot.uploaded_by,
    uploaded_at: TODAY,
    expected_status: "needs_review",
    review_reason: "",
    fields: {},
    local: true,
    uploaded_by_user: user.user_id,
  };
  const docs = [...state.docs, doc];
  return {
    ...state,
    docs,
    checklist: withSlotStatus(state, caseId, slotKey, docs),
    events: note(state, c, user, at, canHandleDocs(c, user) ? `Uploaded for the ${slot.uploaded_by}: ${slot.label} (${fileName})` : `Uploaded by the ${slot.uploaded_by}: ${slot.label} (${fileName})`),
  };
}

/** Accepts a file, or rejects it with a reason; the checklist line follows. A rejected line goes back to the
 * applicant or employer to upload again. */
export function applyReview(state: State, caseId: string, docId: string, accept: boolean, reason: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const doc = state.docs.find((d) => d.doc_id === docId && d.case_id === caseId);
  if (!c || !doc || !canReview(c, doc, user)) return state;
  if (!accept && !reason.trim()) return state;
  const slot = state.checklist.find((s) => s.case_id === caseId && s.slot === doc.slot);
  const label = slot?.label ?? doc.doc_type;
  const reviewed: CaseDoc = {
    ...doc,
    expected_status: accept ? "accepted" : "rejected",
    // A note that put the file in review (e.g. a name mismatch) stays visible until the file is accepted.
    review_reason: accept ? "" : reason.trim(),
    reviewed_by: user.user_id,
    reviewed_on: TODAY,
  };
  const docs = state.docs.map((d) => (d.doc_id === docId ? reviewed : d));
  return {
    ...state,
    docs,
    checklist: withSlotStatus(state, caseId, doc.slot, docs),
    events: note(state, c, user, at, accept ? `Accepted: ${label}` : `Rejected: ${label}. ${reason.trim().replace(/\.$/, "")}. Asked the ${doc.uploaded_by.replace("_", " ")} for a new one`),
  };
}
