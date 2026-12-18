# Send — project rules
- Plain static site in `app/`, no build step. Keep it that way unless the user asks.
- Food figures come only from `app/data/fctb.json` (FCTB 2013) or ingredients the user enters. Never add nutrient values without a cited source.
- The Supabase URL and PUBLISHABLE key are built into app/app.js (user agreed 19 Dec 2026; public by design, rows protected by sign-in + RLS). Never put the secret key, passwords or other keys in code, and never ask for the password.

## Current state
- Done: live at https://send-iota-six.vercel.app (Vercel project pran16/send, auto-deploys on push to prans-code/send main). Supabase project "send" (ref wskrqayrfneuoefqdtzm, Asia-Pacific) has the entries table, RLS and grants; Site URL set to the live site.
- 19 Dec 2026: line-art redesign live; meal photo -> /api/food (Gemini picks FCTB codes + grams, app computes macros). GEMINI_API_KEY set; tested live on 2 Commons photos (fish curry, khichuri): correct dishes, 30-45 s; falls back across free models when busy.
- 19 Dec 2026: user signed in to sync on iPhone (Home Screen app). Next: test meal photo and live camera on iPhone; film own climbs.
- Move screen coaching (app/coach.js): hip-path flow score (GIE), stops, straight arms at stops, legs vs arms on upward moves; sources checked on PubMed 19 Dec 2026 and cited in coach.js. Flow compares only tries with the same problem name. Tested on a Commons V3 video, not on the user's own.
- Readiness (app/readiness.js): two scores, Climb (sleep/energy/muscles/mind + load) and Fingers (finger feel + days since hang/board/limit/effort-7+ climb); climb plan avoids crimps when fingers < 75. 5-tap daily check-in + session-RPE load -> score, plan; bands are the app's own (no validated climber score). ACWR not used as injury predictor. Move coaching now has verdict + timeline with snapshots; research in a collapsed section.
- Apple Health: user's iPhone Shortcut (free Actions app 'Find Workout') copies lines 'type; ISO start; duration; distance; kcal; avg HR'; Send > Paste workouts from Health (app/health.js). Tested by the user on iPhone 19 Dec 2026: works. Home Screen copy had gone white; fixed by re-adding the icon. Strava API needs a paid Strava subscription since June 2026, so Strava is folded away in Settings.
- Strava import built (api/strava.js; token kept only in the phone's localStorage; workouts = 'act' records, user rates effort). Needs STRAVA_CLIENT_ID/SECRET in Vercel from the user's own Strava API app. Apple Health not done (no web API).
- Move: reference climber comparison (save a try as 'A stronger climber', same problem name) and opt-in AI breakdown (api/climb.js, Gemini, 6 frames).
- Data (19 Dec 2026): two copies on the phone (IndexedDB main + localStorage), merged on start; storage.persist requested; sync pulls in 1000-row pages, incremental with weekly full pull; Settings > Your data shows status; Home nudges for sync / Home Screen / monthly backup (Supabase free has no backups, pauses after 7 quiet days).
- Note: PowerShell 5.1 Set-Content corrupts UTF-8 in app files; use the Edit tool.
