# Immigration case system: dummy data

Synthetic test data for the immigration case system built on S3 ECM, the workflow engine, Cognito/RBAC and the UI. It covers the same cases as the "Immigration Case Workflow" walkthrough: IM-1039 Moreau, IM-1042 Sharma, IM-1043 Okafor, IM-1036 Haddad, IM-0917 Tanaka and IM-0899 Silva.

> **No real people or records.** Everything here is made up:
> - the firm (Northgate Immigration LLP), the five employers, the universities and the people
> - the passport, I-94 and A-numbers
> - the receipt numbers, which use the fake `TST` prefix
> - the FEINs, which start with `00-`, a prefix that is never issued
> - the phone numbers (555-01xx) and the email and web domains (example.com)
>
> Every page and photo carries a "SYNTHETIC SAMPLE - NOT A REAL DOCUMENT" watermark. The USCIS-style notices say "not issued by USCIS", the I-94 printouts say "not issued by CBP", and the passports say "not a travel document".

## What's here

| Path | What it is |
|---|---|
| `data/cases.csv` | 24 cases: stage, side state, visa type, people, dates, receipt number, decision, scenario |
| `data/applicants.csv` | 24 applicants: identity, passport, I-94, status, degree |
| `data/employers.csv` | 5 petitioning employers with signatory |
| `data/users.csv` | 34 Cognito users with their group: firm_admin, attorney, paralegal, employer_signatory, applicant |
| `data/checklists.csv` | Required documents per visa type (H1B_NEW, H1B_EXT, L1A, O1A) |
| `data/case_documents_checklist.csv` | Each case's checklist slots and their status (accepted / needs_review / rejected / not_uploaded) |
| `data/stage_events.csv` | Workflow history: every stage move with who did it and when |
| `data/reviews.csv` | Review steps: paralegal → applicant → attorney, with decisions and comments |
| `data/signature_envelopes.csv` | One envelope per signer (employer, applicant, attorney) |
| `data/uscis_events.csv` | Receipt, RFE, RFE response, approval and denial events |
| `data/rfes.csv` | The 2 RFEs: one answered, one open |
| `data/form_drafts.json` | The I-129 fields the AI should fill for each case from stage 2 on, plus the cross-check results (the answer key) |
| `data/dataset.json` | Everything above in one nested file |
| `documents/01-passport` … `14-unknown` | 159 documents. Passports and the driving licence are phone-photo JPEGs; the rest are scan-style PDFs |
| `manifest.csv` | One row per file: type, case, slot, who uploaded it and when, expected status, review reason, S3 key |
| `manifest.json` | The same rows plus `fields`, the values a reader should pull out of each document (the answer key) |
| `test-scenarios.csv` | 30 test scenarios with expected results |
| `scripts/` | The two scripts that rebuild everything |

## Cases by stage

| Stage | Cases | Built-in scenarios |
|---|---|---|
| 1 Documents intake | IM-1039, IM-1044, IM-1045, IM-1046 | Missing documents, an expired passport, a brand-new case, a blurry passport photo, and a driving licence uploaded in the passport slot |
| 2 Forms filled | IM-1033, IM-1040, IM-1041, IM-1047 | Revision needed (the AI swapped the day and month of birth), a passport that expires soon, a degree in a former name, an applicant abroad |
| 3 Under review | IM-1024, IM-1030, IM-1042 | On hold, an I-94 that ends soon, waiting on attorney sign-off |
| 4 Sent for signing | IM-1027, IM-1043 | Waiting on the applicant; waiting on the employer |
| 5 Signed | IM-1018, IM-1021 | Ready to file; consular notification |
| 6 Submitted to USCIS | IM-1012, IM-1036 | Receipt logged; waiting on the receipt |
| 7 USCIS processing | IM-0917, IM-0958, IM-0973, IM-0988 | Imported with its RFE answered, an RFE open, an extension pending, premium processing |
| 8 Decision | IM-0899, IM-0934, IM-0941 | Imported approval, an approval, a denial |

The visa types are H-1B new (16 cases), H-1B extension (3), L-1A (3) and O-1A (2). All of them use Form I-129. H-1B is only an example: the first visa type hasn't been decided yet.

## Documents by type

| Type | Files | Notes |
|---|---|---|
| Passport | 23 | Bio page with a valid MRZ (ICAO check digits). **1 expired** (IM-1044) and **1 too blurry** (IM-1046) |
| I-94 | 17 | F-1 cases show "D/S"; the H-1B ones show a date |
| Degree | 17 | **1 in a former name** (IM-1041, Meilin Wu) |
| Resume | 18 | |
| Pay stub | 15 | F-1 students show no Social Security or Medicare deductions |
| Prior I-797 | 16 | OPT EAD approvals (I-765) for H-1B new cases; earlier H-1B approvals for extensions |
| Offer letter | 17 | Signed by the employer and the applicant |
| Employment letter | 17 | Support letter (H-1B new), verification (extension), or employment abroad from the foreign affiliate (L-1A) |
| Recommendation letter | 4 | Two per O-1A case. IM-0958's first letter is from a collaborator, which is the weakness its RFE points at |
| Receipt notice | 7 | |
| Approval notice | 2 | |
| RFE notice | 2 | |
| Denial notice | 1 | |
| Unknown | 3 | A driving licence in the passport slot, a utility bill, and a blank page |

**6 files should not pass automatically:** 2 go to review and 4 are rejected. See `expected_status` and `review_reason` in the manifest.

## Testing tips

- File names show the case and the document type. When you test the classifier, upload copies with neutral names (for example `doc-001.pdf`) so the name doesn't give away the answer.
- The PDFs are images, like real scans, so they need OCR.
- Dates in the data are ISO (`YYYY-MM-DD`). The documents print them the way the real ones do: `MM/DD/YYYY` on USCIS-style notices and letters, and `DD MMM YYYY` on passports.
- "Today" in the data is 8 Dec 2026. Deadlines and "waiting" states are relative to that date.
- `ecm_folder` and `s3_key` follow `s3://ecm-immigration-dev/tenants/northgate/cases/<case>/`. Change the bucket to match the dev tenant.

## Rebuilding

Generated tables, manifests, and documents are local fixtures. Build them only when you need the sample workspace.
You need Python 3.12, Pillow and the Windows fonts. Both scripts use fixed seeds, so they produce the same output every time.

From the repository root, run these commands.

```sh
python -I dummy-data/scripts/build_tables.py dummy-data
python -I dummy-data/scripts/make_documents.py dummy-data
```

`make_documents.py` deletes and rebuilds `documents/` on each run. It takes about 2 minutes.
