/** Stages 2 to 4: filling the I-129, editing it, and the three review steps (paralegal, applicant, attorney).
 * Asking for changes at any step sends the case back to Forms filled, marked Needs revision. The attorney's
 * approval sends it for signing. */
import { applicantUserOf, type Case, type Envelope, type FormDraft, type Review, signatoryOf, type StageEvent, type State, TODAY, type User, userById } from "./data";
import { canHandleDocs } from "./docs";
import { blockers, buildFields, crossChecks, type FieldValue, FIELDS, latestDraft } from "./draft";

export type StepState = { step: number; role: "paralegal" | "applicant" | "attorney"; label: string; review?: Review };

const STEP_ROLES: StepState["role"][] = ["paralegal", "applicant", "attorney"];
const STEP_LABELS = ["Paralegal check", "Applicant check", "Attorney approval"];

/** Ways an applicant's answer can come in other than on their own page. */
export const CHANNELS = ["Email", "Phone", "In person"];

/** Reviews on the latest draft version. Earlier rounds stay in the timeline. */
export function currentReviews(c: Case, state: State): Review[] {
  const version = latestDraft(c, state)?.version ?? 1;
  return state.reviews.filter((r) => r.case_id === c.case_id && (r.draft_version ?? 1) === version);
}

export function reviewSteps(c: Case, state: State): StepState[] {
  const reviews = currentReviews(c, state);
  return STEP_ROLES.map((role, i) => ({
    step: i + 1,
    role,
    label: STEP_LABELS[i],
    review: reviews.filter((r) => r.step === i + 1 && r.decision !== "pending").pop(),
  }));
}

/** The step waiting for a decision now, if the case is in review. */
export function nextStep(c: Case, state: State): StepState | null {
  if (c.stage !== "forms_filled" && c.stage !== "under_review") return null;
  const steps = reviewSteps(c, state);
  // Back in Forms filled, a new round starts at step 1.
  if (c.stage === "forms_filled") return steps[0];
  return steps.find((s) => s.review?.decision !== "approved") ?? null;
}

/** The comment from the latest request for changes, if the draft is being revised. */
export function changesAsked(c: Case, state: State): Review | null {
  if (c.side_state !== "needs_revision") return null;
  return (
    state.reviews
      .filter((r) => r.case_id === c.case_id && r.decision === "changes_requested")
      .sort((x, y) => (x.at || "").localeCompare(y.at || ""))
      .pop() ?? null
  );
}

const paused = (c: Case) => c.side_state === "on_hold";

/** What stops step 1: the draft's own blockers, and changes asked for but not saved yet. */
export function reviewBlockers(c: Case, state: State): string[] {
  const found = blockers(c, state);
  const asked = changesAsked(c, state);
  if (asked && (asked.draft_version ?? 1) === latestDraft(c, state)?.version) found.unshift("Save the requested changes as a new version first.");
  return found;
}

export function canFillForms(c: Case, state: State, user: User): boolean {
  const slots = state.checklist.filter((s) => s.case_id === c.case_id);
  return (
    canHandleDocs(c, user) &&
    !paused(c) &&
    c.stage === "documents_intake" &&
    !latestDraft(c, state) &&
    slots.length > 0 &&
    slots.every((s) => s.status === "accepted" || s.status === "not_required_import")
  );
}

export function canEditDraft(c: Case, state: State, user: User): boolean {
  return canHandleDocs(c, user) && !paused(c) && c.stage === "forms_filled" && !!latestDraft(c, state);
}

export function canApproveStep1(c: Case, state: State, user: User): boolean {
  return canHandleDocs(c, user) && !paused(c) && nextStep(c, state)?.step === 1;
}

export function canRecordApplicant(c: Case, state: State, user: User): boolean {
  return canHandleDocs(c, user) && !paused(c) && c.stage === "under_review" && nextStep(c, state)?.step === 2;
}

/** The applicant answers step 2 on their own page. */
export function canApplicantAnswer(c: Case, state: State, user: User): boolean {
  return user.role === "applicant" && user.applicant_id === c.applicant_id && !paused(c) && c.stage === "under_review" && nextStep(c, state)?.step === 2;
}

/** The attorney on the case gives the final approval. */
export function canAttorneyDecide(c: Case, state: State, user: User): boolean {
  return user.role === "attorney" && c.attorney_id === user.user_id && !paused(c) && c.stage === "under_review" && nextStep(c, state)?.step === 3;
}

// ---------------------------------------------------------------- changes to the state

function event(c: Case, user: User, at: string, to: string, note: string): StageEvent {
  return { event_id: `EV-L${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, case_id: c.case_id, at, from_stage: c.stage, to_stage: to, actor_user_id: user.user_id, actor_role: user.role, note };
}

function moveCase(state: State, c: Case, changes: Partial<Case>): Case[] {
  return state.cases.map((x) => (x.case_id === c.case_id ? { ...x, ...changes } : x));
}

/** Stage 1 to 2: the first draft, filled from the case, the employer and what was read from the documents. */
export function applyFillForms(state: State, caseId: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  if (!c || !canFillForms(c, state, user)) return state;
  const fields = buildFields(c, state);
  const draft: FormDraft = { case_id: caseId, form: c.form, version: 1, generated_on: TODAY, fields, cross_checks: crossChecks(c, state, fields), created_by: user.user_id };
  const blank = FIELDS.filter((f) => String(fields[f.key] ?? "") === "").length;
  return {
    ...state,
    drafts: [...state.drafts, draft],
    cases: moveCase(state, c, { stage: "forms_filled", stage_entered_on: TODAY }),
    events: [...state.events, event(c, user, at, "forms_filled", `I-129 draft v1 filled from the documents${blank ? `; ${blank} fields left blank` : ""}`)],
  };
}

const asText = (v: FieldValue | undefined) => (v === undefined ? "" : String(v));

/** Saves edited fields as a new draft version, noting what changed. Overrides carry over. */
export function applySaveDraft(state: State, caseId: string, edited: Record<string, string>, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const draft = c && latestDraft(c, state);
  if (!c || !draft || !canEditDraft(c, state, user)) return state;
  const fields: Record<string, FieldValue> = { ...draft.fields };
  const changes: { field: string; from: string; to: string }[] = [];
  for (const def of FIELDS) {
    if (!(def.key in edited)) continue;
    const text = edited[def.key].trim();
    if (text === asText(draft.fields[def.key]).trim()) continue;
    changes.push({ field: def.key, from: asText(draft.fields[def.key]), to: text });
    fields[def.key] = def.type === "number" && text !== "" && !Number.isNaN(Number(text.replace(/[$,]/g, ""))) ? Number(text.replace(/[$,]/g, "")) : text;
  }
  if (changes.length === 0) return state;
  const next: FormDraft = {
    case_id: caseId,
    form: draft.form,
    version: draft.version + 1,
    generated_on: TODAY,
    fields,
    cross_checks: crossChecks(c, state, fields),
    created_by: user.user_id,
    changes,
    overrides: draft.overrides,
  };
  const labels = changes.map((x) => FIELDS.find((f) => f.key === x.field)?.label ?? x.field).join(", ");
  return { ...state, drafts: [...state.drafts, next], events: [...state.events, event(c, user, at, c.stage, `Saved I-129 draft v${next.version}: changed ${labels}`)] };
}

/** Goes ahead despite a failed check (with the reason), or takes that back (empty note). */
export function applyOverride(state: State, caseId: string, check: string, note: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  const draft = c && latestDraft(c, state);
  if (!c || !draft || !canEditDraft(c, state, user)) return state;
  const overrides = { ...(draft.overrides ?? {}) };
  if (note.trim()) overrides[check] = { note: note.trim(), by: user.user_id, on: TODAY };
  else delete overrides[check];
  return {
    ...state,
    drafts: state.drafts.map((d) => (d === draft ? { ...d, overrides } : d)),
    events: [...state.events, event(c, user, at, c.stage, note.trim() ? `Went ahead despite a failed check (${check.replace(/_/g, " ")}): ${note.trim()}` : `Took back the override on ${check.replace(/_/g, " ")}`)],
  };
}

function review(c: Case, state: State, step: number, reviewer: string, role: string, decision: Review["decision"], comment: string, at: string, extra: Partial<Review> = {}): Review[] {
  const version = latestDraft(c, state)?.version ?? 1;
  // A "pending" placeholder for this step (sample data has some) gives way to the decision.
  const kept = state.reviews.filter((r) => !(r.case_id === c.case_id && r.step === step && r.decision === "pending" && (r.draft_version ?? 1) === version));
  return [...kept, { case_id: c.case_id, step, reviewer_user_id: reviewer, reviewer_role: role, decision, at, comment, draft_version: version, ...extra }];
}

/** Step 1: the paralegal approves the draft, and it goes for review (stage 3). */
export function applyApproveStep1(state: State, caseId: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  if (!c || !canApproveStep1(c, state, user) || reviewBlockers(c, state).length > 0) return state;
  const version = latestDraft(c, state)!.version;
  const moving = c.stage === "forms_filled";
  return {
    ...state,
    reviews: review(c, state, 1, user.user_id, "paralegal", "approved", "Fields checked against documents.", at),
    cases: moveCase(state, c, moving ? { stage: "under_review", side_state: "", stage_entered_on: TODAY } : {}),
    events: [...state.events, event(c, user, at, "under_review", `Approved I-129 draft v${version}; sent to the applicant to check`)],
  };
}

/** Step 2: the applicant confirmed the details, or asked for changes. They answer on their own page, or the
 * paralegal records an answer that came another way (email, phone, in person). */
export function applyApplicantAnswer(state: State, caseId: string, confirmed: boolean, comment: string, channel: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  if (!c || (!confirmed && !comment.trim())) return state;
  const self = canApplicantAnswer(c, state, user);
  if (!self && !canRecordApplicant(c, state, user)) return state;
  const applicantUser = applicantUserOf(c.applicant_id);
  const text = comment.trim() || "Details are correct.";
  const how = self ? "on their page" : channel.toLowerCase();
  const reviews = review(c, state, 2, applicantUser?.user_id ?? "", "applicant", confirmed ? "approved" : "changes_requested", text, at, self ? {} : { recorded_by: user.user_id, channel });
  // The review itself shows in the timeline, so a confirmation needs no extra event.
  if (confirmed) return { ...state, reviews };
  return {
    ...state,
    reviews,
    cases: moveCase(state, c, { stage: "forms_filled", side_state: "needs_revision", stage_entered_on: TODAY }),
    events: [...state.events, event(c, user, at, "forms_filled", `Applicant asked for changes (${how}): ${text}`)],
  };
}

/** Step 3: the attorney approves for signing (stage 4, one signature request per signer), or asks for changes. */
export function applyAttorneyDecision(state: State, caseId: string, approve: boolean, comment: string, user: User, at: string): State {
  const c = state.cases.find((x) => x.case_id === caseId);
  if (!c || !canAttorneyDecide(c, state, user) || (!approve && !comment.trim())) return state;
  const text = comment.trim() || "Approved for signing.";
  const reviews = review(c, state, 3, user.user_id, "attorney", approve ? "approved" : "changes_requested", text, at);
  if (!approve) {
    return {
      ...state,
      reviews,
      cases: moveCase(state, c, { stage: "forms_filled", side_state: "needs_revision", stage_entered_on: TODAY }),
      events: [...state.events, event(c, user, at, "forms_filled", `Attorney asked for changes: ${text}`)],
    };
  }
  const id = Date.now();
  const signatory = signatoryOf(c.employer_id);
  const applicantUser = applicantUserOf(c.applicant_id);
  const envelope = (n: number, signer: string, role: string, documents: string): Envelope => ({
    envelope_id: `ENV-L${id}-${n}`,
    case_id: c.case_id,
    signer_user_id: signer,
    signer_role: role,
    documents,
    sent_at: TODAY,
    signed_at: "",
    status: "sent",
  });
  return {
    ...state,
    reviews,
    envelopes: [
      ...state.envelopes,
      envelope(1, applicantUser?.user_id ?? "", "applicant", "G-28 client consent"),
      envelope(2, signatory?.user_id ?? "", "employer_signatory", "I-129 petitioner signature; G-28"),
      envelope(3, c.attorney_id, "attorney", "G-28 attorney signature"),
    ],
    cases: moveCase(state, c, { stage: "sent_for_signing", side_state: "", stage_entered_on: TODAY }),
    events: [
      ...state.events,
      event(c, user, at, "sent_for_signing", `Approved for signing${comment.trim() ? `: ${comment.trim()}` : ""}. Signature requests to the applicant, ${userById(signatory?.user_id ?? "")?.name ?? "the employer"} and ${user.name}`),
    ],
  };
}
