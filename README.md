# Send

A free, phone-first training app for boulderers. It lives on your Home Screen, works offline and keeps your log on your phone, with optional sync between devices.

## What it does

- **Readiness**: a 5-tap morning check-in gives two scores. **Climb** uses sleep, energy, muscles, mind and recent load. **Fingers** uses how your fingers feel minus the finger fatigue left by every climbing and hangboard session; this fatigue is weighted by session type, effort and how close you climbed to your best, and it fades over time. The two plans agree with each other (for example, no max hangs within about 48 h of limit or board climbing).
- **Learns you**: after 14 check-ins, Send starts fitting your own finger recovery rate and sensitivity to load, what a big session is for you, your usual week, and whether higher scores go with better sending. Your data's weight grows slowly; the app shows what it has learned and how sure it is.
- **You and Send**: one page lists everything Send has worked out about you, what it changed, and how sure it is, with a "That's not me" button for each. It compares what it suggested with what you did and how you felt after.
- **Your week**: a 7-day plan that places hard days where your finger recovery allows and is redone each time you log. **Progress** shows sends by grade and climbing days a week.
- **Climb log**: projects with counted tries, sessions, sends by grade, effort, and your hardest grade over 30 days.
- **Fingers**: hangboard timer with sound cues (finished sessions are saved and count towards finger load), max-hang tests and a strength chart as % of bodyweight.
- **Train**: off-wall sessions, plus workouts imported from Apple Health. Effort comes from heart rate where possible, and watch-tracked climbing goes to the Climb log.
- **Food**: macros from the Food Composition Table for Bangladesh (2013). You can photograph a meal: an AI picks the dishes and portions, and Send works out the numbers from the table. It remembers your usual servings, stops raw rice or lentils being counted as cooked, limits oil per meal, lets you say how much you ate, and learns which foods the photo over- or underestimates for you.
- **Move**: film a climb, and on-device pose tracking gives feedback on hip path, stops, straight arms and leg drive. You can compare a try with a reference climber and ask for an AI breakdown.

The scoring rules cite their research inside the app ("How this works"). Where no validated rule exists for climbers, the app says the rule is its own.

## Requirements

**To use it**
- A phone with a current browser: Safari on iPhone or Chrome on Android. It was tested in Safari's engine (iOS 17.5) and in Chrome.
- Internet only for sync, meal photos and the AI breakdown. Everything else works offline after the first open.

**What it runs on** (all free tiers)

| Account | What for | Needed? |
|---|---|---|
| [GitHub](https://github.com) | The code | Yes |
| [Vercel](https://vercel.com) | Hosting and the two small AI functions | Yes |
| [Supabase](https://supabase.com) | Sync between devices (sign-in and one table) | Only for sync |
| [Google AI Studio](https://aistudio.google.com) | A Gemini API key for meal photos and AI breakdowns | Only for those two features |
| Strava API app | Strava import (Strava now requires a paid subscription for this) | No |
| [Actions](https://apps.apple.com/app/id1586435171) (free iPhone app) | Apple Health import through a Shortcut | No |

**For development**: Python 3 to serve the folder locally. Nothing to install and no build step. Re-extracting the food table also needs `pdftotext` (Poppler); the script uses only Python's standard library.

## Run locally

```powershell
python -m http.server 5173 --directory app
```

Open http://localhost:5173. Meal photos and AI breakdowns need the Vercel functions, so they work only on the deployed site or with `vercel dev`.

## Folders

| Path | What it is |
|---|---|
| `app/` | The website: plain HTML, CSS and JavaScript modules, no build step |
| `app/config.js` | Supabase URL and publishable key |
| `app/readiness.js`, `app/fingers.js` | Readiness scores, finger load model and learning, with cited research |
| `app/advice.js`, `app/knows.js` | Checks its own advice, adjusts to you within fixed limits, and the page that shows it |
| `app/sw.js` | Opens the app from the copy on the phone, fetches a newer one in the background, shows the reminder |
| `app/bug.js` | Problem reports: asks first, shows the whole report |
| `app/remind.js`, `api/nudge.js` | The optional climbing-day reminder |
| `app/portions.js` | Photo portion fixes and learning from your gram corrections |
| `app/data/fctb.json` | 380 foods from the Food Composition Table for Bangladesh |
| `app/data/usda.json` | 5,002 foods as eaten (cooked dishes too) from USDA FoodData Central, FNDDS 2021-2023 |
| `app/foodsearch.js` | Food search across both tables: local-name synonyms (bhat, dal, ruti…), cooked dishes first |
| `api/` | Vercel functions: `food.js` (meal photo), `climb.js` (AI breakdown), `strava.js`, `nudge.js` (reminders) |
| `test/` | Tests for the server side: `npm test`, and `bash test/database.sh` for the database rules |
| `app/sync.js`, `app/account.js` | Sign-in, consent and sync |
| `app/share.js` | The weekly summary, agreed to when joining |
| `app/results.html`, `app/results.js` | Private group results page, only for the owner's account |
| `api/_who.js` | Lets only allowed accounts use the AI |
| `supabase/schema.sql` | The log table, invite list and account deletion, with row-level security |
| `research/` | Scripts that build the food tables (`fctb/`, `usda/build_usda.py`) |

## Data and privacy

- When something breaks, Send asks before sending a problem report. It holds no account, name or log entries, and is deleted after 90 days.
- The reminder is off until you switch it on. The notification sent through Apple or Google is empty; your phone fills in the words.
- Your log is stored on your phone in two copies. With an account, and only after you agree, it's also stored in Supabase, where database rules let each invited person reach only their own rows. Settings has download, sign out and delete account. The full page is `app/privacy.html`.
- Meal photos and climb frames go to Google's Gemini API only when you tap the AI buttons. Videos for pose tracking stay on the phone.
- Supabase's free plan has no automatic backups, so use **Settings → Your data → Download** now and then.

## Sources

- Food values: *Food Composition Table for Bangladesh*, 1st edition, June 2013, Institute of Nutrition and Food Science, University of Dhaka. Values are per 100 g edible portion.
- Food values: U.S. Department of Agriculture, Agricultural Research Service. *FoodData Central*, Food and Nutrient Database for Dietary Studies (FNDDS) 2021-2023, survey foods released 31 October 2024. fdc.nal.usda.gov. Values are per 100 g of the food as eaten. Public domain, published under CC0 1.0 Universal ([FDC API guide](https://fdc.nal.usda.gov/api-guide/)); built by `research/usda/build_usda.py`, which only filters, shortens names and rounds to 1 decimal.
- The app never adds nutrient values without a source.
- Pose tracking: Google MediaPipe Pose Landmarker 0.10.14.
- Training research is cited inside the app next to each rule.

## Licence

© 2026 Prangon Sarwar. **All rights reserved.** This code is public to read only. You may not use, copy, change, host or sell it without written permission. See [LICENSE](LICENSE).

The Food Composition Table for Bangladesh, its PDF in `research/fctb/` and the data taken from it belong to the Institute of Nutrition and Food Science, University of Dhaka.

The USDA FoodData Central data in `app/data/usda.json` are in the public domain (CC0 1.0); the All-rights-reserved notice above does not cover them.
