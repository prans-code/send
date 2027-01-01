# Send — plan

What we agreed to work on, in order. When one item is done, tick it, and the next item is then picked up.

## Goals for every change
- **Stay cheap:** free tiers only (Vercel, Supabase, Gemini free); no paid APIs or subscriptions.
- **Really easy to use:** Send should work things out itself instead of asking, e.g. detect the wall rather than making you tap it. Fewer taps, plainer words, and a better-looking, clearer interface.

## Now
1. ~~Fix what the video tests found.~~ **Done 22 December 2026**, checked on the same videos:
   - Move now has a **wall chip (Slab / Vertical / Overhang / Roof)**. On overhangs and roofs, "weight over feet" is switched off. On roofs, the climb check uses travel in any direction, and legs-versus-arms isn't judged. Changing the chip re-checks the last try.
   - **Moving-camera check:** if the camera pans, zooms or cuts for more than 20% of the video, Move refuses to coach it and says why. The competition video (68%) and the roof video (29%) are now refused. A contact sheet of the roof video confirmed that its camera follows the climber.
   - **Arm-pull bug fixed:** a move is only called "arms" or "legs" when the change is clear. The false call on the V3 video is gone.
   - **Not yet checked:** roof mode on a video filmed with a still camera; none was available. The V3 path is still 6.5×: partly real sideways movement, possibly some camera shake.
2. **Make Move aware of wall angle and style.** Code done 1 January 2027; **waiting on real videos** for slab, overhang and side-on views. Done: Auto wall detection from body lean (22 December 2026), with buttons to override it. Results on the test videos: both vertical walls were detected as vertical, and the roof as roof (best guess). The roof rule was tuned on only one roof video, and the slab and overhang limits are untested guesses.
   - **Tuned on top climbers, 25 December 2026** (freely licensed Wikimedia Commons footage, not kept in the repository; see "Move on top climbers" below). Still to do: a steep wall filmed from the side can be taken for a vertical one, and slab is unproven.
   - **1 January 2027:** a sideways climb is no longer called "searching" unless it covers the same ground again; on slabs, bent arms are not counted against you; side-on videos show how far the hips are from the wall, as a number with no rating. All three checked on made-up data only.
2b. **Interface and ease-of-use pass.** Your feedback, 22 December 2026:
   - **Move: a moving camera blocks coaching.** Coach anyway: joint angles don't depend on the camera, so keep those, and skip only path/flow when the camera moved.
   - **Move: too much text, too much scrolling.** Show one short verdict first; fold research and details away.
   - **Move: numbers mean nothing alone.** Give each number a plain label (good / OK / work on it), compared with your own past tries. Keep the Gemini breakdown as it is (you like it).
   - **Food: cooked dishes missing.** FCTB 2013 has almost only raw foods (a search for "curry" or "cooked" finds 2 entries). Searching "beef" should offer beef curry and similar. Searching "bhat" shows too much clutter.
   - **Fingers: too complicated.** Simple view by default, with full detail one tap away for climbers who want it.
   - **Climb + watch: merge them.** Link the watch workout from Health with the problems you tap in (V1, V2, V3) into one session.
   - **Look: it looks machine-made.** Give Send its own distinct, human-designed look.
   - Off-wall training: OK as it is for now.
   - **Design brief (agreed 23 December 2026), test every screen against it:** "I'm getting better, and I'm looking after the body that gets me there."
     - Keep the look of the live version (line-drawn climber, dark, calm). The living wall / chalk-on-slate redesign on `combined` was not liked; do not put that look live.
     - Idea: the climber on Home shows your own state (fresh, tired fingers, rest day); past best grades are footholds. Approved from the mockup `mockups/home-climber.html`.
     - **Built 23 December 2026 (live since 23 December 2026; not tested on iPhone):** app/home.js draws it from your log and check-in, with a finger recovery estimate; the live look is back on every screen, with the new Move, Food, Climb and Fingers kept.
   - **Built 22 December 2026 (live since 23 December 2026; not tested on iPhone):**
     - Move follows a moving camera (app/stab.js); fix-first card, skills rated in words, "Watch it at" button. All 3 test videos coached.
     - Food: USDA FoodData Central (FNDDS, public domain/CC0) cooked dishes + smarter search with Bangla names.
     - Simple Fingers view; Climb saves on tap and joins watch workouts.
     - ~~Soften the "Searching" verdict on traverses.~~ Done 1 January 2027.
   - **Decisions, 22 December 2026:**
     - Suggested order: Move first, then food, then climb + watch, then fingers, then the new look.
     - Look: "climbing gym, bold" (chalk-white and rock tones, one strong accent colour, chunky type, hold-shape details).
     - Food goes **global**: first look for a published, free table of cooked dishes; if there isn't one, build recipes from table ingredients (labelled as Send's own recipes). This needs a change to the "FCTB only" rule in the project notes.
3. ~~**Be honest about force.**~~ **Done 1 January 2027:** the screens say "balance over your feet", and the AI breakdown is told never to state a force. Measuring real force needs sensors in the holds, or a hangboard on a scale.
4. **The other fix you mentioned.** You haven't told me what it is yet. Asked again 1 January 2027.

## Send learns from every climber (agreed 25 December 2026)
- ~~Stage 1, Send learns you: advice that checks itself, hard days, session length, rest and climbing days adjusted to you, a page with everything Send knows, and parts you never use folded away.~~ **Built 25 December 2026**, not tested on iPhone.
- **Stage 2, safe for other people. Done, live since 27 December 2026 (check on iPhone still to do):** settings saved per account, one invite link that adds people by itself, Google sign-in, short start, privacy page and consent, delete account, AI photos only for allowed accounts. Adults only.
- **Stage 3, better for everyone. Built 27 December 2026, goes live once the database file is run again and you say yes:** a weekly summary, agreed to when joining and with an off switch, with no name, food, notes, photos or sore-finger details; group results only from 10 people.
- **Next:** small rounds that find where the advice is most often wrong and fix it. From about 30 people sharing, better starting settings, each one approved by you.

## Every screen checked, 29 December 2026 (goes live when merged)
- ~~Fixed on Fingers: the rest time was blank, and Strava's Disconnect button did nothing (two parts of the app shared one name).~~
- ~~Train says sets, reps and kg beside each box; Food puts search first, uses words instead of P/C/F, and every add can be undone.~~
- ~~Going back returns you to where you were on the page; the phone no longer zooms in when you tap a box; bigger tap targets.~~
- ~~First opening: "I already use Send: sign in" on the first question.~~
- ~~A first send of a new grade is celebrated wherever you log it.~~
- **Still to check on an iPhone:** all of it, and Move with a real video.

## Setup and home training, live since 27 December 2026
- ~~Your setup: new or back from a break, grade, goal, days, where you train, gear, time. All skippable, and in Settings for everyone.~~
- ~~Level helper: three plain questions if you don't know your grade.~~
- ~~Home sessions from only the gear you ticked and the time you have, even just a floor.~~
- ~~Next grade: "Work on next" says what holds you back most from it, with a monthly retest.~~
- ~~Gentler start: no max hangs at first, no hard days in the first weeks.~~
- Left out for now: a past finger injury question, swapping exercises, Font grades.
- Not checked: iPhone.

## Faster and more reliable, live since 27 December 2026
- ~~Opens from the copy on the phone at once; a newer Send is fetched in the background and used at the next opening.~~ In a test browser with a slowed processor and a server that never answers: about 0.4 s instead of 9.4 s.
- ~~Food tables are read only when Food needs them.~~
- ~~Move says how much it downloads before the first use: about 12 MB for the live camera, 43 MB for a video (it used to say 6 and 26).~~
- ~~The tracker is saved on the phone by Move itself, which waits until it is in, so it is not downloaded again (28 December 2026). Move says when it is already saved.~~ Tested in Chromium: opened again, after an app update, restarted and offline. Not tested on iPhone. A single 12 MB tracker was tried and not chosen; both trackers stay.
- ~~Problem reports: Send asks first and shows the whole report. You read them on /results.~~
- ~~Optional reminder: one notification on climbing days, at an hour you pick.~~
- **To switch on:** run supabase/schema.sql again (until then reminders stay hidden and problem reports wait on the phone; everything else works), then tap "Switch reminders on" on /results.
- **Still to check on an iPhone:** opening with no signal, and that a reminder arrives.

## Backend review, 29 December 2026, not live yet
- ~~The meal photo and AI breakdown try the next model when one fails, and stop within a minute.~~
- ~~A Strava import that fails halfway no longer breaks the connection; text from outside can't run on the page.~~
- ~~Sync: a phone with a wrong clock no longer hides newer entries from your other phones.~~
- ~~Tests for the server side are in the repository.~~
- **After merging:** run supabase/schema.sql once more. The app also works before that.
- Left as it is: changes made on a phone that was offline for more than a week can take up to a week to show on another phone.

## Later
5. **"Good versus bad climbing" model (your friend's idea). Not built:** there is no labelled data to train it on. Comparing your try with a stronger climber on the same problem is what Send does instead.
   - No Kaggle climbing-pose set was found (searched 22 December 2026).
   - The closest sets:
     - CIMI4D: beginners to professionals, 3-D motion.
     - Ego-Exo4D: has expert versus non-expert labels for climbing.
     - The Way Up (2025): 22 videos with hold-usage labels.
   - Access and licences are not checked yet.
   - The Way Up is CC BY 4.0, a 20.9 GB download (checked 25 December 2026; not used yet).
   - Main risk: "good" depends on the wall, the problem and the climber's height, so labels have to be per move and per style, not per photo.
   - A realistic first step: compare your tries with stronger climbers on the same problem. Move already does this.
6. ~~**Ideas from other apps**~~ (compared 22 December 2026). The free ones are built. The force sensor is left out because it costs money.
   - ~~A free weekly training plan that places hard finger days only when the Finger score allows.~~ **Built 23 December 2026** (app/plan.js). Days a week: Auto from the log, or set by hand. Not tested on iPhone.
   - ~~Max-hang result compared with published norms for your grade, with a cited source.~~ **Done 23 December 2026** (app/hangs.js), with the weight to use for max hangs and an Easy hangs timer. Not tested on iPhone.
   - Optional Tindeq Progressor force sensor (about £165), so Send could measure real finger force. Its Bluetooth protocol is public.
   - Skip: route databases and social features.
7. **Kaggle holds dataset. Blocked:** (alirezachahardoli/object-detection-climbing-holds), about 192 MB of hold photos labelled for detection, from May 2024. The licence was unstated on 22 December 2026, so it can't be used in Send. Downloading it probably needs your Kaggle sign-in. It could later help Move tell when a hand or foot is on a hold. It can't tell good climbing from bad.
8. **"Best of the best" reference library. Recommend dropping:** Send compares two hip paths, which only means something on the same problem, and you cannot climb the problems in competition videos. Checked 25 December 2026: Commons also has few usable clips.
9. ~~**Body-weight check of the food log.**~~ **Built 1 January 2027 as a trend only** (Food, Body weight): no calorie target and no diet advice. The list of weigh-ins stays on the phone; your latest weight syncs as before. Chosen for you, and easy to drop.

## Built 23 December 2026, not tested on iPhone
- Your week (app/plan.js) and Progress (app/progress.js), both opened from Home.
- Projects on Climb: tries counted per day, a send joins the day's session.
- Undo after a delete, a send, a try or a repeated meal.
- Hang timer: real pause, skip, and stopping early keeps the hangs done.
- Food: log for earlier days, tap an entry to change the amount, protein over 7 days.
- Off-wall fills in the last session; the check-in finishes after the fifth answer.
- Fixed: after midnight an open app logged under the day before; an "easy day" with tired fingers still said to climb.

## Built and live 24 December 2026, not tested on iPhone yet
- ~~At the wall (app/session.js): warm-up, rest timer, one tap per try, tired-fingers and six-tries advice, summary.~~
- ~~What suits you on Progress: walls and holds compared with your own rate at the same grade; the volume day names your weakest style.~~
- ~~Project page (app/beta.js): photo with your moves, a line climber that climbs them, high points, notes.~~
- ~~Sore finger (app/hand.js): tap the spot, daily level, cautious advice. A sore or sharp spot overrides a rosier check-in on every screen.~~
- ~~Drills (app/drills.js) and an optional voice for the timers.~~
- ~~Your picture (app/wrap.js): 30 days, 3 months or a year on one page to share.~~
- ~~One session, try by try (tap a day on Climb), and your high point noted during a session (app/tries.js).~~
- ~~How long you stay good, on Progress: tries that were sends, by half hour, against your usual.~~
- ~~Work on next (app/focus.js): one thing to work on, picked from everything Send has worked out.~~
- ~~Fewer false alarms: "What suits you", "How long you stay good" and "What Send has learned" now need a difference bigger than luck (checked on made-up logs).~~
- ~~Fewer taps (24 December): one-tap check-in on a usual day, Start climbing on Home, warm-up on one screen, sore finger rated on Home and Fingers, rarely used fields folded away.~~
- ~~Friendlier screens (25 December 2026): the check-in is one button plus five words you can change; a greeting by name; words with a thin line instead of scores on Home; plain names for the sessions; effort in four words; short climb and food lines; delete moved inside the session or project; a small moment for the first send at your hardest grade.~~ Checked in a test browser, not on an iPhone yet.
- Next, once you have tried it: film one or two climbs with a still phone so Move can be tuned (item 2).
- To decide: an easier week every few weeks.

## Move on top climbers, built 25 December 2026, live since 26 December 2026, not tested on iPhone yet
Tuned on 10 short clips and checked on 4 kept aside: Janja Garnbret (lead final, 2017), Lučka Rakovec (World Cup bouldering, 2019), Chris Sharma and a 9a+ cave route, plus two clips of slab climbing. All CC BY from Wikimedia Commons. The four kept aside: two of Garnbret and one of Sharma came out right, including a 24 s one-arm rest; one of Sharma filmed from the side was wrong (steep wall taken for vertical, and two "Work on it" marks).
- ~~Stay on one climber: Move used to jump to the person on the next problem without saying so. Now it finds everyone first, follows the one who climbs, and offers "Not you?" when someone else was in view (app/who.js).~~
- ~~Pauses: the old speed rule found none in about 100 s of World Cup bouldering. A pause is now hips that stay in one small patch of wall for a second.~~
- ~~A pause on a straight arm counts as a rest, not as hesitating. A pause with the arms hidden behind the body is not judged.~~
- ~~Cut-offs: "Work on it" now starts beyond what these climbers did on hard climbs. They paused on bent arms for up to 71% of the time while still getting up the wall, up to 10 s at a time, and used a straight arm in a third to a half of their pauses on hard boulders.~~
- ~~Heel hooks and lying-sideways positions no longer count as standing on your feet.~~
- Not proven: these are few clips and the labels were assigned by eye. No beginner's clip and no ordinary phone clip has been checked; two of your own climbs, one easy and one hard, would show whether the cut-offs suit you.
- Tries saved before this were measured another way, so they are not compared with new ones.

## Waiting on a test on your iPhone
- A session at the wall: rest timer with the screen on, the voice, and adding a project photo from the camera roll.
- Move v2: the review player, annotated video and climb check, on your own climbs.
- Meal photo with the new portion fixes, on a real meal.
- The new Home, Climb, Food search and Fingers screens, and Move with a moving camera.
- Climb + watch: Split stays split after the next paste, and deleting the watch workout keeps your own sends (fixed 23 December 2026, checked in a test browser).
