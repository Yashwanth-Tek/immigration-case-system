/** The firm's standard document lists, one per case type: the lists in the dummy data set's checklists.csv. A firm
 * admin sets them up once under Admin; the workflow engine keeps them, and each new case copies the active one. */
import type { ChecklistItem } from "./api";

const doc = (document_type: string, label: string, required = true): ChecklistItem => ({ document_type, label, required });

const PASSPORT = doc("passport", "Passport bio page");
const I94 = doc("i94", "I-94 arrival record");
const DEGREE = doc("degree", "Degree certificate");
const RESUME = doc("resume", "Resume / CV");
const PAYSTUB = doc("paystub", "Recent pay stub");
const PRIOR_I797 = doc("prior_i797", "Prior USCIS approval notice (I-797)");
const OFFER = doc("offer_letter", "Offer letter");
const EMPLOYMENT = doc("employment_letter", "Employment verification / support letter");

export type StandardChecklist = { case_type: string; name: string; items: ChecklistItem[] };

export const STANDARD_CHECKLISTS: StandardChecklist[] = [
  { case_type: "h1b-new", name: "H-1B new petition (change of status)", items: [PASSPORT, I94, DEGREE, RESUME, PAYSTUB, PRIOR_I797, OFFER, EMPLOYMENT] },
  { case_type: "h1b-extension", name: "H-1B extension (same employer)", items: [PASSPORT, I94, PRIOR_I797, PAYSTUB, EMPLOYMENT] },
  { case_type: "l1a", name: "L-1A intracompany transferee (manager)", items: [PASSPORT, RESUME, DEGREE, EMPLOYMENT, OFFER] },
  {
    case_type: "o1a",
    name: "O-1A extraordinary ability",
    items: [
      PASSPORT,
      doc("i94", "I-94 arrival record (if in the US)", false),
      RESUME,
      DEGREE,
      doc("recommendation_letter", "Expert recommendation letter 1"),
      doc("recommendation_letter", "Expert recommendation letter 2"),
      OFFER,
    ],
  },
];

/** The documents the employer's signatory uploads; the applicant uploads the rest. The engine's own rule
 * (EMPLOYER_DOCUMENTS in its case builder), repeated here to show who is asked for what. */
const FROM_EMPLOYER = new Set(["offer_letter", "employment_letter", "recommendation_letter"]);

export function fromEmployer(item: { document_type: string }): boolean {
  return FROM_EMPLOYER.has(item.document_type);
}
