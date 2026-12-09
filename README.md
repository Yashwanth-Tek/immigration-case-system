# Immigration Case System (UI)

The staff screens for immigration cases: 8 stages from documents intake to the USCIS decision, plus cases imported
at stage 7 or 8. For now the UI runs on **sample data only**. It is not connected to ECM or the workflow engine, and
nothing leaves the browser. The backend is decided separately.

## Run it

```
npm install
npm run dev
```

Then open http://localhost:5185.

- **Working as** (top right) stands in for sign-in. Pick a person at the firm: Grace Lin (firm admin), Daniel Brooks
  or Maria Alvarez (attorneys), Tom Becker or Aisha Rahman (paralegals). Home shows what's waiting on that person.
- Changes are saved in this browser. **Reset sample data** in the yellow banner puts the sample back.
- Dates count from the sample's "today", 12/08/2026, so deadlines stay the same whatever the real date is.

## What's here (Phase 1)

| Screen | What it shows |
|---|---|
| Home `/` | What's waiting on you, cases by stage, dates to watch (RFE due, I-94 end, passport expiry), what's waiting on the applicant, the employer or USCIS. Switch between My cases and Whole firm. |
| Cases `/cases` | Every case with filters for stage, visa type, attorney, waiting on, status and search. Filters live in the URL. |
| Case `/cases/:id` | Stage bar, what it's waiting on, dates, draft cross-check problems, and tabs for Overview, Documents (checklist plus file viewer), Timeline and USCIS (receipt, status history, RFE). Attorneys and the firm admin can put a case on hold. |

### New case (first part of Phase 2)

Paralegals and the firm admin open cases from **New case** on Home or Cases (`/cases/new`). Attorneys don't get the
button. Four steps:

1. Employer and visa type (the 5 sample employers; adding an employer comes with Admin, Phase 6).
2. Applicant: a new one (name, email, date of birth, citizenship, in the US and in what status) or an existing one.
   An H-1B extension needs someone in the US in H-1B status.
3. Team and petition: attorney, paralegal (defaults to you), job title, yearly wage, start and end (end defaults to
   3 years), worksite (defaults to the employer's address), premium processing.
4. Check and create: the summary, the document checklist and who gets invited.

The case gets the next number, opens at stage 1 waiting on uploads, and its checklist comes from
`dummy-data/data/checklists.csv` for the visa type (the I-94 only if the applicant is in the US for O-1A; two expert
letters for O-1A). New applicants are kept in the working copy. No email is sent. Logic is in `newCase.ts`.

### USCIS status (brought forward from Phase 4)

There's no USCIS API, so the paralegal checks the USCIS case status portal by hand and logs it on the case's USCIS tab:

- **Checked, no change**: one click, records today's check.
- **Log a status update**: date checked, what the portal shows (case received, actively reviewed, RFE issued, RFE
  response received, approved, denied, transferred, other), the status date, a note and the notice's file name.
  Case received logs the receipt number and moves the case to USCIS processing; RFE issued opens an RFE for the
  attorney with its due date; RFE response received marks it answered; approved or denied moves the case to Decision.
- **Reminders**: every 7 days, or every 2 days for premium processing and for 30 days after an RFE is answered
  (`CHECK_EVERY` in rules.ts). Paused while an RFE is open or the case is on hold. Home shows "USCIS status checks"
  to paralegals (their cases) and the firm admin (all cases); the case page shows when the portal was last checked.
- Only the case's paralegal or the firm admin can log; attorneys see the history.

## Where things are

```
dummy-data/                  the synthetic dataset (copied from Downloads\Immigration Dummy Data)
  data/dataset.json, *.csv   cases, people, checklists, events, reviews, envelopes, USCIS events, RFEs, drafts
  documents/                 159 watermarked sample files, served at the site root by vite.config.ts
  manifest.json              each file's type, case, slot and the fields read from it (the answer key)
  scripts/                   rebuild the dataset: build_tables.py, then make_documents.py
src/
  main.tsx, App.tsx          entry, top bar, Working as, routes
  styles.css                 the look (navy and teal, white cards on a warm page)
  immigration/
    data.ts                  the case model (stages, side states, roles) and the sample data loader
    csv.ts                   reads the CSV tables
    rules.ts                 what a case is waiting on, dates to watch, USCIS checks due, draft cross-checks
    newCase.ts               the New case form: checks per step, checklist per visa type, the case it creates
    uscis.ts                 USCIS portal statuses, checks on an update, and how an update moves the case
    store.tsx                the working copy in localStorage, the person working, hold, USCIS log, reset
    ui.tsx                   badges, stage bar, dates (always MM/DD/YYYY)
    pages/                   Home, Cases, CasePage, CaseUscis (the case's USCIS tab), NewCase
```

## Next phases

2. Intake: uploads (mocked) and document review (New case is already in).
3. Forms: I-129 draft review next to the source documents, with cross-checks.
4. After the form: signing, RFE response and importing a case (USCIS status tracking is already in).
5. Outside users: the applicant and employer pages.
6. Admin: checklists per visa type, people and groups, employers.
7. After the backend is agreed: real sign-in and uploads through ECM, and case data from the workflow engine.

Everything in `dummy-data/` is made up, and so are the earlier portal checks in `SAMPLE_CHECKS` (data.ts): receipt numbers start with TST, FEINs start with 00-, phone numbers are
555-01xx, and email addresses are on example.com.
