# Send: handover

Read this first if you are taking over the work, whether you are a person or an AI. Last updated 27 December 2026.

## Where to look

| File | What it tells you |
|---|---|
| [README.md](README.md) | What Send does, what it runs on, and what each file is for |
| [PLAN.md](PLAN.md) | What is built, what is next, and what still needs a test on an iPhone |
| [CLAUDE.md](CLAUDE.md) | Rules to keep, the decisions behind them, and known gaps |
| [supabase/schema.sql](supabase/schema.sql) | The whole database, with comments |

If two files disagree, trust the code, then PLAN.md, then CLAUDE.md, and correct the wrong one.

## How it fits together

- **The app** is plain HTML, CSS and JavaScript in `app/`. There is no build step and nothing to install.
- **The log** lives on the phone. With an account, and after the person agrees, a copy is kept in Supabase.
- **Vercel** delivers the app and runs the small functions in `api/`. Everything merged into `main` goes live by itself within a minute or so.
- **The database** does not update by itself. When `supabase/schema.sql` changes, someone has to run it in Supabase (SQL Editor, New query, paste, Run). It is safe to run again. Do this before the matching code goes live.

## Keys

No secret belongs in this repository.

| What | Where it is |
|---|---|
| Supabase address and publishable key | `app/config.js`. Public on purpose; the database rules protect the data |
| Gemini key, and the Strava keys if used | Vercel, Settings, Environment Variables |
| Invite code and the key that signs reminders | Tables in the database that the app cannot read |

## Making a change

1. Work on a branch, never straight on `main`.
2. Run it: `python -m http.server 5173 --directory app`, then open http://localhost:5173. The offline copy is switched off at `localhost`; use http://127.0.0.1:5173 to try it.
3. Added a file to `app/`? Add it to `SHELL` in `app/sw.js`, or it will be missing offline.
4. Storing something new, or letting someone new see it? Raise `CONSENT_V` in `app/account.js` and update `app/privacy.html`. Everyone is then asked again.
5. Open a pull request and get the owner's yes before merging.
6. Tick the item in PLAN.md, and update CLAUDE.md if a rule or decision changed.

**When something is wrong on the live site:** in Vercel, open Deployments and put the previous one back (Instant Rollback). Phones pick it up the second time they open Send. The address `/check` on the live site shows what a phone can and can't load.

## Known gaps

- The server side has tests: `npm test` (the routes in `api/`) and `bash test/database.sh` (supabase/schema.sql, needs Postgres 16). The screens have none in this repository; they were tested with scripts kept outside it.
- Most screens built since 23 December 2026 have not been checked on a real iPhone. PLAN.md has the list.
- Supabase's free plan has no backups and pauses a project after a quiet week. Each person can download their own log in Settings.
