# Send — project rules
- Plain static site in `app/`, no build step. Keep it that way unless the user asks.
- Food figures come only from `app/data/fctb.json` (FCTB 2013) or ingredients the user enters. Never add nutrient values without a cited source.
- The user's Supabase URL/key and password are typed into the app by the user; never ask for them or put them in code.

## Current state
- Done: v2 app built and tested locally (logging, timer, food search, finger tests; tracker library loads). Not yet on Vercel or Supabase.
- Next: user creates GitHub repo + Vercel project + Supabase project; then test live camera on iPhone.
- Later: photo food recognition (needs a vision AI service; v1 on Claude artifact used Claude).
