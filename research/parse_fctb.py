"""Parse proximate rows (energy, protein, fat, carbs, fibre) from the
Food Composition Table for Bangladesh (INFS, University of Dhaka, 1st ed. June 2013),
using `pdftotext -raw` output. Writes ../app/data/fctb.json and a CSV for checking.

Proximate row layout (per 100 g edible portion):
code  English name  Bengali name  edible  (kcal)  kJ  water  protein  fat  carb  fibre  ash
"""
import json, re, sys, csv
from pathlib import Path

raw = Path(sys.argv[1]).read_text(encoding="utf-8", errors="replace").splitlines()
out_json, out_csv = Path(sys.argv[2]), Path(sys.argv[3])

NUM = r"\[?-?[\d.]+\]?|[Tt]r|-"
prox = re.compile(
    r"^(\d\d_\d{4}) (.+?) (?:(\d\.\d\d) )?\((\d+)\) (\d+) "
    rf"({NUM}) ({NUM}) ({NUM}) ({NUM}) ({NUM})(?: ({NUM}))?\s*$"
)
# English name only, from the minerals table: code, name, then 8 numbers
mine = re.compile(rf"^(\d\d_\d{{4}}) (.+?) ((?:(?:{NUM}) ){{7}}(?:{NUM}))\s*$")

def num(s):
    s = s.strip("[]")
    if s.lower() in ("tr", "-"):
        return 0.0 if s.lower() == "tr" else None
    try:
        return float(s)
    except ValueError:
        return None

english = {}
for line in raw:
    m = mine.match(line.strip())
    if m and m.group(1) not in english:
        name = m.group(2).strip()
        if not re.search(r"\d\.\d\d$", name):
            english[m.group(1)] = name

# join a code line with following lines when the name wraps
joined = []
for i, line in enumerate(raw):
    if re.match(r"^\d\d_\d{4}( |$)", line):
        buf = line.strip()
        for j in range(1, 7):
            if re.search(r"\(\d+\) \d+ (\S+ ){5}", buf) or i + j >= len(raw):
                break
            nxt = raw[i + j].strip()
            if re.match(r"^(\d\d_\d{4}|SD|n )", nxt):
                break
            buf += " " + nxt
        joined.append(buf)

rows, seen = [], set()
for line in joined:
    m = prox.match(line.strip())
    if not m or m.group(1) in seen:
        continue
    code, names = m.group(1), m.group(2)
    en = english.get(code)
    bn = names[len(en):].strip() if en and names.startswith(en) else ""
    if not en:
        en = names
    if not bn:  # wrapped names: split after the last English state word
        m2 = re.match(r"^(.*(?:\(without salt\)|\(with salt\)|\braw\b|\bdried\b|\bboiled\*?|\bfried\*?|\bcooked\*?))\s+(.+)$", en)
        if m2:
            en, bn = m2.group(1), m2.group(2)
    if re.fullmatch(r"[\d. ]+", bn or ""):
        bn = ""
    seen.add(code)
    rows.append({
        "code": code, "en": en, "bn": bn,
        "kcal": num(m.group(4)), "protein": num(m.group(7)), "fat": num(m.group(8)),
        "carb": num(m.group(9)), "fibre": num(m.group(10)),
    })
    r = rows[-1]
    calc = 4 * (r["protein"] or 0) + 9 * (r["fat"] or 0) + 4 * (r["carb"] or 0) + 2 * (r["fibre"] or 0)
    r["check"] = "ok" if r["kcal"] and abs(calc - r["kcal"]) <= max(8, 0.08 * r["kcal"]) else f"calc {calc:.0f}"

out_json.parent.mkdir(parents=True, exist_ok=True)
out_json.write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
with out_csv.open("w", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0]))
    w.writeheader(); w.writerows(rows)
print(len(rows), "foods;", sum(1 for r in rows if not r["bn"]), "without a separate Bengali name")
