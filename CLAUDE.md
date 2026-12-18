# Send — project rules
- Plain static site in `app/`, no build step. Keep it that way unless the user asks.
- Food figures come only from `app/data/fctb.json` (FCTB 2013) or ingredients the user enters. Never add nutrient values without a cited source.
- The user's Supabase URL/key and password are typed into the app by the user; never ask for them or put them in code.

## Current state
- Done: live at https://send-iota-six.vercel.app (Vercel project pran16/send, auto-deploys on push to prans-code/send main). Supabase project "send" (ref wskrqayrfneuoefqdtzm, Asia-Pacific) has the entries table, RLS and grants; Site URL set to the live site.
- 19 Dec 2026: line-art redesign live; meal photo -> /api/food (Gemini picks FCTB codes + grams, app computes macros). Needs GEMINI_API_KEY in Vercel env (user adds), then redeploy.
- Next: user adds Gemini key; pastes Supabase URL + publishable key in Settings; tests sync, photo and live camera on iPhone.
- Note: PowerShell 5.1 Set-Content corrupts UTF-8 in app files; use the Edit tool.
- Later: photo food recognition (needs a vision AI service; v1 on Claude artifact used Claude).
