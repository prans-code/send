# Send

A free, phone-first training app for boulderers. It lives on your Home Screen, works offline and keeps your log on your phone, with optional sync between devices.

## What it does

- **Readiness**: a 5-tap morning check-in gives two scores, **Climb** (sleep, energy, muscles, mind, recent load) and **Fingers** (how your fingers feel, days since hard finger work), plus a plan for the day.
- **Climb log**: sessions, sends by grade, effort, and your hardest grade over 30 days.
- **Fingers**: hangboard timer with sound cues, max-hang tests and a strength chart as % of bodyweight.
- **Train**: off-wall sessions, plus workouts imported from Apple Health. Effort comes from heart rate where possible, and watch-tracked climbing goes to the Climb log.
- **Food**: macros from the Food Composition Table for Bangladesh (2013). You can photograph a meal: an AI picks the dishes and portions, and Send works out the numbers from the table.
- **Move**: film a climb, and on-device pose tracking gives feedback on hip path, stops, straight arms and leg drive. You can compare a try with a reference climber and ask for an AI breakdown.

The scoring rules cite their research inside the app ("How this works"). Where no validated rule exists for climbers, the app says the rule is its own.

## Requirements

**To use it**
- A phone with a current browser: Safari on iPhone or Chrome on Android. It was tested in Safari's engine (iOS 17.5) and in Chrome.
- Internet only for sync, meal photos and the AI breakdown. Everything else works offline after the first open.

**To run your own copy** (all free tiers)

| Account | What for | Needed? |
|---|---|---|
| [GitHub](https://github.com) | Your copy of the code | Yes |
| [Vercel](https://vercel.com) | Hosting and the two small AI functions | Yes |
| [Supabase](https://supabase.com) | Sync between devices (sign-in and one table) | Only for sync |
| [Google AI Studio](https://aistudio.google.com) | A Gemini API key for meal photos and AI breakdowns | Only for those two features |
| Strava API app | Strava import (Strava now requires a paid subscription for this) | No |
| [Actions](https://apps.apple.com/app/id1586435171) (free iPhone app) | Apple Health import through a Shortcut | No |

**For development**: Python 3 to serve the folder locally. Nothing to install and no build step. Re-extracting the food table also needs `pdftotext` (Poppler); the script uses only Python's standard library.

## Set up your own copy

1. **Copy the code.** Fork this repository on GitHub (MIT licence, see below).
2. **Supabase** (skip if you don't need sync):
   1. Create a project.
   2. Open **SQL Editor → New query**, paste [`supabase/schema.sql`](supabase/schema.sql) and tap **Run**.
   3. Under **Authentication → URL Configuration**, set **Site URL** to your Vercel address (step 3).
   4. Copy the **project URL** and the **publishable key** (never the secret key) into [`app/config.js`](app/config.js).
3. **Vercel**: import the repository. `vercel.json` already serves the `app/` folder; leave the build settings empty.
4. **Gemini key** (optional): in Vercel go to **Settings → Environment Variables** and add `GEMINI_API_KEY`. [`.env.example`](.env.example) lists every variable. Never put keys in the code.
5. **On your phone**: open your site in Safari, tap **Share → Add to Home Screen**, then **Settings → Sync** to create an account.

Use one Supabase project per person or group of friends you trust. Entry names are shared across a project, so it isn't meant for strangers.

## Run locally

```powershell
python -m http.server 5173 --directory app
```

Open http://localhost:5173. Meal photos and AI breakdowns need the Vercel functions, so they work only on the deployed site or with `vercel dev`.

## Folders

| Path | What it is |
|---|---|
| `app/` | The website: plain HTML, CSS and JavaScript modules, no build step |
| `app/config.js` | Your Supabase URL and publishable key |
| `app/sw.js` | Offline copy, so the app opens on a bad connection |
| `app/data/fctb.json` | 380 foods from the Food Composition Table for Bangladesh |
| `api/` | Vercel functions: `food.js` (meal photo), `climb.js` (AI breakdown), `strava.js` |
| `supabase/schema.sql` | The sync table, with row-level security |
| `research/` | The script that extracts and cross-checks the food table |

## Data and privacy

- Your log is stored on your phone in two copies. With sync on, it's also stored in your own Supabase project, where database rules let each signed-in person reach only their own rows.
- Meal photos and climb frames go to Google's Gemini API only when you tap the AI buttons. Videos for pose tracking stay on the phone.
- Supabase's free plan has no automatic backups, so use **Settings → Your data → Download** now and then.

## Sources

- Food values: *Food Composition Table for Bangladesh*, 1st edition, June 2013, Institute of Nutrition and Food Science, University of Dhaka. Values are per 100 g edible portion. The app never adds nutrient values without a source.
- Pose tracking: Google MediaPipe Pose Landmarker 0.10.14.
- Training research is cited inside the app next to each rule.

## Licence

[MIT](LICENSE) © 2026 Prangon Sarwar. The code is free to use, change and share, as long as the copyright and licence notice are kept.

The licence covers the code only. The Food Composition Table for Bangladesh, its PDF in `research/fctb/` and the data taken from it belong to the Institute of Nutrition and Food Science, University of Dhaka.
