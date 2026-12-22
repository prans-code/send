"""Build app/data/usda.json from USDA FoodData Central, FNDDS 2021-2023 (Survey foods, JSON, released 31 October 2024).

Download (official): https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_survey_food_json_2024-10-31.zip
Licence (FDC API guide, https://fdc.nal.usda.gov/api-guide/): "USDA FoodData Central data are in the public domain
and they are not copyrighted. They are published under CC0 1.0 Universal (CC0 1.0)".
Run:  python -I build_usda.py <surveyDownload.json> <out usda.json>

Only filters and renames: every nutrient value is copied from the source, rounded to 1 decimal.
"""
import json, re, sys

src, out = sys.argv[1], sys.argv[2]
L = json.load(open(src, encoding='utf-8'))['SurveyFoods']

SKIP_CAT = re.compile(r'^(Baby |Formula|Human milk|Tap water|Bottled water|Baby water)')
SKIP_NAME = re.compile(r'as ingredient|for use with|for use on|not reconstituted|margarine|cooking spray|animal fat or meat drippings|'
                       r'NS as to fat type|reduced sodium|low sodium|lower sodium|from school|infant|toddler', re.I)
DISH_CAT = re.compile(r'mixed dishes|Stir-fry|Fried rice|Burritos|Pizza|Burgers|sandwich|Soups|Egg rolls|Vegetable dishes|'
                      r'legume dishes|Macaroni and cheese|Ramen|Nachos|Mexican|Mashed potatoes|Coleslaw|Egg/breakfast', re.I)
WANT = {'Energy': 'kcal', 'Protein': 'protein', 'Carbohydrate, by difference': 'carb', 'Total lipid (fat)': 'fat', 'Fiber, total dietary': 'fibre'}

def clean(name):
    n = re.sub(r',?\s*\bNFS\b', '', name)
    n = re.sub(r',?\s*\bNS as to [^,]*', '', n)
    n = re.sub(r'\s+', ' ', n).strip(' ,')
    return n

foods, seen, dropped = [], set(), 0
for f in L:
    cat = (f.get('wweiaFoodCategory') or {}).get('wweiaFoodCategoryDescription') or ''
    if SKIP_CAT.search(cat) or SKIP_NAME.search(f['description']): dropped += 1; continue
    v = {}
    for n in f.get('foodNutrients', []):
        k = WANT.get(n['nutrient']['name'])
        if k and n['nutrient'].get('unitName', '').lower() in ('kcal', 'g'): v[k] = n['amount']
    if not all(k in v for k in ('kcal', 'protein', 'carb', 'fat')): dropped += 1; continue
    name = clean(f['description'])
    if name.lower() in seen: dropped += 1; continue
    seen.add(name.lower())
    por = sorted([p for p in f.get('foodPortions', []) if (p.get('gramWeight') or 0) > 0 and p.get('portionDescription') != 'Quantity not specified'],
                 key=lambda p: p.get('sequenceNumber', 99))
    pg, pl = (round(por[0]['gramWeight'], 1), por[0]['portionDescription'][:40]) if por else (0, '')
    r1 = lambda x: round(float(x), 1)
    foods.append(['U' + f['foodCode'], name, r1(v['kcal']), r1(v['protein']), r1(v['carb']), r1(v['fat']), r1(v.get('fibre', 0)), pg, pl, 1 if DISH_CAT.search(cat) else 0])

doc = {
    'source': 'USDA FoodData Central, Food and Nutrient Database for Dietary Studies (FNDDS) 2021-2023, Survey foods, released 31 October 2024',
    'url': 'https://fdc.nal.usda.gov/download-datasets/',
    'licence': 'Public domain, CC0 1.0 Universal. "USDA FoodData Central data are in the public domain and they are not copyrighted." https://fdc.nal.usda.gov/api-guide/',
    'cite': 'U.S. Department of Agriculture, Agricultural Research Service. FoodData Central. fdc.nal.usda.gov.',
    'note': 'Values per 100 g of the food as eaten (cooked where cooked). pg/pl = USDA common portion in grams and its name. dish = 1 for mixed dishes. Names shortened: "NFS" (not further specified) and "NS as to ..." removed; foods whose shortened name repeats are dropped.',
    'cols': ['code', 'en', 'kcal', 'protein', 'carb', 'fat', 'fibre', 'pg', 'pl', 'dish'],
    'foods': foods,
}
with open(out, 'w', encoding='utf-8', newline='\n') as o:
    o.write('{' + ',\n'.join(f'{json.dumps(k)}:{json.dumps(doc[k], ensure_ascii=False)}' for k in doc if k != 'foods'))
    o.write(',\n"foods":[\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',', ':')) for x in foods) + '\n]}\n')
print(len(foods), 'kept;', dropped, 'dropped;', sum(x[-1] for x in foods), 'dishes')
