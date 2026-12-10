/** The applicant's and employer's own pages (Phase 5): their cases, and in plain words where each one is and what it
 * needs from them. */
import { type Case, type Slot, type State, type Tone, type User } from "./data";
import { canApplicantAnswer } from "./review";
import { plural } from "./rules";
import { day } from "./ui";

export function isOutside(user: User): boolean {
  return user.role === "applicant" || user.role === "employer_signatory";
}

/** The cases this person sees: the applicant's own, or every case for the employer. */
export function portalCases(state: State, user: User): Case[] {
  if (user.role === "applicant") return state.cases.filter((c) => c.applicant_id === user.applicant_id);
  if (user.role === "employer_signatory") return state.cases.filter((c) => c.employer_id === user.employer_id);
  return [];
}

export function canSeeInPortal(c: Case, user: User): boolean {
  return (user.role === "applicant" && c.applicant_id === user.applicant_id) || (user.role === "employer_signatory" && c.employer_id === user.employer_id);
}

/** The checklist lines this person uploads. */
export function ownLines(c: Case, state: State, user: User): Slot[] {
  const by = user.role === "applicant" ? "applicant" : "employer";
  return state.checklist.filter((s) => s.case_id === c.case_id && s.uploaded_by === by);
}

export type PortalStatus = { title: string; detail: string; tone: Tone; needsYou: boolean };

export function portalStatus(c: Case, state: State, user: User): PortalStatus {
  if (c.side_state === "on_hold") return { title: "Paused by the firm", detail: "Your attorney has paused this case for now. They'll be in touch.", tone: "grey", needsYou: false };
  const other = user.role === "applicant" ? "the employer" : "the applicant";
  switch (c.stage) {
    case "documents_intake": {
      const mine = ownLines(c, state, user);
      const toDo = mine.filter((s) => s.status === "not_uploaded" || s.status === "rejected");
      const rejected = toDo.filter((s) => s.status === "rejected").length;
      if (toDo.length)
        return {
          title: `Upload ${plural(toDo.length, "document")}`,
          detail: rejected ? `${plural(rejected, "document")} need a new copy: see why below.` : "The firm needs these to prepare the petition.",
          tone: "blue",
          needsYou: true,
        };
      if (mine.some((s) => s.status === "needs_review")) return { title: "The firm is checking your documents", detail: "You'll hear if anything needs a new copy.", tone: "teal", needsYou: false };
      const all = state.checklist.filter((s) => s.case_id === c.case_id);
      if (all.some((s) => s.status !== "accepted")) return { title: `Your documents are in`, detail: `Waiting on ${other}'s documents.`, tone: "teal", needsYou: false };
      return { title: "All documents are in", detail: "The firm is preparing the petition.", tone: "teal", needsYou: false };
    }
    case "forms_filled":
      return { title: "The firm is preparing the petition", detail: "The I-129 form is being filled in and checked against your documents.", tone: "teal", needsYou: false };
    case "under_review":
      if (canApplicantAnswer(c, state, user)) return { title: "Check your details", detail: "Make sure the details on the petition are right, then confirm.", tone: "blue", needsYou: true };
      return { title: "The petition is being reviewed", detail: "Your attorney approves it before it's sent for signatures.", tone: "teal", needsYou: false };
    case "sent_for_signing": {
      const mine = state.envelopes.filter((e) => e.case_id === c.case_id && e.signer_user_id === user.user_id && e.status === "sent");
      if (mine.length) return { title: "Sign the documents", detail: mine.map((e) => e.documents).join("; "), tone: "blue", needsYou: true };
      return { title: "Waiting for signatures", detail: "You've signed. Waiting for the others.", tone: "teal", needsYou: false };
    }
    case "signed":
      return { title: "Signed", detail: "The firm files the petition with USCIS next.", tone: "teal", needsYou: false };
    case "submitted_to_uscis":
      return { title: "Filed with USCIS", detail: `Filed${c.filed_on ? ` on ${day(c.filed_on)}` : ""}. Waiting for the receipt notice.`, tone: "violet", needsYou: false };
    case "uscis_processing":
      if (c.side_state === "rfe_received")
        return { title: "USCIS asked for more evidence", detail: `Your attorney is preparing the answer${c.rfe_due ? `, due ${day(c.rfe_due)}` : ""}. They'll ask if they need anything from you.`, tone: "amber", needsYou: false };
      if (c.side_state === "rfe_responded") return { title: "Answer sent to USCIS", detail: "Waiting for USCIS to decide.", tone: "violet", needsYou: false };
      return { title: "USCIS is processing it", detail: `Receipt number ${c.receipt_number}${c.premium_processing ? ", premium processing" : ""}.`, tone: "violet", needsYou: false };
    case "decision":
      return c.decision === "approved"
        ? { title: "Approved", detail: c.valid_from ? `Valid ${day(c.valid_from)} to ${day(c.valid_to)}.` : "USCIS approved the petition.", tone: "green", needsYou: false }
        : { title: "Denied", detail: "Your attorney will talk you through the options.", tone: "red", needsYou: false };
  }
}

/** The draft fields the applicant checks: their own details, passport and travel, and the job. */
export const APPLICANT_CHECK_GROUPS = ["Beneficiary", "Passport and travel", "Job and dates"];
