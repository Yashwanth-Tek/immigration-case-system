/** The immigration case model and the sample data it starts from (dummy-data/, all synthetic).
 * Everything the screens show comes from here; store.tsx keeps a working copy in this browser. */
import manifestJson from "../../dummy-data/manifest.json";
import dataset from "../../dummy-data/data/dataset.json";
import checklistsCsv from "../../dummy-data/data/checklists.csv?raw";
import envelopesCsv from "../../dummy-data/data/signature_envelopes.csv?raw";
import reviewsCsv from "../../dummy-data/data/reviews.csv?raw";
import stageEventsCsv from "../../dummy-data/data/stage_events.csv?raw";
import { parseCsv } from "./csv";

// ---------------------------------------------------------------- stages

export type Stage =
  | "documents_intake"
  | "forms_filled"
  | "under_review"
  | "sent_for_signing"
  | "signed"
  | "submitted_to_uscis"
  | "uscis_processing"
  | "decision";

export const STAGE_ORDER: Stage[] = [
  "documents_intake",
  "forms_filled",
  "under_review",
  "sent_for_signing",
  "signed",
  "submitted_to_uscis",
  "uscis_processing",
  "decision",
];

export const STAGES: Record<Stage, { label: string; short: string; hint: string }> = {
  documents_intake: { label: "Documents intake", short: "Intake", hint: "Applicant and employer upload the checklist" },
  forms_filled: { label: "Forms filled", short: "Forms", hint: "The I-129 draft is filled from the documents" },
  under_review: { label: "Under review", short: "Review", hint: "Paralegal, applicant, then attorney check the draft" },
  sent_for_signing: { label: "Sent for signing", short: "Signing", hint: "One envelope per signer" },
  signed: { label: "Signed", short: "Signed", hint: "Ready to file with USCIS" },
  submitted_to_uscis: { label: "Submitted to USCIS", short: "Filed", hint: "Waiting for the receipt notice" },
  uscis_processing: { label: "USCIS processing", short: "USCIS", hint: "Status checks, RFE if one comes" },
  decision: { label: "Decision", short: "Decision", hint: "Approved or denied" },
};

/** States a case can be in on top of its stage. */
export type SideState = "" | "needs_revision" | "on_hold" | "rfe_received" | "rfe_responded" | "approved" | "denied";

export const SIDE_STATES: Record<Exclude<SideState, "">, { label: string; tone: Tone }> = {
  needs_revision: { label: "Needs revision", tone: "amber" },
  on_hold: { label: "On hold", tone: "grey" },
  rfe_received: { label: "RFE received", tone: "red" },
  rfe_responded: { label: "RFE answered", tone: "violet" },
  approved: { label: "Approved", tone: "green" },
  denied: { label: "Denied", tone: "red" },
};

export type Tone = "blue" | "amber" | "green" | "red" | "violet" | "grey" | "teal";

// ---------------------------------------------------------------- people

export type Role = "firm_admin" | "attorney" | "paralegal" | "employer_signatory" | "applicant";

export const ROLES: Record<Role, { label: string; group: string }> = {
  firm_admin: { label: "Firm admin", group: "Firm admins" },
  attorney: { label: "Attorney", group: "Attorneys" },
  paralegal: { label: "Paralegal", group: "Paralegals" },
  employer_signatory: { label: "Employer signatory", group: "Employer signatories" },
  applicant: { label: "Applicant", group: "Applicants (invited)" },
};

export type User = {
  user_id: string;
  name: string;
  email: string;
  role: Role;
  title: string;
  employer_id: string;
  applicant_id: string;
};

export type Employer = {
  name: string;
  fein: string;
  naics: string;
  address: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  signatory: string;
  signatory_title: string;
  employees: number;
};

export type Applicant = {
  applicant_id: string;
  first_name: string;
  middle_name: string;
  last_name: string;
  sex: string;
  date_of_birth: string;
  city_of_birth: string;
  country_of_birth: string;
  citizenship: string;
  email: string;
  phone: string;
  passport_number: string;
  passport_country: string;
  passport_issue_date: string;
  passport_expiry_date: string;
  in_us: boolean;
  current_status: string;
  i94_number: string;
  last_entry_date: string;
  i94_admit_until: string;
  us_address: string;
  degree_level: string;
  degree_field: string;
  degree_institution: string;
  former_name: string;
};

// ---------------------------------------------------------------- cases

export type VisaType = "H1B_NEW" | "H1B_EXT" | "L1A" | "O1A";

export const VISA_TYPES: Record<VisaType, string> = {
  H1B_NEW: "H-1B new",
  H1B_EXT: "H-1B extension",
  L1A: "L-1A",
  O1A: "O-1A",
};

export type Case = {
  case_id: string;
  visa_type: VisaType;
  visa_label: string;
  form: string;
  classification: string;
  applicant_id: string;
  employer_id: string;
  attorney_id: string;
  paralegal_id: string;
  stage: Stage;
  side_state: SideState;
  source: "new" | "import";
  opened_on: string;
  stage_entered_on: string;
  requested_action: string;
  job_title: string;
  soc_code: string;
  annual_wage: number;
  worksite: string;
  requested_start: string;
  requested_end: string;
  premium_processing: boolean;
  receipt_number: string;
  receipt_date: string;
  decision: string;
  decision_date: string;
  valid_from: string;
  valid_to: string;
  rfe_due: string;
  note: string;
  /** Filing with USCIS (stage 5 to 6), recorded in this app. */
  filed_on?: string;
  filed_by?: string;
  filing_method?: string;
  /** Courier tracking number, or the online filing confirmation. */
  filing_ref?: string;
};

export type SlotStatus = "accepted" | "needs_review" | "rejected" | "not_uploaded" | "not_required_import";

export const SLOT_STATUS: Record<SlotStatus, { label: string; tone: Tone }> = {
  accepted: { label: "Accepted", tone: "green" },
  needs_review: { label: "Needs review", tone: "amber" },
  rejected: { label: "Rejected", tone: "red" },
  not_uploaded: { label: "Not uploaded", tone: "grey" },
  not_required_import: { label: "Not needed (imported)", tone: "grey" },
};

/** One line of a case's document checklist. */
export type Slot = {
  case_id: string;
  slot: string;
  doc_type: string;
  label: string;
  uploaded_by: "applicant" | "employer";
  rule: string;
  status: SlotStatus;
};

/** A file uploaded to a case (the sample files in dummy-data/documents). */
export type CaseDoc = {
  doc_id: string;
  file: string;
  doc_type: string;
  case_id: string;
  slot: string;
  uploaded_by: string;
  uploaded_at: string;
  expected_status: "accepted" | "needs_review" | "rejected";
  review_reason: string;
  fields: Record<string, string | number | boolean>;
  /** Uploaded in this browser: the file is in IndexedDB (files.ts), not in dummy-data. */
  local?: boolean;
  /** The firm person who uploaded it for the applicant or employer. */
  uploaded_by_user?: string;
  reviewed_by?: string;
  reviewed_on?: string;
};

export type StageEvent = {
  event_id: string;
  case_id: string;
  at: string;
  from_stage: string;
  to_stage: string;
  actor_user_id: string;
  actor_role: string;
  note: string;
};

export type Review = {
  case_id: string;
  step: number;
  reviewer_user_id: string;
  reviewer_role: string;
  decision: "approved" | "changes_requested" | "pending";
  at: string;
  comment: string;
  /** The draft version this decision was on (sample reviews are on version 1). */
  draft_version?: number;
  /** For an applicant's answer that came another way (not on their own page): who at the firm recorded it, and how. */
  recorded_by?: string;
  channel?: string;
};

export type Envelope = {
  envelope_id: string;
  case_id: string;
  signer_user_id: string;
  signer_role: string;
  documents: string;
  sent_at: string;
  signed_at: string;
  status: "sent" | "signed";
  /** How it was signed in this app: by the signer on their own page, or a signed copy recorded by the firm. */
  signed_via?: "own_page" | "recorded";
  recorded_by?: string;
  /** What the signer typed as their signature, or the firm's note on a recorded copy. */
  signature?: string;
};

/** Something USCIS did, as read from its case status portal. Entries logged in this app say who logged them. */
export type UscisEvent = {
  case_id: string;
  receipt_number: string;
  date: string;
  event: string;
  detail: string;
  logged_by?: string;
  note?: string;
  notice_file?: string;
};

/** Someone at the firm looked the case up on the USCIS portal. There's no USCIS API, so this is how status is tracked:
 * result is the status they logged, or "no_change". */
export type StatusCheck = {
  check_id: string;
  case_id: string;
  checked_on: string;
  at: string;
  by: string;
  result: string;
  note: string;
}

export type Rfe = {
  rfe_id: string;
  case_id: string;
  issued_on: string;
  response_due: string;
  topic: string;
  issues: string;
  responded_on: string;
  status: "open" | "responded";
  /** The attorney's response, built up in this app: evidence to gather, then the response sent to USCIS. */
  evidence?: { item: string; done: boolean; by: string }[];
  sent_by?: string;
  sent_method?: string;
  response_received_on?: string;
  response_file?: string;
  response_note?: string;
};

export type CrossCheck = { check: string; result: "pass" | "warn" | "fail"; detail: string };

export type FormDraft = {
  case_id: string;
  form: string;
  version: number;
  generated_on: string;
  fields: Record<string, string | number | boolean>;
  cross_checks: CrossCheck[];
  created_by?: string;
  /** What this version changed from the one before. */
  changes?: { field: string; from: string; to: string }[];
  /** Failed checks someone decided to go ahead with, and why. Carried to later versions. */
  overrides?: Record<string, { note: string; by: string; on: string }>;
};

/** One line of a visa type's document checklist template (dummy-data/data/checklists.csv; the admin can change them). */
export type Template = {
  visa_type: VisaType;
  form: string;
  visa_label: string;
  doc_type: string;
  label: string;
  uploaded_by: "applicant" | "employer";
  /** required, required_x2 (two of them), or if_in_us (only for an applicant in the US). */
  rule: string;
};

export type AddedEmployer = Employer & { employer_id: string };

/** Everything in the app's working copy. */
export type State = {
  cases: Case[];
  checklist: Slot[];
  docs: CaseDoc[];
  events: StageEvent[];
  reviews: Review[];
  envelopes: Envelope[];
  uscis: UscisEvent[];
  rfes: Rfe[];
  drafts: FormDraft[];
  checks: StatusCheck[];
  /** Applicants added with a new case in this browser (the sample's own are in APPLICANTS). */
  addedApplicants: Applicant[];
  /** Checklist templates per visa type. New cases copy their checklist from these. */
  templates: Template[];
  /** People and employers the firm admin added in this browser (the sample's own are in USERS and EMPLOYERS). */
  addedUsers: User[];
  addedEmployers: AddedEmployer[];
};

// ---------------------------------------------------------------- sample data

/** The sample data was built for this day; deadlines and "days ago" count from it, not from the real clock. */
export const TODAY: string = dataset.today;
export const FIRM = dataset.firm;
const SAMPLE_USERS = dataset.users as User[];
const SAMPLE_EMPLOYERS = dataset.employers as unknown as Record<string, Employer>;
/** Everyone and every employer: the sample's, plus any the firm admin added (kept in step by syncAdded). */
export const USERS: User[] = [...SAMPLE_USERS];
export const EMPLOYERS: Record<string, Employer> = { ...SAMPLE_EMPLOYERS };

/** Puts people and employers added in this browser into USERS and EMPLOYERS, so every lookup finds them. The store
 * calls this whenever the working copy changes. */
export function syncAdded(state: State): void {
  USERS.splice(0, USERS.length, ...SAMPLE_USERS, ...state.addedUsers.filter((u) => !SAMPLE_USERS.some((x) => x.user_id === u.user_id)));
  for (const key of Object.keys(EMPLOYERS)) if (!(key in SAMPLE_EMPLOYERS)) delete EMPLOYERS[key];
  for (const { employer_id, ...e } of state.addedEmployers) if (!(employer_id in SAMPLE_EMPLOYERS)) EMPLOYERS[employer_id] = e;
}
export const APPLICANTS = dataset.applicants as unknown as Record<string, Applicant>;
export const DOC_LABELS = dataset.doc_labels as Record<string, string>;

/** Earlier portal checks on the filed cases. Made up for the sample (the dataset has none), so "Status checks due" has something to show. */
const SAMPLE_CHECKS: StatusCheck[] = [
  { check_id: "CHK-S1", case_id: "IM-0917", checked_on: "2026-11-30", at: "2026-11-30T10:15:00", by: "U05", result: "no_change", note: "" },
  { check_id: "CHK-S2", case_id: "IM-0973", checked_on: "2026-11-28", at: "2026-11-28T09:40:00", by: "U04", result: "no_change", note: "" },
  { check_id: "CHK-S3", case_id: "IM-0988", checked_on: "2026-12-05", at: "2026-12-05T16:05:00", by: "U04", result: "no_change", note: "Premium clock running" },
  { check_id: "CHK-S4", case_id: "IM-1012", checked_on: "2026-12-07", at: "2026-12-07T11:20:00", by: "U05", result: "no_change", note: "Portal shows case received" },
];

export function seedState(): State {
  return structuredClone({
    cases: dataset.cases as unknown as Case[],
    checklist: dataset.checklist as Slot[],
    docs: (manifestJson as unknown as CaseDoc[]).filter((d) => d.case_id !== ""),
    events: parseCsv(stageEventsCsv) as unknown as StageEvent[],
    reviews: parseCsv(reviewsCsv).map((r) => ({ ...r, step: Number(r.step) })) as unknown as Review[],
    envelopes: parseCsv(envelopesCsv) as unknown as Envelope[],
    uscis: dataset.uscis_events as UscisEvent[],
    rfes: dataset.rfes as Rfe[],
    drafts: dataset.form_drafts as unknown as FormDraft[],
    checks: SAMPLE_CHECKS,
    addedApplicants: [],
    templates: parseCsv(checklistsCsv) as unknown as Template[],
    addedUsers: [],
    addedEmployers: [],
  });
}

// ---------------------------------------------------------------- lookups

export function userById(id: string): User | undefined {
  return USERS.find((u) => u.user_id === id);
}

/** An applicant from the sample, or one added with a new case. */
export function applicantOf(state: State, id: string): Applicant | undefined {
  return APPLICANTS[id] ?? state.addedApplicants.find((a) => a.applicant_id === id);
}

export function applicantName(a: Applicant | undefined): string {
  return a ? `${a.first_name} ${a.last_name}` : "Unknown applicant";
}

export const STAFF_ROLES: Role[] = ["firm_admin", "attorney", "paralegal"];

export function isStaff(user: User): boolean {
  return STAFF_ROLES.includes(user.role);
}

/** The employer's signatory and the applicant as people who sign in. */
export function signatoryOf(employerId: string): User | undefined {
  return USERS.find((u) => u.role === "employer_signatory" && u.employer_id === employerId);
}

export function applicantUserOf(applicantId: string): User | undefined {
  return USERS.find((u) => u.role === "applicant" && u.applicant_id === applicantId);
}

export function stageNumber(stage: Stage): number {
  return STAGE_ORDER.indexOf(stage) + 1;
}

/** Where a sample file is served from (vite.config.ts serves dummy-data/documents at the root). */
export function docUrl(doc: CaseDoc): string {
  return "/" + doc.file.replace(/^documents\//, "");
}
