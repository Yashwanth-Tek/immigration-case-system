"""Draw the immigration dummy documents from data/dataset.json.

Makes phone-photo JPEGs (passport bio pages, a driving licence) and scan-style
PDFs (I-94 printouts, degrees, resumes, pay stubs, letters, USCIS-style
notices) for every document a case has received, then writes manifest.csv and
manifest.json: the answer key (type, case, expected status and the fields a
reader should pull out of each file).

Everything is synthetic and every page carries a SYNTHETIC watermark. The
notices are look-alikes marked "not issued by USCIS"; the I-94 printout is
marked "not issued by CBP"; passports are marked "not a travel document".

Usage:
    python -I make_documents.py <dummy_data_dir>
Needs Pillow and the Windows fonts in C:\\Windows\\Fonts.
"""

import csv
import datetime
import json
import random
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter, ImageFont

SEED = 23
PAGE_W, PAGE_H = 1275, 1650  # US Letter at 150 dpi
INK = (30, 30, 34)
GRAY = (110, 110, 110)
PEN = (24, 46, 140)
FONT_DIR = Path(r"C:\Windows\Fonts")
FONT_FILES = {
    "sans": "arial.ttf", "sansb": "arialbd.ttf", "serif": "georgia.ttf", "serifb": "georgiab.ttf",
    "seriff": "times.ttf", "mono": "consola.ttf", "monob": "consolab.ttf", "sign": "segoesc.ttf",
    "narrow": "ARIALN.TTF", "narrowb": "ARIALNB.TTF",
}
WATERMARK = "SYNTHETIC SAMPLE - NOT A REAL DOCUMENT"
FOOTER = "Synthetic test document for the immigration case system. All people, companies and numbers are made up."

FOLDERS = {
    "passport": "01-passport", "i94": "02-i94", "degree": "03-degree", "resume": "04-resume",
    "paystub": "05-paystub", "prior_i797": "06-prior-i797", "offer_letter": "07-offer-letter",
    "employment_letter": "08-employment-letter", "recommendation_letter": "09-recommendation-letter",
    "uscis_receipt": "10-uscis-receipt", "uscis_approval": "11-uscis-approval", "uscis_rfe": "12-uscis-rfe",
    "uscis_denial": "13-uscis-denial", "unknown": "14-unknown",
}
MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
PASSPORT_COLORS = [(122, 28, 40), (20, 52, 92), (24, 86, 60), (60, 40, 90), (40, 40, 40)]

_fonts = {}
rng = random.Random(SEED)
manifest = []
DS = {}


# ---------------------------------------------------------------- helpers

def F(name, size):
    key = (name, size)
    if key not in _fonts:
        _fonts[key] = ImageFont.truetype(str(FONT_DIR / FONT_FILES[name]), size)
    return _fonts[key]


def d_(s):
    return datetime.date.fromisoformat(s)


def us(d):
    return d.strftime("%m/%d/%Y")


def long(d):
    return f"{d.strftime('%B')} {d.day}, {d.year}"


def pp_date(d):
    return f"{d.day:02d} {MONTHS[d.month - 1]} {d.year}"


def money(x):
    x = 0.0 if abs(x) < 0.005 else x
    return f"-${-x:,.2f}" if x < 0 else f"${x:,.2f}"


def full_name(a):
    return " ".join(x for x in (a["first_name"], a["middle_name"], a["last_name"]) if x)


def wrap(text, font, width):
    lines, cur = [], ""
    for word in text.split():
        trial = f"{cur} {word}".strip()
        if font.getlength(trial) <= width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def para(d, x, y, text, font, width, fill=INK, lh=1.45):
    for line in wrap(text, font, width):
        d.text((x, y), line, font=font, fill=fill)
        y += int(font.size * lh)
    return y


def page(w=PAGE_W, h=PAGE_H):
    img = Image.new("RGB", (w, h), "white")
    return img, ImageDraw.Draw(img)


def watermark(img, size=70, alpha=34, step=520):
    base = img.convert("RGBA")
    font = F("sansb", size)
    tw = int(font.getlength(WATERMARK)) + 20
    stamp = Image.new("RGBA", (tw, size + 30), (0, 0, 0, 0))
    ImageDraw.Draw(stamp).text((10, 5), WATERMARK, font=font, fill=(150, 30, 30, alpha))
    stamp = stamp.rotate(28, expand=True, resample=Image.BICUBIC)
    for y in range(-stamp.height // 2, base.height, step):
        x = (base.width - stamp.width) // 2 + (y // step % 2) * 60
        layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
        layer.paste(stamp, (x, y), stamp)
        base = Image.alpha_composite(base, layer)
    return base.convert("RGB")


def footer(d, h=PAGE_H, w=PAGE_W):
    d.line([70, h - 70, w - 70, h - 70], fill=(200, 200, 200), width=1)
    d.text((70, h - 58), FOOTER, font=F("sans", 15), fill=GRAY)


def letterhead(d, name, line1, contact, color):
    d.rectangle([0, 0, PAGE_W, 16], fill=color)
    d.ellipse([70, 50, 140, 120], fill=color)
    d.text((105, 85), name[0], font=F("serifb", 40), fill="white", anchor="mm")
    d.text((160, 50), name, font=F("serifb", 34), fill=color)
    d.text((160, 96), line1, font=F("sans", 18), fill=GRAY)
    for i, c in enumerate(contact):
        d.text((PAGE_W - 70, 56 + i * 24), c, font=F("sans", 17), fill=GRAY, anchor="ra")
    d.line([70, 140, PAGE_W - 70, 140], fill=color, width=2)
    return 180


def scan(img, strength=1.0, gray=False):
    if gray:
        img = img.convert("L").convert("RGB")
    img = img.rotate(rng.uniform(-0.7, 0.7) * strength, resample=Image.BICUBIC, fillcolor="white")
    noise = Image.effect_noise(img.size, 24).convert("RGB")
    img = Image.blend(img, noise, 0.05 * strength)
    img = ImageEnhance.Brightness(img).enhance(1.04)
    return img.filter(ImageFilter.GaussianBlur(0.35 * strength))


def save_pdf(img, path):
    img.save(path, "PDF", resolution=150)


def rounded(img, radius=26):
    mask = Image.new("L", img.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, img.width - 1, img.height - 1], radius, fill=255)
    out = img.convert("RGBA")
    out.putalpha(mask)
    return out


def photograph(obj_rgba, W=1800, H=1350, max_angle=5, blur=0.8):
    base = rng.choice([(139, 103, 72), (196, 192, 186), (70, 74, 82), (225, 222, 214), (110, 125, 140)])
    bg = Image.blend(Image.new("RGB", (W, H), base), Image.effect_noise((W, H), 40).convert("RGB"), 0.08)
    grad = Image.linear_gradient("L").rotate(rng.choice([0, 90, 180, 270])).resize((W, H))
    bg = Image.composite(bg, ImageEnhance.Brightness(bg).enhance(0.72), grad)
    rot = obj_rgba.rotate(rng.uniform(-max_angle, max_angle), expand=True, resample=Image.BICUBIC)
    shadow = Image.new("RGBA", rot.size, (0, 0, 0, 0))
    shadow.putalpha(rot.getchannel("A").point(lambda a: int(a * 0.45)))
    shadow = shadow.filter(ImageFilter.GaussianBlur(14))
    x, y = max(0, (W - rot.width) // 2 + rng.randint(-30, 30)), max(0, (H - rot.height) // 2 + rng.randint(-25, 25))
    canvas = bg.convert("RGBA")
    canvas.alpha_composite(shadow, (x + 14, y + 18))
    canvas.alpha_composite(rot, (x, y))
    out = canvas.convert("RGB").filter(ImageFilter.GaussianBlur(blur))
    return ImageEnhance.Contrast(out).enhance(rng.uniform(0.9, 1.05))


def avatar(w, h, seed_text):
    r = random.Random(seed_text)
    im = Image.new("RGB", (w, h), (214, 220, 228))
    d = ImageDraw.Draw(im)
    skin = r.choice([(236, 200, 170), (198, 150, 115), (141, 96, 66), (222, 180, 140), (170, 120, 90)])
    hair = r.choice([(30, 24, 20), (70, 50, 35), (110, 80, 50), (20, 20, 20)])
    d.ellipse([w * 0.08, h * 0.72, w * 0.92, h * 1.35], fill=r.choice([(60, 80, 120), (90, 90, 90), (40, 40, 50), (50, 100, 80)]))
    d.ellipse([w * 0.27, h * 0.18, w * 0.73, h * 0.68], fill=skin)
    d.chord([w * 0.24, h * 0.11, w * 0.76, h * 0.5], 180, 360, fill=hair)
    return im


def kv(d, x, y, label, value, lw=300, size=22, bold=True):
    d.text((x, y), label, font=F("sans", size - 4), fill=GRAY)
    d.text((x + lw, y - 2), str(value), font=F("sansb" if bold else "sans", size), fill=INK)
    return y + int(size * 1.75)


def signature(d, x, y, name, size=40):
    d.text((x, y), name, font=F("sign", size), fill=(20, 30, 90))


def record(path, doc_type, case=None, a=None, slot="", status="accepted", reason="", fields=None,
           uploaded_by="applicant", uploaded_at="", scenario="standard"):
    cid = case["case_id"] if case else ""
    manifest.append(dict(
        file=path.as_posix(), doc_type=doc_type, case_id=cid, applicant_id=a["applicant_id"] if a else "",
        slot=slot or doc_type, uploaded_by=uploaded_by, uploaded_at=uploaded_at, scenario=scenario,
        expected_status=status, needs_review=status != "accepted", review_reason=reason,
        s3_key=f"tenants/northgate/cases/{cid}/{path.name}" if cid else f"tenants/northgate/inbox/{path.name}",
        fields=fields or {},
    ))


# ---------------------------------------------------------------- MRZ

def mrz_check(s):
    vals = {c: i for i, c in enumerate("0123456789")}
    vals.update({chr(65 + i): 10 + i for i in range(26)})
    vals["<"] = 0
    return str(sum(vals[c] * w for c, w in zip(s, [7, 3, 1] * 20)) % 10)


def mrz_name(text):
    return "".join(c if c.isalpha() else "<" for c in text.upper())


def mrz_lines(a):
    code = a["citizenship_code"]
    given = " ".join(x for x in (a["first_name"], a["middle_name"]) if x)
    l1 = (f"P<{code}{mrz_name(a['last_name'])}<<{mrz_name(given)}" + "<" * 44)[:44]
    num = (a["passport_number"] + "<" * 9)[:9]
    dob = d_(a["date_of_birth"]).strftime("%y%m%d")
    exp = d_(a["passport_expiry_date"]).strftime("%y%m%d")
    personal = "<" * 14
    part = num + mrz_check(num) + code + dob + mrz_check(dob) + a["sex"] + exp + mrz_check(exp) + personal + mrz_check(personal)
    comp = num + mrz_check(num) + dob + mrz_check(dob) + exp + mrz_check(exp) + personal + mrz_check(personal)
    return l1, part + mrz_check(comp)


# ---------------------------------------------------------------- 1. passport

def passport(a, out, blurry=False):
    W, H = 1250, 880
    color = PASSPORT_COLORS[sum(map(ord, a["citizenship_code"])) % len(PASSPORT_COLORS)]
    img = Image.new("RGB", (W, H), (246, 240, 228))
    d = ImageDraw.Draw(img)
    for i in range(0, W, 14):
        d.arc([i - 300, 120, i + 300, 900], 200, 340, fill=(235, 226, 210), width=1)
    d.rectangle([0, 0, W, 86], fill=color)
    d.text((36, 18), "PASSPORT", font=F("serifb", 42), fill="white")
    d.text((W - 36, 26), a["passport_country"].upper(), font=F("sansb", 30), fill="white", anchor="ra")
    d.text((36, 96), "SYNTHETIC SAMPLE - NOT A TRAVEL DOCUMENT", font=F("sansb", 20), fill=(170, 30, 30))
    img.paste(avatar(300, 380, a["applicant_id"]), (36, 140))
    x0, x1 = 370, 800
    lab, val = F("sans", 17), F("sansb", 27)

    def row(x, y, k, v):
        d.text((x, y), k, font=lab, fill=(110, 90, 70))
        d.text((x, y + 20), v, font=val, fill=INK)

    given = " ".join(x for x in (a["first_name"], a["middle_name"]) if x).upper()
    row(x0, 136, "Type", "P")
    row(x0 + 120, 136, "Country code", a["citizenship_code"])
    row(x1, 136, "Passport No.", a["passport_number"])
    row(x0, 206, "Surname", a["last_name"].upper())
    row(x0, 276, "Given names", given)
    row(x0, 346, "Nationality", a["citizenship"].upper())
    row(x0, 416, "Date of birth", pp_date(d_(a["date_of_birth"])))
    row(x1, 416, "Sex", a["sex"])
    row(x0, 486, "Place of birth", a["city_of_birth"].upper())
    row(x0, 556, "Date of issue", pp_date(d_(a["passport_issue_date"])))
    row(x1, 556, "Date of expiry", pp_date(d_(a["passport_expiry_date"])))
    row(x0, 626, "Authority", "MINISTRY OF FOREIGN AFFAIRS (SAMPLE)")
    signature(d, 40, 540, f"{a['first_name']} {a['last_name']}", 34)
    l1, l2 = mrz_lines(a)
    d.rectangle([0, 700, W, H], fill=(250, 248, 242))
    d.text((36, 722), l1, font=F("mono", 37), fill=INK)
    d.text((36, 790), l2, font=F("mono", 37), fill=INK)
    img = watermark(img, size=30, alpha=55, step=220)
    photo = photograph(rounded(img, 18), blur=6.5 if blurry else 0.8)
    photo.save(out, "JPEG", quality=60 if blurry else 84)
    return dict(surname=a["last_name"].upper(), given_names=given, passport_number=a["passport_number"],
                country_code=a["citizenship_code"], nationality=a["citizenship"].upper(),
                date_of_birth=a["date_of_birth"], sex=a["sex"], place_of_birth=a["city_of_birth"].upper(),
                date_of_issue=a["passport_issue_date"], date_of_expiry=a["passport_expiry_date"],
                mrz_line1=l1, mrz_line2=l2)


def driving_licence(a, out):
    W, H = 1012, 638
    card = Image.new("RGB", (W, H), (236, 241, 246))
    d = ImageDraw.Draw(card)
    d.rectangle([0, 0, W, 92], fill=(24, 52, 98))
    d.text((34, 18), "SAMPLE STATE", font=F("serifb", 40), fill="white")
    d.text((W - 34, 28), "DRIVER LICENSE", font=F("sansb", 30), fill="white", anchor="ra")
    d.text((34, 100), "SAMPLE - NOT A GOVERNMENT ID", font=F("sansb", 22), fill=(180, 30, 30))
    card.paste(avatar(250, 310, a["applicant_id"]), (34, 140))
    lab, val = F("sans", 17), F("sansb", 27)
    for i, (k, v) in enumerate([("DL", "S9990" + a["passport_number"][1:5]), ("LN", a["last_name"].upper()),
                                ("FN", a["first_name"].upper()), ("DOB", us(d_(a["date_of_birth"]))),
                                ("EXP", "08/02/2030")]):
        d.text((316, 150 + i * 56), k, font=lab, fill=(180, 30, 30))
        d.text((376, 144 + i * 56), v, font=val, fill=INK)
    card = watermark(card, size=34, alpha=60, step=230)
    photograph(rounded(card), W=1600, H=1200, max_angle=8).save(out, "JPEG", quality=82)


# ---------------------------------------------------------------- 2. I-94 printout

def i94(a, out):
    img, d = page()
    d.rectangle([0, 0, PAGE_W, 110], fill=(18, 44, 82))
    d.text((70, 28), "I-94 Official Website", font=F("sansb", 34), fill="white")
    d.text((70, 72), "SAMPLE PRINTOUT - NOT ISSUED BY U.S. CUSTOMS AND BORDER PROTECTION", font=F("sans", 18), fill=(210, 220, 235))
    d.text((70, 150), "Most Recent I-94", font=F("sansb", 40), fill=INK)
    y = 230
    y = kv(d, 70, y, "Admission I-94 Record Number:", a["i94_number"], 430, 26)
    y = kv(d, 70, y, "Most Recent Date of Entry:", d_(a["last_entry_date"]).strftime("%Y %B %d"), 430, 26)
    y = kv(d, 70, y, "Class of Admission:", a["i94_class"], 430, 26)
    admit = a["i94_admit_until"] if a["i94_admit_until"] == "D/S" else us(d_(a["i94_admit_until"]))
    y = kv(d, 70, y, "Admit Until Date:", admit, 430, 26)
    y += 30
    d.text((70, y), "Details provided on the I-94 Information form:", font=F("sansb", 24), fill=INK)
    y += 60
    y = kv(d, 70, y, "Last/Surname:", a["last_name"].upper(), 430, 24)
    y = kv(d, 70, y, "First (Given) Name:", " ".join(x for x in (a["first_name"], a["middle_name"]) if x).upper(), 430, 24)
    y = kv(d, 70, y, "Birth Date:", d_(a["date_of_birth"]).strftime("%Y %B %d"), 430, 24)
    y = kv(d, 70, y, "Document Number:", a["passport_number"], 430, 24)
    y = kv(d, 70, y, "Country of Citizenship:", a["citizenship"].upper(), 430, 24)
    y += 40
    para(d, 70, y, "Effective April 30, 2013, DHS began automating the admission process. This printout is a synthetic "
                   "sample created for software testing and is not a record of any real admission.", F("sans", 19), PAGE_W - 140, GRAY)
    footer(d)
    save_pdf(watermark(img), out)
    return dict(admission_record_number=a["i94_number"], surname=a["last_name"].upper(),
                given_name=" ".join(x for x in (a["first_name"], a["middle_name"]) if x).upper(),
                birth_date=a["date_of_birth"], document_number=a["passport_number"],
                country_of_citizenship=a["citizenship"].upper(), most_recent_entry=a["last_entry_date"],
                class_of_admission=a["i94_class"], admit_until=a["i94_admit_until"])


# ---------------------------------------------------------------- 3. degree

def degree(a, out):
    W, H = 1650, 1275
    img = Image.new("RGB", (W, H), (252, 249, 240))
    d = ImageDraw.Draw(img)
    d.rectangle([40, 40, W - 40, H - 40], outline=(120, 90, 40), width=6)
    d.rectangle([60, 60, W - 60, H - 60], outline=(170, 140, 80), width=2)
    holder = a["former_name"] or full_name(a)
    cx = W // 2
    d.text((cx, 170), a["degree_institution"], font=F("serifb", 64), fill=(60, 40, 20), anchor="mm")
    d.text((cx, 260), "upon the recommendation of the Faculty has conferred upon", font=F("serif", 28), fill=INK, anchor="mm")
    d.text((cx, 380), holder, font=F("sign", 70), fill=(20, 20, 50), anchor="mm")
    d.text((cx, 490), "the degree of", font=F("serif", 28), fill=INK, anchor="mm")
    d.text((cx, 570), a["degree_level"], font=F("serifb", 58), fill=(60, 40, 20), anchor="mm")
    d.text((cx, 650), f"in {a['degree_field']}", font=F("serif", 40), fill=INK, anchor="mm")
    d.text((cx, 740), "with all the rights, privileges and honors pertaining thereto.", font=F("serif", 26), fill=INK, anchor="mm")
    conf = d_(a["degree_date"])
    d.text((cx, 810), f"Conferred on {long(conf)}", font=F("serif", 28), fill=INK, anchor="mm")
    d.ellipse([cx - 110, 880, cx + 110, 1100], outline=(150, 110, 40), width=6)
    d.text((cx, 990), "SEAL\n(sample)", font=F("serifb", 26), fill=(150, 110, 40), anchor="mm", align="center")
    for x, who in ((330, "President"), (W - 330, "Registrar")):
        signature(d, x - 120, 1000, rng.choice(["A. Whitmore", "J. Calder", "R. Okoye", "M. Lindqvist"]), 34)
        d.line([x - 170, 1060, x + 170, 1060], fill=INK, width=2)
        d.text((x, 1080), who, font=F("serif", 24), fill=INK, anchor="ma")
    d.text((cx, H - 90), FOOTER, font=F("sans", 16), fill=GRAY, anchor="mm")
    img = watermark(img, size=60, step=480)
    save_pdf(scan(img, 0.8), out)
    return dict(holder_name=holder, degree=a["degree_level"], field_of_study=a["degree_field"],
                institution=a["degree_institution"], conferral_date=a["degree_date"])


# ---------------------------------------------------------------- 4. resume

def resume(a, case, e, out):
    img, d = page()
    name = full_name(a)
    d.text((70, 70), name, font=F("sansb", 46), fill=(20, 50, 90))
    d.text((70, 132), f"{a['email']}  |  {a['phone']}", font=F("sans", 20), fill=GRAY)
    d.line([70, 175, PAGE_W - 70, 175], fill=(20, 50, 90), width=3)
    y = 200
    d.text((70, y), "SUMMARY", font=F("sansb", 22), fill=(20, 50, 90)); y += 38
    y = para(d, 70, y, f"{case['job_title']} with experience in {a['degree_field'].lower()}, building and shipping "
                       "production systems with cross-functional teams.", F("sans", 21), PAGE_W - 140) + 20
    d.text((70, y), "EXPERIENCE", font=F("sansb", 22), fill=(20, 50, 90)); y += 40
    if a["in_us"] and a["current_status"] in ("F-1", "H-1B"):
        cur_emp, since = e["name"], d_(case["opened_on"]).year - (1 if a["current_status"] == "F-1" else 3)
    else:
        cur_emp, since = f"{e['name'].split(' (')[0]} International Ltd.", d_(case["opened_on"]).year - 4
    cur_title = case["job_title"] if case["visa_type"] != "H1B_NEW" else f"{case['job_title']} (OPT)"
    jobs = [(cur_title, cur_emp, f"{since} - Present"),
            (rng.choice(["Graduate Research Assistant", "Engineer", "Analyst", "Associate"]),
             rng.choice(["Northfield Research Lab", "Bluewater Systems", "Orchid Data Co.", "Granite Works Ltd."]),
             f"{since - 3} - {since}")]
    for t, emp, when in jobs:
        d.text((70, y), t, font=F("sansb", 22), fill=INK)
        d.text((PAGE_W - 70, y), when, font=F("sans", 20), fill=GRAY, anchor="ra")
        d.text((70, y + 32), emp, font=F("sans", 20), fill=GRAY); y += 70
        for b in rng.sample(["Designed and shipped features used by thousands of customers.",
                             "Led code reviews and mentored two junior engineers.",
                             "Cut processing time by a third by reworking the data pipeline.",
                             "Wrote test suites and monitoring for critical services.",
                             "Presented results to leadership and partner teams."], 3):
            d.text((90, y), "\u2022", font=F("sans", 20), fill=INK)
            y = para(d, 115, y, b, F("sans", 20), PAGE_W - 200) + 4
        y += 18
    d.text((70, y), "EDUCATION", font=F("sansb", 22), fill=(20, 50, 90)); y += 40
    deg = f"{a['degree_level']}, {a['degree_field']}"
    d.text((70, y), deg, font=F("sansb", 21), fill=INK)
    d.text((PAGE_W - 70, y), str(d_(a["degree_date"]).year), font=F("sans", 20), fill=GRAY, anchor="ra")
    d.text((70, y + 30), a["degree_institution"], font=F("sans", 20), fill=GRAY); y += 90
    d.text((70, y), "SKILLS", font=F("sansb", 22), fill=(20, 50, 90)); y += 40
    para(d, 70, y, "Python, SQL, cloud services, testing, data modelling, technical writing", F("sans", 20), PAGE_W - 140)
    footer(d)
    save_pdf(watermark(img), out)
    return dict(name=name, email=a["email"], phone=a["phone"], current_title=cur_title, current_employer=cur_emp,
                highest_degree=deg, institution=a["degree_institution"])


# ---------------------------------------------------------------- 5. pay stub

def paystub(a, case, e, out):
    opened = d_(case["opened_on"])
    end = opened.replace(day=15) if opened.day > 15 else (opened.replace(day=1) - datetime.timedelta(days=1))
    start = end.replace(day=1) if end.day == 15 else end.replace(day=16)
    pay_date = end + datetime.timedelta(days=5)
    annual = case["annual_wage"] * (0.9 if case["visa_type"] == "H1B_NEW" else 1.0)
    gross = round(annual / 24, 2)
    periods = (end.month - 1) * 2 + (2 if end.day > 15 else 1)
    fed, ss, med, st = round(gross * 0.16, 2), round(gross * 0.062, 2), round(gross * 0.0145, 2), round(gross * 0.04, 2)
    if a["current_status"] == "F-1":
        ss = med = 0  # F-1 students are usually exempt from FICA
    net = round(gross - fed - ss - med - st, 2)
    img, d = page()
    color = tuple(e["color"])
    y = letterhead(d, e["name"], f"{e['address']}, {e['city']}, {e['state']} {e['zip']}", [e["phone"]], color)
    d.text((70, y), "EARNINGS STATEMENT", font=F("sansb", 32), fill=INK); y += 60
    y0 = y
    kv(d, 70, y, "Employee", full_name(a), 200, 22); kv(d, 700, y, "Pay date", us(pay_date), 200, 22); y += 40
    kv(d, 70, y, "Employee ID", f"EMP-{a['applicant_id'][1:]}{case['case_id'][-3:]}", 200, 22)
    kv(d, 700, y, "Period", f"{us(start)} - {us(end)}", 200, 22); y += 40
    kv(d, 70, y, "Job title", case["job_title"], 200, 22); y += 70
    d.rectangle([70, y, PAGE_W - 70, y + 40], fill=(236, 240, 244))
    for x, t in ((82, "Earnings / deductions"), (700, "Current"), (960, "Year to date")):
        d.text((x, y + 8), t, font=F("sansb", 20), fill=INK)
    y += 54
    rows = [("Regular salary", gross), ("Federal income tax", -fed), ("Social Security", -ss),
            ("Medicare", -med), ("State income tax", -st)]
    for label, amt in rows:
        d.text((82, y), label, font=F("sans", 21), fill=INK)
        d.text((850, y), money(amt), font=F("mono", 21), fill=INK, anchor="ra")
        d.text((1150, y), money(round(amt * periods, 2)), font=F("mono", 21), fill=INK, anchor="ra")
        y += 38
    d.line([70, y + 6, PAGE_W - 70, y + 6], fill=INK, width=2); y += 20
    d.text((82, y), "NET PAY", font=F("sansb", 24), fill=INK)
    d.text((850, y), money(net), font=F("monob", 24), fill=INK, anchor="ra")
    footer(d)
    save_pdf(scan(watermark(img), 0.6), out)
    return dict(employee_name=full_name(a), employer_name=e["name"], pay_period_start=start.isoformat(),
                pay_period_end=end.isoformat(), pay_date=pay_date.isoformat(), gross_pay=gross,
                net_pay=net, ytd_gross=round(gross * periods, 2))


# ---------------------------------------------------------------- 6. USCIS-style notices

def notice(out, kind, rows, body, form, receipt_no, notice_date):
    img, d = page()
    d.rectangle([0, 0, PAGE_W, 12], fill=(30, 60, 110))
    d.text((70, 50), "SAMPLE NOTICE - NOT ISSUED BY USCIS", font=F("sansb", 24), fill=(170, 30, 30))
    d.text((70, 90), "I-797 style notice (synthetic, for software testing)", font=F("sans", 20), fill=GRAY)
    d.text((PAGE_W - 70, 56), kind, font=F("sansb", 34), fill=INK, anchor="ra")
    d.line([70, 140, PAGE_W - 70, 140], fill=INK, width=2)
    y = 160
    grid = [("Receipt Number", receipt_no), ("Case Type", form), ("Notice Date", us(notice_date))] + rows
    for i, (k, v) in enumerate(grid):
        x = 70 if i % 2 == 0 else 660
        d.rectangle([x, y, x + 560, y + 70], outline=(150, 150, 150), width=1)
        d.text((x + 10, y + 6), k.upper(), font=F("sans", 15), fill=GRAY)
        d.text((x + 10, y + 30), str(v), font=F("sansb", 22), fill=INK)
        if i % 2 == 1:
            y += 80
    if len(grid) % 2 == 1:
        y += 80
    y += 30
    for p in body:
        if p.startswith("## "):
            d.text((70, y), p[3:], font=F("sansb", 23), fill=INK); y += 42
        else:
            y = para(d, 70, y, p, F("seriff", 23), PAGE_W - 140) + 18
    d.text((70, PAGE_H - 160), "Northgate Immigration LLP (attorney of record, sample)", font=F("sans", 19), fill=GRAY)
    d.text((70, PAGE_H - 132), "77 Placeholder Plaza, Suite 1400, Chicago, IL 60601", font=F("sans", 19), fill=GRAY)
    footer(d)
    save_pdf(scan(watermark(img), 0.8, gray=True), out)


def prior_i797(a, case, e, out):
    if case["visa_type"] == "H1B_EXT":
        valid_to = d_(a["i94_admit_until"])
        valid_from = (valid_to.replace(year=valid_to.year - 3) + datetime.timedelta(days=1))
        rec, form, cls, pet = f"TST{valid_from.year % 100}9{int(case['case_id'][3:]) + 5000:07d}", "I-129 Petition for a Nonimmigrant Worker", "H-1B", e["name"]
        kind = "Approval Notice"
    else:
        valid_from = d_(case["opened_on"]) - datetime.timedelta(days=200)
        valid_to = valid_from + datetime.timedelta(days=364)
        rec, form, cls, pet = f"TST{valid_from.year % 100}9{int(case['case_id'][3:]) + 7000:07d}", "I-765 Application for Employment Authorization", "(c)(3)(B) OPT", "-"
        kind = "Approval Notice"
    notice_date = valid_from - datetime.timedelta(days=21)
    rows = [("Beneficiary / Applicant", full_name(a).upper()), ("Petitioner", pet), ("Class", cls),
            ("Valid From", us(valid_from)), ("Valid To", us(valid_to))]
    body = ["The above petition or application has been approved for the validity period shown.",
            "This notice is a synthetic sample made for testing. It does not grant any status or benefit."]
    notice(out, kind, rows, body, form, rec, notice_date)
    return dict(notice_type="approval", receipt_number=rec, form=form.split()[0], classification=cls,
                petitioner=pet, beneficiary=full_name(a).upper(), notice_date=notice_date.isoformat(),
                valid_from=valid_from.isoformat(), valid_to=valid_to.isoformat())


def uscis_receipt(a, case, e, out):
    rdate = d_(case["receipt_date"])
    nd = rdate + datetime.timedelta(days=3)
    rows = [("Received Date", us(rdate)), ("Petitioner", e["name"]), ("Beneficiary", full_name(a).upper()),
            ("Class Requested", case["classification"])]
    body = ["## Receipt Notice",
            "We have received your form and are processing it. Keep this notice; use the receipt number above "
            "when you contact us about this case." + (" Premium processing was requested." if case["premium_processing"] else ""),
            "This notice is a synthetic sample made for testing."]
    notice(out, "Receipt Notice", rows, body, "I-129 Petition for a Nonimmigrant Worker", case["receipt_number"], nd)
    return dict(notice_type="receipt", receipt_number=case["receipt_number"], form="I-129", received_date=rdate.isoformat(),
                notice_date=nd.isoformat(), petitioner=e["name"], beneficiary=full_name(a).upper(),
                classification=case["classification"])


def uscis_approval(a, case, e, out):
    nd = d_(case["decision_date"])
    rows = [("Received Date", us(d_(case["receipt_date"]))), ("Petitioner", e["name"]),
            ("Beneficiary", full_name(a).upper()), ("Class", case["classification"]),
            ("Valid From", us(d_(case["valid_from"]))), ("Valid To", us(d_(case["valid_to"])))]
    body = ["## Approval Notice",
            "The above petition has been approved for the validity period shown. "
            + ("The beneficiary's status has been extended/changed; the I-94 below is valid for the same period."
               if case["requested_action"] != "consular_notification" else "Notification was sent to the consulate."),
            "This notice is a synthetic sample made for testing. It does not grant any status or benefit."]
    notice(out, "Approval Notice", rows, body, "I-129 Petition for a Nonimmigrant Worker", case["receipt_number"], nd)
    return dict(notice_type="approval", receipt_number=case["receipt_number"], form="I-129",
                notice_date=nd.isoformat(), petitioner=e["name"], beneficiary=full_name(a).upper(),
                classification=case["classification"], valid_from=case["valid_from"], valid_to=case["valid_to"])


def uscis_rfe(a, case, e, rfe, out):
    nd = d_(rfe["issued_on"])
    due = d_(rfe["response_due"])
    rows = [("Petitioner", e["name"]), ("Beneficiary", full_name(a).upper()), ("Response Due", us(due))]
    body = ["## Request for Evidence",
            f"The evidence submitted is not sufficient to establish eligibility. Topic: {rfe['topic']}.",
            f"What is needed: {rfe['issues']}.",
            f"Submit the requested evidence with this notice on top by {long(due)}. If you do not respond by that date, "
            "the petition may be denied.",
            "This notice is a synthetic sample made for testing."]
    notice(out, "Request for Evidence", rows, body, "I-129 Petition for a Nonimmigrant Worker", rfe["receipt_number"], nd)
    return dict(notice_type="rfe", receipt_number=rfe["receipt_number"], form="I-129", notice_date=nd.isoformat(),
                response_due=due.isoformat(), petitioner=e["name"], beneficiary=full_name(a).upper(),
                topic=rfe["topic"])


def uscis_denial(a, case, e, out):
    nd = d_(case["decision_date"])
    reason = ("The record does not show that the beneficiary has been employed abroad in a primarily managerial "
              "or executive capacity, or that the proposed U.S. role is primarily managerial.")
    rows = [("Petitioner", e["name"]), ("Beneficiary", full_name(a).upper()), ("Class Requested", case["classification"])]
    body = ["## Decision", f"The petition is denied. {reason}",
            "You may file a motion to reopen or reconsider within 33 days of this notice.",
            "This notice is a synthetic sample made for testing."]
    notice(out, "Denial Notice", rows, body, "I-129 Petition for a Nonimmigrant Worker", case["receipt_number"], nd)
    return dict(notice_type="denial", receipt_number=case["receipt_number"], form="I-129", notice_date=nd.isoformat(),
                petitioner=e["name"], beneficiary=full_name(a).upper(), reason=reason,
                motion_deadline=(nd + datetime.timedelta(days=33)).isoformat())


# ---------------------------------------------------------------- 7. letters

def letter_page(e, date, to_lines, subject, paragraphs, signer, signer_title, accept_by=None, foreign=False):
    img, d = page()
    name = f"{e['name'].split(' (')[0]} International Ltd." if foreign else e["name"]
    addr = "12 Overseas Example Road, London, UK (sample)" if foreign else f"{e['address']}, {e['city']}, {e['state']} {e['zip']}"
    y = letterhead(d, name, addr, [e["phone"], e["domain"]], tuple(e["color"]))
    d.text((70, y), long(date), font=F("serif", 22), fill=INK); y += 50
    for t in to_lines:
        d.text((70, y), t, font=F("serif", 22), fill=INK); y += 32
    y += 20
    d.text((70, y), subject, font=F("serifb", 23), fill=INK); y += 50
    for p in paragraphs:
        y = para(d, 70, y, p, F("serif", 22), PAGE_W - 140) + 16
    y += 10
    d.text((70, y), "Sincerely,", font=F("serif", 22), fill=INK); y += 40
    signature(d, 70, y, signer, 38); y += 70
    d.text((70, y), signer, font=F("serifb", 22), fill=INK)
    d.text((70, y + 30), signer_title, font=F("serif", 21), fill=GRAY)
    if accept_by is not None:
        who, signed = accept_by
        y += 100
        d.text((70, y), "Accepted and agreed:", font=F("serifb", 22), fill=INK)
        if signed:
            signature(d, 360, y - 16, who, 36)
        d.line([350, y + 30, 820, y + 30], fill=INK, width=1)
        d.text((350, y + 38), who, font=F("serif", 19), fill=GRAY)
    footer(d)
    return scan(watermark(img), 0.7)


def offer_letter(a, case, e, out):
    date = d_(case["opened_on"]) - datetime.timedelta(days=20)
    start = d_(case["requested_start"])
    paras = [f"Dear {a['first_name']},",
             f"We are pleased to offer you the position of {case['job_title']} at {e['name']}. Your annual base "
             f"salary will be {money(case['annual_wage'])[:-3]}, paid semi-monthly.",
             f"Your expected start date is {long(start)}, subject to approval of the {case['classification']} petition "
             f"we will file for you. Your work location will be {case['worksite']}.",
             "This offer is contingent on your continued work authorization and on standard background checks."]
    img = letter_page(e, date, [full_name(a), a["email"]], f"Offer of employment: {case['job_title']}", paras,
                      e["signatory"], f"{e['signatory_title']}, {e['name']}", accept_by=(full_name(a), True))
    save_pdf(img, out)
    return dict(employee_name=full_name(a), employer_name=e["name"], job_title=case["job_title"],
                annual_salary=case["annual_wage"], start_date=start.isoformat(), worksite=case["worksite"],
                letter_date=date.isoformat(), signed_by_employer=True, signed_by_employee=True)


def employment_letter(a, case, e, out):
    date = d_(case["opened_on"]) + datetime.timedelta(days=4)
    foreign = case["visa_type"] == "L1A"
    if foreign:
        since = date.replace(year=date.year - 4, month=3, day=1)
        purpose = "l1_qualifying_employment"
        paras = [f"This letter confirms that {full_name(a)} has been employed full time by {e['name'].split(' (')[0]} "
                 f"International Ltd., an affiliate of {e['name']}, since {long(since)}.",
                 f"Since that date {a['first_name']} has worked as {case['job_title']}, managing a team of "
                 f"{rng.randint(6, 14)} engineers through two line managers, setting budgets and making hiring decisions.",
                 f"We intend to transfer {a['first_name']} to {e['name']} in the United States in the same managerial role."]
        signer, title = "Henrik Dahl", "Managing Director"
    elif case["visa_type"] == "H1B_EXT":
        since = d_(a["i94_admit_until"]).replace(year=d_(a["i94_admit_until"]).year - 3)
        purpose = "employment_verification"
        paras = [f"This letter confirms that {full_name(a)} has been employed full time by {e['name']} as "
                 f"{case['job_title']} since {long(since)}, at an annual salary of {money(case['annual_wage'])[:-3]}.",
                 f"We wish to continue employing {a['first_name']} in the same role and are filing to extend H-1B status."]
        signer, title = e["signatory"], e["signatory_title"]
    else:
        since = None
        purpose = "petition_support"
        paras = [f"{e['name']} is filing an H-1B petition for {full_name(a)} to work as {case['job_title']} "
                 f"(SOC {case['soc_code']}).",
                 "The role requires at least a bachelor's degree in computer science, engineering or a closely related "
                 f"field. {a['first_name']} holds a {a['degree_level']} in {a['degree_field']}.",
                 "Duties include designing and building software, reviewing code, and owning services in production."]
        signer, title = e["signatory"], e["signatory_title"]
    img = letter_page(e, date, ["U.S. Citizenship and Immigration Services (sample)"], "Re: " + {
        "l1_qualifying_employment": "Qualifying employment abroad", "employment_verification": "Employment verification",
        "petition_support": "Petition support letter"}[purpose], paras, signer, title, foreign=foreign)
    save_pdf(img, out)
    return dict(employee_name=full_name(a), employer_name=(f"{e['name'].split(' (')[0]} International Ltd." if foreign else e["name"]),
                job_title=case["job_title"], employed_since=since.isoformat() if since else "", purpose=purpose,
                letter_date=date.isoformat(), signer=signer)


RECOMMENDERS = [
    ("Prof. Helena Varga", "Professor of Molecular Biology", "Eastvale University"),
    ("Dr. Samuel Ito", "Director of Research", "Silverbrook Institute of Science"),
    ("Dr. Claire Dubois", "Principal Investigator", "Ashgrove University"),
    ("Prof. Rafael Moreno", "Chair, Bioinformatics", "Northfield University"),
]


def recommendation_letter(a, case, e, out, k):
    r = RECOMMENDERS[(k + (2 if case["case_id"] == "IM-1021" else 0)) % len(RECOMMENDERS)]
    date = d_(case["opened_on"]) + datetime.timedelta(days=6 + k)
    img, d = page()
    y = letterhead(d, r[2], "Department of Research (sample)", ["(555) 555-0190"], (60, 60, 110))
    d.text((70, y), long(date), font=F("serif", 22), fill=INK); y += 60
    d.text((70, y), f"Re: Recommendation for {full_name(a)}", font=F("serifb", 23), fill=INK); y += 50
    collab = case["case_id"] == "IM-0958"
    for p in [
        "To the reviewing officer,",
        f"I am {r[0]}, {r[1]} at {r[2]}. I write in support of {full_name(a)}'s petition as an individual of "
        "extraordinary ability.",
        (f"I have worked with Dr. {a['last_name']} for five years as a co-author on most of her publications."
         if collab else f"I know Dr. {a['last_name']}'s work only through her publications; we have never collaborated."),
        f"Her methods in {a['degree_field'].lower()} are now used by groups across the field, and her results changed how "
        "our laboratory designs experiments.",
        "I recommend her petition without reservation.",
    ]:
        y = para(d, 70, y, p, F("serif", 22), PAGE_W - 140) + 16
    signature(d, 70, y + 20, r[0].split(" ", 1)[1], 38)
    d.text((70, y + 100), r[0], font=F("serifb", 22), fill=INK)
    d.text((70, y + 130), f"{r[1]}, {r[2]}", font=F("serif", 21), fill=GRAY)
    footer(d)
    save_pdf(scan(watermark(img), 0.7), out)
    return dict(beneficiary=full_name(a), author=r[0], author_title=r[1], organization=r[2],
                relationship="collaborator" if collab else "independent", letter_date=date.isoformat())


# ---------------------------------------------------------------- 8. unknown

def utility_bill(out):
    img, d = page()
    y = letterhead(d, "Lakeside Power & Light (sample)", "Customer service (555) 555-0177", ["Account 99-0042-7781"], (0, 110, 90))
    d.text((70, y), "Your monthly statement", font=F("sansb", 32), fill=INK); y += 70
    for k, v in [("Service address", "4410 Example Lane, Apt 12"), ("Billing period", "10/28/2026 - 11/26/2026"),
                 ("Usage", "412 kWh"), ("Amount due", "$61.88"), ("Due date", "12/18/2026")]:
        y = kv(d, 70, y, k, v, 300, 24)
    footer(d)
    save_pdf(scan(watermark(img)), out)


def blank_scan(out):
    img, _ = page()
    save_pdf(scan(img, 1.6, gray=True), out)


# ---------------------------------------------------------------- main

def main(root):
    root = Path(root)
    ds = json.loads((root / "data" / "dataset.json").read_text(encoding="utf-8"))
    apps, emps = ds["applicants"], ds["employers"]
    rfes = {r["case_id"]: r for r in ds["rfes"]}
    docs_dir = root / "documents"
    if docs_dir.exists():
        shutil.rmtree(docs_dir)
    for f in FOLDERS.values():
        (docs_dir / f).mkdir(parents=True)
    slots = {}
    for row in ds["checklist"]:
        slots.setdefault(row["case_id"], []).append(row)

    def path(doc_type, name):
        return docs_dir / FOLDERS[doc_type] / name

    def rel(p):
        return p.relative_to(root)

    def upload_day(case, k):
        opened = d_(case["opened_on"])
        last = min(d_(case["stage_entered_on"]) if case["stage_number"] > 1 else d_(ds["today"]), d_(ds["today"]))
        span = max(0, (last - opened).days - 1)
        return (opened + datetime.timedelta(days=min(span, 1 + k))).isoformat()

    for case in ds["cases"]:
        cid, a, e = case["case_id"], apps[case["applicant_id"]], emps[case["employer_id"]]
        tag = f"{cid}_{a['last_name'].lower()}"
        for k, row in enumerate(slots.get(cid, [])):
            st, dt, slot = row["status"], row["doc_type"], row["slot"]
            if st in ("not_uploaded",):
                continue
            if st == "not_required_import" and dt != "passport":
                continue
            when = upload_day(case, k) if case["source"] != "import" else case["opened_on"]
            who = row["uploaded_by"] if case["source"] != "import" else "firm_admin"
            if dt == "passport":
                if case["scenario"] == "bad_uploads":
                    p = path("passport", f"{tag}_passport.jpg")
                    f = passport(a, p, blurry=True)
                    record(rel(p), "passport", case, a, slot, "rejected", "Photo too blurry to read; ask for a new photo",
                           f, who, when, "blurry_photo")
                    p = path("unknown", f"{tag}_uploaded-as-passport.jpg")
                    driving_licence(a, p)
                    record(rel(p), "unknown", case, a, slot, "rejected",
                           "A driving licence was uploaded in the passport slot", {}, who, when, "wrong_document")
                    continue
                p = path("passport", f"{tag}_passport.jpg")
                f = passport(a, p)
                status, reason, scen = "accepted", "", "standard"
                if case["scenario"] == "expired_passport":
                    status, reason, scen = "needs_review", "Passport expired on 2026-09-30", "expired"
                elif case["scenario"] == "passport_expiring":
                    scen = "expires_soon"
                record(rel(p), "passport", case, a, slot, status, reason, f, who, when, scen)
            elif dt == "i94":
                p = path("i94", f"{tag}_i94.pdf")
                scen = "admit_until_soon" if case["scenario"] == "i94_expiring" else "standard"
                record(rel(p), "i94", case, a, slot, "accepted", "", i94(a, p), who, when, scen)
            elif dt == "degree":
                p = path("degree", f"{tag}_degree.pdf")
                f = degree(a, p)
                if a["former_name"]:
                    record(rel(p), "degree", case, a, slot, "needs_review",
                           f"Name on degree ({a['former_name']}) differs from passport", f, who, when, "former_name")
                else:
                    record(rel(p), "degree", case, a, slot, "accepted", "", f, who, when)
            elif dt == "resume":
                p = path("resume", f"{tag}_resume.pdf")
                record(rel(p), "resume", case, a, slot, "accepted", "", resume(a, case, e, p), who, when)
            elif dt == "paystub":
                p = path("paystub", f"{tag}_paystub.pdf")
                record(rel(p), "paystub", case, a, slot, "accepted", "", paystub(a, case, e, p), who, when)
            elif dt == "prior_i797":
                p = path("prior_i797", f"{tag}_prior-i797.pdf")
                record(rel(p), "prior_i797", case, a, slot, "accepted", "", prior_i797(a, case, e, p), who, when)
            elif dt == "offer_letter":
                p = path("offer_letter", f"{tag}_offer-letter.pdf")
                record(rel(p), "offer_letter", case, a, slot, "accepted", "", offer_letter(a, case, e, p), "employer", when)
            elif dt == "employment_letter":
                p = path("employment_letter", f"{tag}_employment-letter.pdf")
                record(rel(p), "employment_letter", case, a, slot, "accepted", "", employment_letter(a, case, e, p), "employer", when)
            elif dt == "recommendation_letter":
                n = int(slot.rsplit("_", 1)[1])
                p = path("recommendation_letter", f"{tag}_recommendation-{n}.pdf")
                f = recommendation_letter(a, case, e, p, n - 1)
                record(rel(p), "recommendation_letter", case, a, slot, "accepted", "", f, "employer", when,
                       "collaborator_letter" if f["relationship"] == "collaborator" else "standard")

        # USCIS notices the paralegal uploads
        if case["receipt_number"] and case.get("receipt_date") and case["case_id"] != "IM-0899":
            p = path("uscis_receipt", f"{tag}_receipt-notice.pdf")
            when = case["stage_entered_on"] if case["source"] != "import" else case["opened_on"]
            record(rel(p), "uscis_receipt", case, a, "uscis_receipt", "accepted", "", uscis_receipt(a, case, e, p),
                   "paralegal", when)
        if case["decision"] == "approved":
            p = path("uscis_approval", f"{tag}_approval-notice.pdf")
            when = case["opened_on"] if case["source"] == "import" else case["stage_entered_on"]
            record(rel(p), "uscis_approval", case, a, "uscis_decision", "accepted", "", uscis_approval(a, case, e, p),
                   "firm_admin" if case["source"] == "import" else "paralegal", when)
        if case["decision"] == "denied":
            p = path("uscis_denial", f"{tag}_denial-notice.pdf")
            record(rel(p), "uscis_denial", case, a, "uscis_decision", "accepted", "", uscis_denial(a, case, e, p),
                   "paralegal", case["stage_entered_on"])
        if cid in rfes:
            r = rfes[cid]
            p = path("uscis_rfe", f"{tag}_rfe-notice.pdf")
            when = case["opened_on"] if case["source"] == "import" else (d_(r["issued_on"]) + datetime.timedelta(days=3)).isoformat()
            record(rel(p), "uscis_rfe", case, a, "uscis_rfe", "accepted", "", uscis_rfe(a, case, e, r, p),
                   "firm_admin" if case["source"] == "import" else "paralegal", when)

    # strays with no case: the classifier should send these to review
    p = path("unknown", "inbox_utility-bill.pdf")
    utility_bill(p)
    record(rel(p), "unknown", None, None, "", "rejected", "Not an immigration document (utility bill)", {}, "applicant",
           ds["today"], "not_immigration")
    p = path("unknown", "inbox_blank-scan.pdf")
    blank_scan(p)
    record(rel(p), "unknown", None, None, "", "rejected", "Blank page", {}, "applicant", ds["today"], "blank")

    for i, m in enumerate(manifest, 1):
        m["doc_id"] = f"DOC-{i:04d}"
    cols = ["doc_id", "file", "doc_type", "case_id", "applicant_id", "slot", "uploaded_by", "uploaded_at",
            "scenario", "expected_status", "needs_review", "review_reason", "s3_key"]
    with open(root / "manifest.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(manifest)
    with open(root / "manifest.json", "w", encoding="utf-8") as f:
        json.dump([{c: m[c] for c in cols + ["fields"]} for m in manifest], f, indent=2)
    counts = {}
    for m in manifest:
        counts[m["doc_type"]] = counts.get(m["doc_type"], 0) + 1
    print(len(manifest), "files", counts, "review:", sum(m["needs_review"] for m in manifest))


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else ".")
