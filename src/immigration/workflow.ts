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

export type Tone = "blue" | "amber" | "green" | "red" | "violet" | "grey" | "teal";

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

export type Role = "firm_admin" | "attorney" | "paralegal" | "employer_signatory" | "applicant";
export type Waiter = Role | "uscis" | "nobody";

export const WAITER_LABEL: Record<Waiter, string> = {
  firm_admin: "Firm admin",
  attorney: "Attorney",
  paralegal: "Paralegal",
  employer_signatory: "Employer",
  applicant: "Applicant",
  uscis: "USCIS",
  nobody: "Closed",
};
