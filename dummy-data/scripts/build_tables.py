"""Build the immigration case system dummy tables.

Writes CSV tables and data/dataset.json (everything nested per case, which
make_documents.py reads to draw the sample documents).

Everything is synthetic. The firm, employers, universities, people, passport
numbers, I-94 numbers, A-numbers and receipt numbers are made up. Receipt
numbers use the fake "TST" prefix, FEINs start with "00-" (never issued),
phones are 555-01xx and web/email domains are example.com.

Usage:
    python -I build_tables.py <dummy_data_dir>
"""

import csv
import datetime
import hashlib
import json
import random
import sys
from pathlib import Path

SEED = 11
TODAY = datetime.date(2026, 12, 8)
D = datetime.date
rng = random.Random(SEED)

STAGES = [
    "documents_intake", "forms_filled", "under_review", "sent_for_signing",
    "signed", "submitted_to_uscis", "uscis_processing", "decision",
]

FIRM = {
    "name": "Northgate Immigration LLP",
    "address": "77 Placeholder Plaza, Suite 1400, Chicago, IL 60601",
    "phone": "(312) 555-0140",
    "email_domain": "northgate.example.com",
}

USERS = [
    ("U01", "Grace Lin", "firm_admin", "Firm admin"),
    ("U02", "Daniel Brooks", "attorney", "Attorney"),
    ("U03", "Maria Alvarez", "attorney", "Attorney"),
    ("U04", "Tom Becker", "paralegal", "Paralegal"),
    ("U05", "Aisha Rahman", "paralegal", "Paralegal"),
]

EMPLOYERS = {
    "E01": dict(name="Brightline Labs (example)", fein="00-4810231", naics="541511",
                address="400 Example Avenue, Suite 210", city="Austin", state="TX", zip="78701",
                phone="(512) 555-0110", domain="brightline.example.com",
                signatory="Rachel Owens", signatory_title="VP, People Operations", employees=240,
                color=(232, 93, 4)),
    "E02": dict(name="Harborpoint Analytics", fein="00-5520917", naics="541512",
                address="18 Sample Wharf Road, Floor 6", city="Boston", state="MA", zip="02210",
                phone="(617) 555-0120", domain="harborpoint.example.com",
                signatory="Michael Grant", signatory_title="Chief Operating Officer", employees=410,
                color=(0, 94, 140)),
    "E03": dict(name="Copperleaf Robotics", fein="00-6631408", naics="333249",
                address="2100 Mock Street", city="Pittsburgh", state="PA", zip="15222",
                phone="(412) 555-0130", domain="copperleaf.example.com",
                signatory="Laura Chen", signatory_title="Director of Human Resources", employees=180,
                color=(176, 96, 32)),
    "E04": dict(name="Tallgrass Software", fein="00-7742655", naics="541511",
                address="905 Fictional Boulevard", city="Kansas City", state="MO", zip="64105",
                phone="(816) 555-0150", domain="tallgrass.example.com",
                signatory="Brian Walsh", signatory_title="Head of Talent", employees=95,
                color=(46, 125, 50)),
    "E05": dict(name="Meridian Biotech", fein="00-8853372", naics="541714",
                address="3300 Demo Drive, Building C", city="San Diego", state="CA", zip="92121",
                phone="(858) 555-0160", domain="meridian.example.com",
                signatory="Susan Patel", signatory_title="General Counsel", employees=320,
                color=(106, 27, 154)),
}

JOBS = {
    "swe": ("Software Engineer", "15-1252", "Software Developers"),
    "sswe": ("Senior Software Engineer", "15-1252", "Software Developers"),
    "ds": ("Data Scientist", "15-2051", "Data Scientists"),
    "da": ("Data Analyst", "15-2051", "Data Scientists"),
    "robo": ("Robotics Engineer", "17-2199", "Engineers, All Other"),
    "ctrl": ("Controls Engineer", "17-2199", "Engineers, All Other"),
    "qa": ("QA Engineer", "15-1253", "Software Quality Assurance Analysts and Testers"),
    "em": ("Engineering Manager", "11-9041", "Architectural and Engineering Managers"),
    "rs": ("Research Scientist", "19-1042", "Medical Scientists, Except Epidemiologists"),
    "bio": ("Bioinformatics Scientist", "19-1029", "Biological Scientists, All Other"),
}

UNIVERSITIES = {
    "US": ["Lakeshore State University", "Northfield University", "Kestrel Institute of Technology",
           "Ashgrove University", "Maplecrest University"],
    "ABROAD": ["Riverton College of Engineering", "Eastvale University", "Silverbrook Institute of Science"],
}

CHECKLISTS = {
    # visa_type: (form, label, [(doc_type, uploaded_by, required_rule)])
    "H1B_NEW": ("I-129", "H-1B new petition (change of status)", [
        ("passport", "applicant", "required"), ("i94", "applicant", "required"),
        ("degree", "applicant", "required"), ("resume", "applicant", "required"),
        ("paystub", "applicant", "required"), ("prior_i797", "applicant", "required"),
        ("offer_letter", "employer", "required"), ("employment_letter", "employer", "required"),
    ]),
    "H1B_EXT": ("I-129", "H-1B extension (same employer)", [
        ("passport", "applicant", "required"), ("i94", "applicant", "required"),
        ("prior_i797", "applicant", "required"), ("paystub", "applicant", "required"),
        ("employment_letter", "employer", "required"),
    ]),
    "L1A": ("I-129", "L-1A intracompany transferee (manager)", [
        ("passport", "applicant", "required"), ("resume", "applicant", "required"),
        ("degree", "applicant", "required"), ("employment_letter", "employer", "required"),
        ("offer_letter", "employer", "required"),
    ]),
    "O1A": ("I-129", "O-1A extraordinary ability", [
        ("passport", "applicant", "required"), ("i94", "applicant", "if_in_us"),
        ("resume", "applicant", "required"), ("degree", "applicant", "required"),
        ("recommendation_letter", "employer", "required_x2"), ("offer_letter", "employer", "required"),
    ]),
}
DOC_LABELS = {
    "passport": "Passport bio page", "i94": "I-94 arrival record", "degree": "Degree certificate",
    "resume": "Resume / CV", "paystub": "Recent pay stub", "prior_i797": "Prior USCIS approval notice (I-797)",
    "offer_letter": "Offer letter", "employment_letter": "Employment verification / support letter",
    "recommendation_letter": "Expert recommendation letter", "uscis_receipt": "USCIS receipt notice (I-797C)",
    "uscis_approval": "USCIS approval notice (I-797A/B)", "uscis_rfe": "USCIS Request for Evidence",
    "uscis_denial": "USCIS denial notice", "unknown": "Not an expected document",
}
CLASS = {"H1B_NEW": "H-1B", "H1B_EXT": "H-1B", "L1A": "L-1A", "O1A": "O-1A"}

# ------------------------------------------------------------------ people
# key, first, middle, last, sex, dob, birth city, citizenship (ISO3, name), in_us_status
APPLICANTS = [
    ("A01", "Mateus", "", "Silva", "M", "1993-05-21", "Campinas", ("BRA", "Brazil"), "H-1B"),
    ("A02", "Kenji", "", "Tanaka", "M", "1990-11-02", "Osaka", ("JPN", "Japan"), "F-1"),
    ("A03", "Ana", "Lucia", "Gomez", "F", "1996-02-14", "Medellin", ("COL", "Colombia"), "F-1"),
    ("A04", "Oleksandr", "", "Kovalenko", "M", "1985-07-30", "Kharkiv", ("UKR", "Ukraine"), "outside"),
    ("A05", "Amara", "", "Nwosu", "F", "1988-09-12", "Enugu", ("NGA", "Nigeria"), "J-1"),
    ("A06", "Hyun-woo", "", "Park", "M", "1991-03-08", "Busan", ("KOR", "Republic of Korea"), "H-1B"),
    ("A07", "Fatima", "Zahra", "Benali", "F", "1997-12-01", "Rabat", ("MAR", "Morocco"), "F-1"),
    ("A08", "Lan", "Thi", "Nguyen", "F", "1995-06-19", "Da Nang", ("VNM", "Viet Nam"), "F-1"),
    ("A09", "Arjun", "", "Mehta", "M", "1989-01-25", "Pune", ("IND", "India"), "H-1B"),
    ("A10", "Elena", "", "Petrova", "F", "1987-10-17", "Plovdiv", ("BGR", "Bulgaria"), "outside"),
    ("A11", "Tomas", "", "Herrera", "M", "1994-08-09", "Guadalajara", ("MEX", "Mexico"), "F-1"),
    ("A12", "Wei", "", "Zhang", "M", "1986-04-03", "Chengdu", ("CHN", "China"), "outside"),
    ("A13", "Sara", "", "Haile", "F", "1992-02-27", "Addis Ababa", ("ETH", "Ethiopia"), "H-1B"),
    ("A14", "Omar", "", "Farouk", "M", "1994-04-12", "Alexandria", ("EGY", "Egypt"), "F-1"),
    ("A15", "Rami", "", "Haddad", "M", "1995-11-30", "Beirut", ("LBN", "Lebanon"), "F-1"),
    ("A16", "Lucie", "", "Moreau", "F", "1998-03-05", "Lyon", ("FRA", "France"), "F-1"),
    ("A17", "Rahul", "", "Verma", "M", "1996-07-22", "Jaipur", ("IND", "India"), "F-1"),
    ("A18", "Meilin", "", "Chen", "F", "1995-09-09", "Taichung", ("TWN", "Taiwan"), "F-1"),
    ("A19", "Priya", "", "Sharma", "F", "1997-01-11", "Hyderabad", ("IND", "India"), "F-1"),
    ("A20", "David", "", "Okafor", "M", "1993-12-04", "Lagos", ("NGA", "Nigeria"), "F-1"),
    ("A21", "Juan", "Pablo", "Ortiz", "M", "1996-05-16", "Rosario", ("ARG", "Argentina"), "F-1"),
    ("A22", "Aylin", "", "Demir", "F", "1998-10-28", "Izmir", ("TUR", "Turkiye"), "F-1"),
    ("A23", "Bishal", "", "Thapa", "M", "1997-08-02", "Pokhara", ("NPL", "Nepal"), "F-1"),
    ("A24", "Kwame", "", "Mensah", "M", "1984-06-14", "Kumasi", ("GHA", "Ghana"), "outside"),
]

# ------------------------------------------------------------------ cases
# id, applicant, employer, visa, job, stage, side_state, source, attorney, paralegal,
# days since last stage change, scenario tag, note
CASES = [
    ("IM-0899", "A01", "E02", "H1B_NEW", "ds", "decision", "approved", "import", "U02", "U04", 40, "imported_approved",
     "Imported from the old tracker with its approval notice"),
    ("IM-0917", "A02", "E03", "H1B_NEW", "robo", "uscis_processing", "rfe_responded", "import", "U03", "U05", 9, "imported_rfe_answered",
     "Imported mid-case; RFE already answered, waiting on USCIS"),
    ("IM-0934", "A03", "E01", "H1B_NEW", "swe", "decision", "approved", "new", "U02", "U04", 21, "approved",
     "Ran end to end in the new system"),
    ("IM-0941", "A04", "E04", "L1A", "em", "decision", "denied", "new", "U03", "U05", 14, "denied",
     "Denied: managerial capacity not shown; attorney deciding on motion or refile"),
    ("IM-0958", "A05", "E05", "O1A", "rs", "uscis_processing", "rfe_received", "new", "U02", "U05", 60, "rfe_open",
     "RFE open; response due in the future"),
    ("IM-0973", "A06", "E01", "H1B_EXT", "sswe", "uscis_processing", "", "new", "U02", "U04", 33, "processing",
     "Extension pending; applicant keeps working under the 240-day rule"),
    ("IM-0988", "A07", "E02", "H1B_NEW", "da", "uscis_processing", "", "new", "U03", "U04", 6, "premium_processing",
     "Premium processing; decision due within 15 business days of receipt"),
    ("IM-1012", "A08", "E04", "H1B_NEW", "qa", "submitted_to_uscis", "", "new", "U03", "U05", 3, "receipt_logged",
     "Receipt notice uploaded and read; tracking starts next"),
    ("IM-1018", "A09", "E03", "H1B_EXT", "ctrl", "signed", "", "new", "U02", "U05", 2, "signed",
     "All signatures back; paralegal to assemble and file"),
    ("IM-1021", "A10", "E05", "O1A", "bio", "signed", "", "new", "U02", "U04", 1, "signed_consular",
     "Applicant abroad; consular notification requested"),
    ("IM-1024", "A11", "E04", "H1B_NEW", "swe", "under_review", "on_hold", "new", "U03", "U04", 12, "on_hold",
     "On hold at the employer's request (start date under discussion)"),
    ("IM-1027", "A12", "E03", "L1A", "em", "sent_for_signing", "", "new", "U03", "U05", 2, "signing_waiting_applicant",
     "Employer signed; waiting on applicant"),
    ("IM-1030", "A13", "E02", "H1B_EXT", "ds", "under_review", "", "new", "U02", "U05", 1, "i94_expiring",
     "I-94 ends 15 Jan 2027: must be filed before then"),
    ("IM-1033", "A14", "E01", "H1B_NEW", "swe", "forms_filled", "needs_revision", "new", "U02", "U04", 3, "needs_revision",
     "Applicant flagged a wrong date of birth on the draft (day and month swapped)"),
    ("IM-1036", "A15", "E01", "H1B_NEW", "swe", "submitted_to_uscis", "", "new", "U02", "U04", 4, "waiting_receipt",
     "Filed online; waiting for the receipt notice"),
    ("IM-1039", "A16", "E01", "H1B_NEW", "swe", "documents_intake", "", "new", "U02", "U05", 3, "intake_missing_docs",
     "6 of 8 documents in; degree and pay stub still missing"),
    ("IM-1040", "A17", "E05", "H1B_NEW", "bio", "forms_filled", "", "new", "U03", "U04", 1, "passport_expiring",
     "Passport expires 30 Apr 2027, before the requested end date"),
    ("IM-1041", "A18", "E02", "H1B_NEW", "da", "forms_filled", "", "new", "U03", "U05", 2, "name_mismatch",
     "Degree is in her former name (Meilin Wu)"),
    ("IM-1042", "A19", "E01", "H1B_NEW", "swe", "under_review", "", "new", "U02", "U04", 2, "attorney_review",
     "Paralegal and applicant approved; waiting on attorney sign-off"),
    ("IM-1043", "A20", "E01", "H1B_NEW", "swe", "sent_for_signing", "", "new", "U02", "U04", 1, "signing_waiting_employer",
     "Applicant signed; waiting on the employer signatory"),
    ("IM-1044", "A21", "E04", "H1B_NEW", "qa", "documents_intake", "", "new", "U03", "U05", 2, "expired_passport",
     "Uploaded passport expired 30 Sep 2026"),
    ("IM-1045", "A22", "E03", "H1B_NEW", "robo", "documents_intake", "", "new", "U02", "U05", 0, "just_created",
     "Case created today; invitations sent, nothing uploaded"),
    ("IM-1046", "A23", "E05", "H1B_NEW", "bio", "documents_intake", "", "new", "U03", "U04", 1, "bad_uploads",
     "Passport photo too blurry; a driving licence was uploaded in the passport slot"),
    ("IM-1047", "A24", "E04", "L1A", "em", "forms_filled", "", "new", "U03", "U05", 2, "outside_us",
     "Applicant abroad; consular notification; no I-94"),
]

WAGES = {
    "IM-0899": 132000, "IM-0917": 118000, "IM-0934": 128000, "IM-0941": 175000, "IM-0958": 125000,
    "IM-0973": 162000, "IM-0988": 98000, "IM-1012": 92000, "IM-1018": 121000, "IM-1021": 112000,
    "IM-1024": 105000, "IM-1027": 168000, "IM-1030": 139000, "IM-1033": 126000, "IM-1036": 128000,
    "IM-1039": 124000, "IM-1040": 112000, "IM-1041": 99000, "IM-1042": 128000, "IM-1043": 130000,
    "IM-1044": 92000, "IM-1045": 118000, "IM-1046": 112000, "IM-1047": 172000,
}


def h(text, n):
    return str(int(hashlib.sha256(text.encode()).hexdigest(), 16))[:n]


def iso(d):
    return d.isoformat() if d else ""


def add_years(d, years):
    try:
        return d.replace(year=d.year + years)
    except ValueError:
        return d.replace(year=d.year + years, day=28)


def receipt(case_id, year=26):
    return f"TST{year}9{int(case_id[3:]):07d}"


# ------------------------------------------------------------------ builders

def build_applicant(row):
    key, first, middle, last, sex, dob, city, (cc, country), status = row
    dob_d = D.fromisoformat(dob)
    issue = D(rng.choice([2019, 2020, 2021, 2022]), rng.randint(1, 12), rng.randint(1, 28))
    expiry = add_years(issue, 10) - datetime.timedelta(days=1)
    a = dict(
        applicant_id=key, first_name=first, middle_name=middle, last_name=last, sex=sex,
        date_of_birth=dob, city_of_birth=city, country_of_birth=country, citizenship=country,
        citizenship_code=cc, email=f"{first.lower().replace('-', '')}.{last.lower()}@mail.example.com",
        phone=f"(312) 555-01{int(key[1:]):02d}",
        passport_number=f"{cc[0]}{h(key + 'pp', 7)}", passport_country=country,
        passport_issue_date=iso(issue), passport_expiry_date=iso(expiry),
        a_number=f"A{999}{h(key + 'a', 6)}" if status != "outside" else "",
        in_us=status != "outside", current_status=status,
        i94_number="", last_entry_date="", i94_class="", i94_admit_until="",
        us_address="", degree_level="", degree_field="", degree_institution="", degree_date="",
        former_name="",
    )
    if a["in_us"]:
        entry = D(rng.choice([2022, 2023, 2024, 2025]), rng.randint(1, 12), rng.randint(1, 28))
        a.update(
            i94_number=f"999{h(key + 'i94', 8)}",
            last_entry_date=iso(entry),
            i94_class={"F-1": "F1", "H-1B": "H1B", "J-1": "J1"}[status],
            i94_admit_until="D/S" if status in ("F-1", "J-1") else iso(add_years(entry, 3) - datetime.timedelta(days=1)),
            us_address=f"{rng.randint(100, 9800)} {rng.choice(['Sample', 'Example', 'Demo', 'Mock', 'Test'])} "
                       f"{rng.choice(['Street', 'Lane', 'Avenue', 'Court'])}, Apt {rng.randint(1, 40)}",
        )
    return a


def apply_scenarios(apps):
    # Edge cases the system should catch
    apps["A21"]["passport_issue_date"] = "2016-10-01"
    apps["A21"]["passport_expiry_date"] = "2026-09-30"          # expired
    apps["A17"]["passport_issue_date"] = "2017-05-01"
    apps["A17"]["passport_expiry_date"] = "2027-04-30"          # < 6 months past start
    apps["A13"]["last_entry_date"] = "2024-01-16"
    apps["A13"]["i94_admit_until"] = "2027-01-15"               # extension must be filed first
    apps["A06"]["i94_admit_until"] = "2026-11-20"               # pending extension (240-day rule)
    apps["A09"]["i94_admit_until"] = "2027-03-31"
    apps["A01"]["i94_admit_until"] = "2029-09-30"
    apps["A18"]["former_name"] = "Meilin Wu"                    # degree in former name


def build_degree(a, job):
    level = "Master of Science" if a["applicant_id"] not in ("A04", "A12", "A24", "A05", "A10") else (
        "Doctor of Philosophy" if a["applicant_id"] in ("A05", "A10") else "Bachelor of Engineering")
    field = {
        "swe": "Computer Science", "sswe": "Computer Science", "ds": "Data Science", "da": "Business Analytics",
        "robo": "Mechanical Engineering", "ctrl": "Electrical Engineering", "qa": "Computer Science",
        "em": "Computer Engineering", "rs": "Molecular Biology", "bio": "Bioinformatics",
    }[job]
    pool = UNIVERSITIES["ABROAD"] if a["current_status"] in ("outside", "H-1B") else UNIVERSITIES["US"]
    inst = pool[int(h(a["applicant_id"] + "u", 3)) % len(pool)]
    year = int(a["date_of_birth"][:4]) + (24 if level.startswith("Master") else 22 if level.startswith("Bach") else 29)
    year = min(year, 2026)
    a.update(degree_level=level, degree_field=field, degree_institution=inst,
             degree_date=iso(D(year, 5, rng.randint(10, 25))))


def timeline(case, apps):
    """Return (stage_events, opened_on, stage_dates) ending `days_ago` before TODAY."""
    cid, akey, ekey, visa, job, stage, side, source, att, par, days_ago, scenario, note = case
    idx = STAGES.index(stage)
    durations = [rng.randint(8, 18), rng.randint(1, 3), rng.randint(3, 8), rng.randint(2, 6),
                 rng.randint(1, 4), rng.randint(8, 14), 0]
    premium = scenario == "premium_processing"
    if stage == "decision":
        durations[6] = 12 if premium else rng.randint(70, 110)
        if side == "denied":
            durations[6] = 95
    # stage_dates[i] = date the case entered STAGES[i]
    start = D(2026, 1, 1)
    dates = [start]
    for i in range(1, idx + 1):
        dates.append(dates[-1] + datetime.timedelta(days=durations[i - 1]))
    shift = (TODAY - datetime.timedelta(days=days_ago)) - dates[-1]
    dates = [d + shift for d in dates]
    return dates


def main(root):
    root = Path(root)
    data = root / "data"
    data.mkdir(parents=True, exist_ok=True)

    apps = {r[0]: build_applicant(r) for r in APPLICANTS}
    apply_scenarios(apps)
    jobs_by_app = {c[1]: c[4] for c in CASES}
    for k, a in apps.items():
        build_degree(a, jobs_by_app[k])

    users = [dict(user_id=u, name=n, email=f"{n.split()[0].lower()}.{n.split()[1].lower()}@{FIRM['email_domain']}",
                  role=r, cognito_group=r, title=t, employer_id="", applicant_id="") for u, n, r, t in USERS]
    for ek, e in EMPLOYERS.items():
        first, last = e["signatory"].split()
        users.append(dict(user_id=f"U-{ek}", name=e["signatory"], email=f"{first.lower()}.{last.lower()}@{e['domain']}",
                          role="employer_signatory", cognito_group="employer_signatory", title=e["signatory_title"],
                          employer_id=ek, applicant_id=""))
    for ak, a in apps.items():
        users.append(dict(user_id=f"U-{ak}", name=f"{a['first_name']} {a['last_name']}", email=a["email"],
                          role="applicant", cognito_group="applicant", title="Applicant", employer_id="", applicant_id=ak))

    cases, events, reviews, envelopes, uscis, rfes, checklist_rows, drafts = [], [], [], [], [], [], [], []
    ev_n = 0

    def event(cid, at, frm, to, actor, role, note):
        nonlocal ev_n
        ev_n += 1
        events.append(dict(event_id=f"EV-{ev_n:04d}", case_id=cid, at=f"{iso(at)}T{rng.randint(8, 18):02d}:{rng.choice(['05', '20', '35', '50'])}:00",
                           from_stage=frm, to_stage=to, actor_user_id=actor, actor_role=role, note=note))

    for c in CASES:
        cid, akey, ekey, visa, job, stage, side, source, att, par, days_ago, scenario, note = c
        a, e = apps[akey], EMPLOYERS[ekey]
        idx = STAGES.index(stage)
        dates = timeline(c, apps)
        form, visa_label, checklist = CHECKLISTS[visa]
        title, soc, soc_title = JOBS[job]
        consular = not a["in_us"]
        start = D(2027, 2, 1) if idx < 5 else dates[5] + datetime.timedelta(days=120)
        if scenario in ("approved", "imported_approved", "denied"):
            start = D(2026, 10, 1)
        if scenario == "imported_rfe_answered":
            start = D(2026, 10, 1)
        years = 3
        end = add_years(start, years) - datetime.timedelta(days=1)
        rec = receipt(cid) if idx >= 5 and scenario != "waiting_receipt" else ""
        if source == "import":
            rec = receipt(cid, 25 if cid == "IM-0899" else 26)
        premium = scenario == "premium_processing"
        case = dict(
            case_id=cid, visa_type=visa, visa_label=visa_label, form=form, classification=CLASS[visa],
            applicant_id=akey, employer_id=ekey, attorney_id=att, paralegal_id=par,
            stage=stage, stage_number=idx + 1, side_state=side, source=source,
            opened_on=iso(dates[0]), stage_entered_on=iso(dates[-1]),
            requested_action="consular_notification" if consular else ("extension" if visa == "H1B_EXT" else "change_of_status"),
            job_title=title, soc_code=soc, soc_title=soc_title, annual_wage=WAGES[cid],
            worksite=f"{e['address']}, {e['city']}, {e['state']} {e['zip']}",
            requested_start=iso(start), requested_end=iso(end), premium_processing=premium,
            receipt_number=rec, decision="", decision_date="", valid_from="", valid_to="",
            workflow_run_id=f"run-{h(cid, 10)}", ecm_folder=f"s3://ecm-immigration-dev/tenants/northgate/cases/{cid}/",
            scenario=scenario, note=note,
        )

        # ---- stage events
        if source == "import":
            imp = TODAY - datetime.timedelta(days=days_ago + 5)
            event(cid, imp, "", stage, "U01", "firm_admin", "Imported from previous case tracker")
            case["opened_on"] = iso(imp)
            case["stage_entered_on"] = iso(imp)
        else:
            event(cid, dates[0], "", "documents_intake", par, "paralegal", "Case created; invitations emailed to applicant and employer")
            for i in range(1, idx + 1):
                actor, role, msg = {
                    1: ("system", "system", "All required documents accepted; AI filled the form draft"),
                    2: ("system", "system", "Draft sent for review"),
                    3: (att, "attorney", "Attorney signed off; signature envelopes sent"),
                    4: ("system", "system", "All envelopes signed"),
                    5: (par, "paralegal", "Filed with USCIS" + (" (premium processing)" if premium else "")),
                    6: (par, "paralegal", "Receipt notice logged; USCIS tracking started"),
                    7: ("system", "system", "Decision notice received"),
                }[i]
                event(cid, dates[i], STAGES[i - 1], STAGES[i], actor, role, msg)
        if side == "needs_revision":
            event(cid, TODAY - datetime.timedelta(days=2), "forms_filled", "under_review", "system", "system", "Draft sent for review")
            event(cid, TODAY - datetime.timedelta(days=1), "under_review", "forms_filled", f"U-{akey}", "applicant",
                  "Changes requested: date of birth on draft is wrong")
        if side == "on_hold":
            event(cid, TODAY - datetime.timedelta(days=days_ago - 2), "under_review", "under_review", "U01", "firm_admin",
                  "Put on hold at employer's request")

        # ---- checklist status
        uploaded = {}
        for dt, who, rule in checklist:
            if dt == "i94" and consular:
                continue
            n = 2 if rule == "required_x2" else 1
            for k in range(n):
                status = "accepted"
                if stage == "documents_intake":
                    if scenario == "just_created":
                        status = "not_uploaded"
                    elif scenario == "intake_missing_docs" and dt in ("degree", "paystub"):
                        status = "not_uploaded"
                    elif scenario == "expired_passport" and dt == "passport":
                        status = "needs_review"
                    elif scenario == "expired_passport" and dt in ("offer_letter", "employment_letter"):
                        status = "not_uploaded"
                    elif scenario == "bad_uploads" and dt == "passport":
                        status = "rejected"
                    elif scenario == "bad_uploads" and dt in ("employment_letter",):
                        status = "not_uploaded"
                if source == "import":
                    status = "accepted" if dt == "passport" else "not_required_import"
                slot = dt if n == 1 else f"{dt}_{k + 1}"
                uploaded[slot] = status
                checklist_rows.append(dict(case_id=cid, slot=slot, doc_type=dt, label=DOC_LABELS[dt],
                                           uploaded_by=who, rule=rule, status=status))
        case["documents_received"] = sum(1 for s in uploaded.values() if s in ("accepted", "needs_review"))
        case["documents_required"] = sum(1 for s in uploaded.values() if s != "not_required_import")

        # ---- reviews
        if idx >= 2 or side == "needs_revision":
            base = dates[2] if idx >= 2 else TODAY - datetime.timedelta(days=3)
            steps = [(par, "paralegal"), (f"U-{akey}", "applicant"), (att, "attorney")]
            for j, (uid, role) in enumerate(steps):
                at = base + datetime.timedelta(days=j + 1)
                if side == "needs_revision" and role == "applicant":
                    reviews.append(dict(case_id=cid, step=j + 1, reviewer_user_id=uid, reviewer_role=role,
                                        decision="changes_requested", at=iso(TODAY - datetime.timedelta(days=1)),
                                        comment="My date of birth is 12 April 1994, the draft says 4 December 1994 (day and month swapped)."))
                    break
                if stage == "under_review":
                    if scenario == "attorney_review" and role == "attorney":
                        reviews.append(dict(case_id=cid, step=3, reviewer_user_id=uid, reviewer_role=role,
                                            decision="pending", at="", comment=""))
                        break
                    if scenario in ("i94_expiring", "on_hold") and role == "paralegal":
                        reviews.append(dict(case_id=cid, step=1, reviewer_user_id=uid, reviewer_role=role,
                                            decision="pending", at="", comment=""))
                        break
                if source == "import":
                    break
                reviews.append(dict(case_id=cid, step=j + 1, reviewer_user_id=uid, reviewer_role=role,
                                    decision="approved", at=iso(min(at, TODAY)),
                                    comment={"paralegal": "Fields checked against documents.",
                                             "applicant": "Details are correct.",
                                             "attorney": "Approved for signing."}[role]))

        # ---- signing envelopes
        if idx >= 3 and source != "import":
            sent = dates[3]
            signers = [(f"U-{ekey}", "employer_signatory", "I-129 petitioner signature; G-28"),
                       (f"U-{akey}", "applicant", "G-28 client consent"),
                       (att, "attorney", "G-28 attorney signature")]
            for j, (uid, role, docs) in enumerate(signers):
                st, signed = "signed", sent + datetime.timedelta(days=j + 1)
                if stage == "sent_for_signing":
                    waiting = "employer_signatory" if scenario == "signing_waiting_employer" else "applicant"
                    if role == waiting:
                        st, signed = "sent", None
                envelopes.append(dict(envelope_id=f"ENV-{cid[3:]}-{j + 1}", case_id=cid, signer_user_id=uid,
                                      signer_role=role, documents=docs, sent_at=iso(sent),
                                      signed_at=iso(min(signed, TODAY)) if signed else "", status=st))

        # ---- USCIS
        if rec:
            if source == "import":
                rdate = D(2025, 4, 18) if cid == "IM-0899" else D(2026, 4, 22)
            else:
                rdate = dates[5] + datetime.timedelta(days=1)
            case["receipt_date"] = iso(rdate)
            uscis.append(dict(case_id=cid, receipt_number=rec, date=iso(rdate), event="case_received",
                              detail=f"{form} received" + (" with premium processing" if premium else "")))
            if scenario == "imported_rfe_answered":
                rfe_on, due, resp = D(2026, 8, 20), D(2026, 11, 12), D(2026, 11, 3)
                uscis.append(dict(case_id=cid, receipt_number=rec, date=iso(rfe_on), event="rfe_issued",
                                  detail="Request for Evidence: specialty occupation"))
                uscis.append(dict(case_id=cid, receipt_number=rec, date=iso(resp + datetime.timedelta(days=4)),
                                  event="rfe_response_received", detail="Response to RFE received"))
                rfes.append(dict(rfe_id="RFE-0917-1", case_id=cid, receipt_number=rec, issued_on=iso(rfe_on),
                                 response_due=iso(due), topic="Specialty occupation: duties and degree requirement",
                                 issues="Job duties too general; show degree is normally required for the role",
                                 responded_on=iso(resp), status="responded"))
                case["rfe_due"] = iso(due)
            if scenario == "rfe_open":
                rfe_on = dates[6] + datetime.timedelta(days=25)
                due = rfe_on + datetime.timedelta(days=87)
                uscis.append(dict(case_id=cid, receipt_number=rec, date=iso(rfe_on), event="rfe_issued",
                                  detail="Request for Evidence: sustained acclaim"))
                rfes.append(dict(rfe_id="RFE-0958-1", case_id=cid, receipt_number=rec, issued_on=iso(rfe_on),
                                 response_due=iso(due), topic="O-1A criteria: original contributions of major significance",
                                 issues="Show independent evidence that the research was widely adopted; letters are from collaborators only",
                                 responded_on="", status="open"))
                case["rfe_due"] = iso(due)
                event(cid, rfe_on, stage, stage, "system", "system", f"RFE received; response due {iso(due)}")
            if stage == "decision":
                ddate = D(2025, 6, 2) if cid == "IM-0899" else dates[7]
                ok = side == "approved"
                uscis.append(dict(case_id=cid, receipt_number=rec, date=iso(ddate),
                                  event="approved" if ok else "denied",
                                  detail="Approval notice I-797A issued" if ok else "Denial notice issued"))
                vf = D(2025, 10, 1) if cid == "IM-0899" else max(start, ddate)
                case.update(decision="approved" if ok else "denied", decision_date=iso(ddate),
                            valid_from=iso(vf) if ok else "",
                            valid_to=iso(add_years(vf, 3) - datetime.timedelta(days=1)) if ok else "")
                if cid == "IM-0899":
                    case["requested_start"], case["requested_end"] = case["valid_from"], case["valid_to"]
        cases.append(case)

        # ---- form draft (answer key for the AI-filled I-129)
        if idx >= 1 and source != "import":
            dob = a["date_of_birth"]
            if side == "needs_revision":
                y, m, d = dob.split("-")
                dob = f"{y}-{d}-{m}"   # the AI's mistake: day and month swapped
            fields = dict(
                petitioner_name=e["name"], petitioner_fein=e["fein"],
                petitioner_address=f"{e['address']}, {e['city']}, {e['state']} {e['zip']}",
                petitioner_naics=e["naics"], petitioner_employees=e["employees"],
                signatory_name=e["signatory"], signatory_title=e["signatory_title"],
                classification=CLASS[visa], basis={"H1B_NEW": "new_employment", "H1B_EXT": "continuation_same_employer",
                                                   "L1A": "new_employment", "O1A": "new_employment"}[visa],
                requested_action=case["requested_action"],
                beneficiary_family_name=a["last_name"], beneficiary_given_name=a["first_name"],
                beneficiary_middle_name=a["middle_name"], beneficiary_former_name=a["former_name"],
                date_of_birth=dob, sex=a["sex"], city_of_birth=a["city_of_birth"],
                country_of_birth=a["country_of_birth"], country_of_citizenship=a["citizenship"],
                passport_number=a["passport_number"], passport_country=a["passport_country"],
                passport_expiry_date=a["passport_expiry_date"],
                i94_number=a["i94_number"], last_arrival_date=a["last_entry_date"],
                current_status=a["current_status"] if a["in_us"] else "", status_expires=a["i94_admit_until"],
                us_address=a["us_address"],
                job_title=title, soc_code=soc, annual_wage=WAGES[cid], worksite=case["worksite"],
                requested_start=case["requested_start"], requested_end=case["requested_end"],
            )
            checks = []
            gen = dates[1]
            def chk(name, ok, detail, warn=False):
                checks.append(dict(check=name, result="warn" if warn else ("pass" if ok else "fail"), detail=detail))
            chk("name_passport_vs_degree", not a["former_name"],
                "Degree shows former name Meilin Wu; needs a name-change document" if a["former_name"] else "Names match")
            chk("dob_draft_vs_passport", dob == a["date_of_birth"],
                f"Draft {dob} vs passport {a['date_of_birth']}" if dob != a["date_of_birth"] else "Dates match")
            if a["in_us"]:
                chk("passport_number_passport_vs_i94", True, "Numbers match")
                exp = a["i94_admit_until"]
                dated = exp != "D/S"
                expired = dated and D.fromisoformat(exp) < gen
                soon = dated and not expired and D.fromisoformat(exp) < gen + datetime.timedelta(days=60)
                chk("status_valid_on_filing", not expired,
                    f"I-94 admit-until {exp}" + (": file before this date" if soon else ""), warn=soon)
            pexp = D.fromisoformat(a["passport_expiry_date"])
            chk("passport_valid_6_months_past_start", pexp > add_years(start, 0) + datetime.timedelta(days=183),
                f"Passport expires {iso(pexp)}; requested start {iso(start)}")
            if "offer_letter" in [x[0] for x in checklist]:
                chk("wage_offer_vs_draft", True, f"${WAGES[cid]:,} on both")
            drafts.append(dict(case_id=cid, form=form, version=1, generated_on=iso(dates[1] if idx >= 1 else TODAY),
                               fields=fields, cross_checks=checks))

    # ------------------------------------------------------------------ write
    def write_csv(name, rows, cols=None):
        cols = cols or list(rows[0].keys())
        with open(data / name, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
            w.writeheader()
            w.writerows(rows)

    emp_rows = [dict(employer_id=k, **{x: v for x, v in e.items() if x != "color"}) for k, e in EMPLOYERS.items()]
    case_cols = ["case_id", "visa_type", "form", "classification", "applicant_id", "employer_id", "attorney_id",
                 "paralegal_id", "stage_number", "stage", "side_state", "source", "opened_on", "stage_entered_on",
                 "documents_received", "documents_required", "requested_action", "job_title", "soc_code",
                 "annual_wage", "requested_start", "requested_end", "premium_processing", "receipt_number",
                 "receipt_date", "rfe_due", "decision", "decision_date", "valid_from", "valid_to",
                 "workflow_run_id", "ecm_folder", "scenario", "note"]
    for c in cases:
        for k in case_cols:
            c.setdefault(k, "")
    write_csv("users.csv", users)
    write_csv("employers.csv", emp_rows)
    write_csv("applicants.csv", list(apps.values()))
    write_csv("checklists.csv", [dict(visa_type=v, form=f, visa_label=l, doc_type=d, label=DOC_LABELS[d],
                                      uploaded_by=w, rule=r) for v, (f, l, items) in CHECKLISTS.items() for d, w, r in items])
    write_csv("cases.csv", cases, case_cols)
    write_csv("case_documents_checklist.csv", checklist_rows)
    write_csv("stage_events.csv", sorted(events, key=lambda r: (r["case_id"], r["at"])))
    write_csv("reviews.csv", reviews)
    write_csv("signature_envelopes.csv", envelopes)
    write_csv("uscis_events.csv", sorted(uscis, key=lambda r: (r["case_id"], r["date"])))
    write_csv("rfes.csv", rfes)
    with open(data / "form_drafts.json", "w", encoding="utf-8") as f:
        json.dump(drafts, f, indent=2)

    dataset = dict(today=iso(TODAY), firm=FIRM, users=users,
                   employers={k: {**e, "color": list(e["color"])} for k, e in EMPLOYERS.items()},
                   applicants=apps, cases=cases, checklist=checklist_rows, form_drafts=drafts,
                   rfes=rfes, uscis_events=uscis, doc_labels=DOC_LABELS)
    with open(data / "dataset.json", "w", encoding="utf-8") as f:
        json.dump(dataset, f, indent=2)
    print(f"cases {len(cases)}, applicants {len(apps)}, users {len(users)}, events {len(events)}, "
          f"reviews {len(reviews)}, envelopes {len(envelopes)}, uscis {len(uscis)}, drafts {len(drafts)}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
