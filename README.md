# Immigration Case System (UI)

The Immigration Case System UI follows cases through eight stages, from document intake to the USCIS decision.
**Sample mode** demonstrates the workflow locally with synthetic cases and separate views for firm staff, applicants,
and employer signatories. **Engine mode** connects to a firm's ECM tenant and workflow engine for sign-in, the
dashboard, the case list, case creation, and firm setup. Production builds use engine mode.

## Look

One light design system on every screen (`src/styles.css`): a warm ivory canvas (#F5F6F2), white cards with soft
green-gray borders (#D9E4E3), deep navy text (#122943), teal (#0F766E) for primary actions and deep teal (#075B57)
for accents and selected states. Page titles are Source Serif 4 at 600 and section headings at 500; everything else is
Manrope (body 400, list rows 500, buttons and navigation 600). Both fonts are self-hosted from npm
(`@fontsource-variable/*`).

Home opens with the "Immigration workspace" hero: large glossy teal, blue and cream ribbons sweep across the right
side under a dot grid and drift slowly. With the system's reduced-motion setting, the ribbons stay still. The
**Next deadline** card shows the next upcoming date, what's due, the applicant, and the case. Work queue and Case
pipeline sit side by side on wide screens and stack on narrow ones.

## Run locally

Install dependencies once from the repository root.

```sh
npm install
```

### Sample mode

Use the fixtures already in your local `dummy-data/` directory or [generate them locally](dummy-data/README.md#rebuilding)
before starting the sample server. Git ignores the generated tables, manifests, and documents.

```sh
npm run dev
```

Open [localhost:5185](http://localhost:5185). Sample mode runs entirely in the browser.

- **Working as** (top right) stands in for sign-in. Pick a person at the firm: Grace Lin (firm admin), Daniel Brooks
  or Maria Alvarez (attorneys), Tom Becker or Aisha Rahman (paralegals). Home shows what's waiting on that person.
  Below them, pick an applicant or an employer's signatory to see their own pages instead.
- Changes are saved in this browser. **Reset sample data** in the yellow banner puts the sample back.
- Dates count from the sample's "today", 12/08/2026, so deadlines stay the same whatever the real date is.

### Engine mode

Engine mode requires reachable ECM and workflow engine APIs, an ECM tenant configured for Cognito sign-in, and a
user account in that tenant. Create `.env.engine` in the repository root and replace the placeholder values with
your development API base URLs and tenant slug. Keep this file local. `VITE_*` values are visible in the browser,
so use these settings for public configuration only.

```dotenv
VITE_ECM_API_URL=https://ecm.example.com
VITE_ENGINE_API_URL=https://workflow.example.com
VITE_TENANT=your-tenant-slug
```

```sh
npm run dev:engine
```

Open [localhost:5186](http://localhost:5186) and sign in with your tenant account. A page reload requires signing in
again because the authentication session is held in memory.

| Screen | Connected functionality |
|---|---|
| Home `/` | Dashboard with case counts, work queues, and upcoming dates from the workflow engine. |
| Cases `/cases` | Case list with filters linked from the dashboard. |
| New case `/cases/new` | Paralegals open cases using an active checklist and an assigned attorney. The workflow engine starts document intake and invites the applicant and employer signatory. |
| Admin `/admin` | Firm admins manage ECM groups and people and set up and activate workflow engine checklists. |

### Production build

Set `VITE_ECM_API_URL`, `VITE_ENGINE_API_URL`, and `VITE_TENANT` in the build environment or in a local
`.env.production.local` file. Then run `npm run build` and deploy the contents of `dist/`.

The production bundle uses the connected workspace. The build works without local fixtures and excludes the sample
workspace, fixture tables, manifests, and documents. Run `npm run typecheck` for a standalone TypeScript check.

## Deploying to AWS

Deployed the same way as the ECM web app (the lending screens, `aidefinitive-ecm-web`): a private S3 bucket served by
CloudFront with a WAF, its own certificate and address, and the infrastructure in TypeScript CDK (`infra/`).

```
browser ──► https://immigration.dev.ecm.distrupturs.com  (CloudFront, WAF, security headers)
              /assets/*     the built app, cached for a year
              other paths   index.html (the app routes in the browser)
            ──► ECM's API      https://api.dev.ecm.distrupturs.com        sign-in details, people, groups
            ──► Cognito        the tenant's user pool                      sign-in
            ──► the engine     https://workflows.dev.ecm.distrupturs.com  immigration cases
```

```
npm run build:cloud -- dev          # dist/ for dev, with dev's addresses and tenant from infra/lib/stages.ts
npm run test:infra                  # the stack's tests
npx cdk synth -c env=dev            # after build:cloud; no AWS access needed
npx cdk deploy -c env=dev           # needs AWS credentials for account 448592647491
```

`infra/lib/stages.ts` holds each environment's account, region and firm (`legal-service` in dev); only dev is switched
on. GitHub Actions run it: `pr.yml` checks every pull request (types, the stack's tests, audit, gitleaks, build, cdk
synth + checkov), and `deploy.yml` deploys dev, then stg, then prd after a merge to main passes.

Before the first deploy (each needs the platform team or someone with AWS access):

1. **A deploy role** for this repository, like the ECM web app's `ecm-web-deploy-dev` (GitHub OIDC, made by
   aidefinitive-ecm's `infra/bootstrap_github.sh`), with its ARN in `AWS_DEPLOY_ROLE_DEV` in `deploy.yml`. Until
   then the deploy job builds and stops. The account must be CDK-bootstrapped in us-east-1 (it already is for ECM).
2. **The engine must accept this address**: add `https://immigration.dev.ecm.distrupturs.com` to `webOrigins` in
   aidefinitive-workflows' `infra/config/stages.json` and redeploy the engine. Without it every case call is refused.
3. **The engine must hold the firm**: run `register_tenant` against the dev engine's database for `legal-service`
   with the Case participants group id, and set `IMMIGRATION_PORTAL_URL` to this address for the email buttons.
4. **Deploy order** for an environment: ECM, then the workflow engine, then this app.

## Sample workflows

| Screen | What it shows |
|---|---|
| Home `/` | What's waiting on you, cases by stage, dates to watch (RFE due, I-94 end, passport expiry), what's waiting on the applicant, the employer or USCIS. Switch between My cases and Whole firm. |
| Cases `/cases` | Every case with filters for stage, visa type, attorney, waiting on, status and search. Filters live in the URL. |
| Case `/cases/:id` | Stage bar, what it's waiting on, dates, draft cross-check problems, and tabs for Overview, Documents (checklist plus file viewer), Timeline and USCIS (receipt, status history, RFE). Attorneys and the firm admin can put a case on hold. |

### New case (first part of Phase 2)

Paralegals and the firm admin open cases from **New case** on Home or Cases (`/cases/new`). Attorneys don't get the
button. Four steps:

1. Employer and visa type (the sample employers plus any the firm admin added under Admin, Employers).
2. Applicant: a new one (name, email, date of birth, citizenship, in the US and in what status) or an existing one.
   An H-1B extension needs someone in the US in H-1B status.
3. Team and petition: attorney, paralegal (defaults to you), job title, yearly wage, start and end (end defaults to
   3 years), worksite (defaults to the employer's address), premium processing.
4. Review and submit: the summary, the document checklist and who gets invited. The case number is given
   automatically on Submit, so it isn't shown before then.

The case gets the next number, opens at stage 1 waiting on uploads, and its checklist comes from
`dummy-data/data/checklists.csv` for the visa type (the I-94 only if the applicant is in the US for O-1A; two expert
letters for O-1A); the firm admin can change these under Admin, Checklists. New applicants are kept in the working
copy and can sign in to their own pages. No email is sent. Logic is in `newCase.ts`.

### Document upload and review (rest of Phase 2)

On a case's Documents tab, while it's in Documents intake:

- **Upload file** on a checklist line: the applicant or employer uploads on their own page, or the paralegal uploads
  what they sent another way (e.g. email). PDF, JPG or PNG, up to 10 MB. The file is kept in this browser's
  IndexedDB (`files.ts`), so it survives a reload; Reset sample data clears it. The line goes to Needs review.
- **Accept** or **Reject** a file that needs review. Rejecting needs a reason (common ones are one click); the line
  goes back to the applicant or employer, and "Upload a new one" appears. Every upload and decision is in the timeline.
- Only the case's paralegal or the firm admin uploads and reviews; attorneys see the files and decisions.
- Fields aren't read from uploaded files yet (that's the engine, Phase 7), so dates like passport expiry still come
  from the sample data. When every line is accepted the paralegal fills the I-129 (below).

### I-129 draft and review (Phase 3)

The case's **I-129** tab:

- **Fill the I-129** (stage 1 → 2): once every checklist line is accepted, the paralegal fills draft v1 from the case,
  the employer record, the applicant record and the fields read from the documents (`draft.ts`, `FIELDS`). Fields
  that come from uploaded files start blank until the engine reads them (Phase 7).
- **The draft**: 33 fields in groups (petitioner, petition, beneficiary, passport and travel, job and dates), each
  with where it comes from. Click a field to see the source document next to it with the value read from it. Fields
  that differ from their document are flagged red, required blanks amber (I-94 fields are optional for someone abroad).
- **Edit fields** saves a new version (v2, v3…) with what changed; the Versions card lists every change.
- **Cross-checks** re-run on every change, as you type: name (passport vs degree), date of birth, passport number
  (passport vs I-94), status valid on filing, passport valid 6 months past start, wage vs offer letter. A check is
  left out when its document isn't on the case.
- **Review steps** (`review.ts`):
  1. Paralegal: **Approve and send for review** (stage 3). Blocked by required blanks, by a failed check nobody has
     overridden, and by changes asked for but not saved as a new version. **Override** a failed check with a reason
     the attorney sees; a warn never blocks.
  2. Applicant: checks the key details on their own page and confirms or asks for changes. If they answer another way
     (email, phone, in person), the paralegal records it and how it came.
  3. Attorney on the case: **Approve for signing** (stage 4, signature requests to the applicant, the employer's
     signatory and the attorney), or **Ask for changes** with a comment.
  Asking for changes at step 2 or 3 sends the case back to Forms filled, marked Needs revision, and a new round
  starts at step 1 on the next version. Every step is in the timeline.
- Only the case's paralegal or the firm admin edits, overrides and records the applicant; only the case's attorney
  approves. Nothing changes while the case is on hold.

### USCIS status (Phase 4)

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

### Signing, filing, RFE response and import (Phase 4)

`filing.ts`. On the case's **Signing** tab:

- **Signatures**: one request each for the applicant (G-28 consent), the employer's signatory (I-129 and G-28) and
  the attorney (G-28). The signer signs on their own page (or the attorney on the case page) by typing their full name
  exactly and ticking a box. If a signed copy came another way, the paralegal records it with a note on how. When the
  last one is in, the case moves to **Signed** (stage 5).
- **Record the filing** (stage 5 → 6): the paralegal records the date, how it went (online, courier or mail to the
  lockbox), a tracking or confirmation number and premium processing. The case waits for the receipt notice and the
  USCIS status checks start.
- **RFE response** (USCIS tab): the attorney and paralegal keep an evidence list (add, tick, remove). The attorney
  records the response as sent (date, how, file name, note); the RFE is marked answered and the checks go every 2 days.
- **Import a case** (firm admin, `/cases/import`): for a petition filed before it came here. The New case steps plus
  "Where it is now": filed (no receipt yet), with USCIS (receipt number and date) or decided (approved with dates, or
  denied). Start dates in the past are fine. The checklist comes in as "Not needed (imported)" and the first USCIS
  check is due on the day of the import.

### Applicant and employer pages (Phase 5)

Pick an applicant or a signatory under Working as. They see only their cases (`portal.ts`, `pages/Portal.tsx`):

- **Their cases**, with the ones that need them first, and in plain words where each one is.
- **Upload** their own checklist lines, with the reason when a file was rejected. They can't replace a file the firm
  is still checking.
- **Check your details** (applicant, review step 2): their details, passport and travel, and the job, then
  "Everything is right" or "Something needs changing" with what should change.
- **Sign** their signature request.
- **With USCIS**: filed date, receipt number, any RFE and the decision. Plus who their attorney and paralegal are.

They don't see the firm's screens, notes, cross-checks or other people's cases.

### Admin (Phase 6)

The firm admin's **Admin** tab (`admin.ts`, `pages/Admin.tsx`):

- **Checklists**: each visa type's documents (name, who uploads it, always, two of them or only if in the US), in
  order. A passport line from the applicant is required. Only cases opened afterwards use the new list.
- **People**: everyone who signs in, by role, with open cases for attorneys and paralegals. Add an attorney,
  paralegal or firm admin.
- **Employers**: each employer with its signatory and cases. Adding an employer also adds its signatory, who can sign
  in.
- **Reassign** (on a case's Overview): the firm admin changes the attorney or paralegal on an open case. An unsigned
  attorney signature request moves to the new attorney.

## Where things are

```
dummy-data/                  local sample fixtures and tools
  data/                      generated cases, people, checklists, events, reviews, envelopes, USCIS events, RFEs, drafts
  documents/                 generated sample files served by the local sample server
  manifest.json              generated metadata for sample files and their extracted fields
  scripts/                   rebuild the dataset: build_tables.py, then make_documents.py
src/
  main.tsx                   entry point and mode selection
  App.tsx                    sample-mode routes, top bar and Working as menu
  styles.css                 the look (navy and teal, white cards on a warm page)
  engine/                    ECM sign-in, API client, connected workspace and firm setup
  immigration/
    workflow.ts              stage, status, and role definitions shared by both modes
    data.ts                  the sample case model and local fixture loader
    csv.ts                   reads the CSV tables
    rules.ts                 what a case is waiting on, dates to watch, USCIS checks due, draft cross-checks
    draft.ts                 the I-129 fields and their sources, cross-checks, what blocks review
    review.ts                filling the draft, saving versions, overrides, the three review steps
    filing.ts                signatures, filing with USCIS, the RFE response, importing a case
    portal.ts                what the applicant's and employer's pages show
    admin.ts                 checklists, people, employers, reassigning a case
    docs.ts                  uploading to a checklist line and accepting or rejecting a file
    files.ts                 uploaded files in this browser's IndexedDB
    newCase.ts               the New case form: checks per step, checklist per visa type, the case it creates
    uscis.ts                 USCIS portal statuses, checks on an update, and how an update moves the case
    store.tsx                the working copy in localStorage, the person working, hold, USCIS log, reset
    ui.tsx                   badges, stage bar, dates (always MM/DD/YYYY)
    pages/                   Home, Cases, CasePage, CaseForms (I-129 tab), CaseFiling (Signing tab), CaseUscis (USCIS
                             tab), NewCase (also import), DocActions, Portal, Admin
```

## Engine integration scope

Case details, participant portals, document upload and review, I-129 drafting, signing, filing, and USCIS tracking
are available in sample mode. ECM document uploads and field extraction, e-signatures, and generation of the
official I-129 PDF are pending integrations.

Everything in `dummy-data/` is made up, and so are the earlier portal checks in `SAMPLE_CHECKS` (data.ts): receipt numbers start with TST, FEINs start with 00-, phone numbers are
555-01xx, and email addresses are on example.com.
