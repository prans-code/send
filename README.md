# Send — bouldering training app

A phone-first web app: climbing log, hangboard timer, finger-strength tests, off-wall training,
Bangladeshi food macros and joint-angle tracking. Plain HTML/CSS/JS, no build step.

## Folders
- `app/` — the website Vercel serves (`vercel.json` points at it).
- `app/data/fctb.json` — 380 foods from the **Food Composition Table for Bangladesh**, 1st edition,
  June 2013, Institute of Nutrition and Food Science, University of Dhaka (per 100 g edible portion).
- `research/parse_fctb.py` — extracts that table from the official PDF (`research/fctb/FCTB-2013.pdf`,
  via `pdftotext -raw`). Every row is cross-checked: stated kcal vs 4·protein + 9·fat + 4·carbs + 2·fibre.
- `supabase/schema.sql` — the one table used for sync, with row-level security.

## Run locally
```
python -m http.server 5173 --directory app
```
Open http://localhost:5173

## What runs where
- All logging, the timer and food search work offline, saved in the browser.
- Sync is optional: each user enters their own Supabase URL + anon key in Settings and signs in.
- Body tracking: Google MediaPipe Pose Landmarker 0.10.14 (loaded from jsdelivr, model from
  Google storage), runs on the phone. Live camera needs HTTPS (Vercel gives this).
