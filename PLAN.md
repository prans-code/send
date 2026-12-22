# Send — plan

What we agreed to work on, in order. When one item is done, tick it, and Claude reminds you which item is next.

## Now
1. ~~Fix what the video tests found.~~ **Done 22 December 2026**, checked on the same videos:
   - Move now has a **wall chip (Slab / Vertical / Overhang / Roof)**. On overhangs and roofs, "weight over feet" is switched off. On roofs, the climb check uses travel in any direction, and legs-versus-arms isn't judged. Changing the chip re-checks the last try.
   - **Moving-camera check:** if the camera pans, zooms or cuts for more than 20% of the video, Move refuses to coach it and says why. The competition video (68%) and the roof video (29%) are now refused. A contact sheet of the roof video confirmed that its camera follows the climber.
   - **Arm-pull bug fixed:** a move is only called "arms" or "legs" when the change is clear. The false call on the V3 video is gone.
   - **Not yet checked:** roof mode on a video filmed with a still camera; none was available. The V3 path is still 6.5×: partly real sideways movement, possibly some camera shake.
2. **Make Move aware of wall angle and style** (the wall chip is done; still to do: hips in/out from a side view, and per-style cut-offs). Right now one set of rules covers every climb:
   - The "weight over feet" cue assumes a vertical or slab wall. On steep walls and roofs, hanging out from the feet is normal, so it would wrongly flag good climbing.
   - Hips in versus hips out is not judged at all. A camera behind you can't see your distance from the wall.
   - Idea: before each try, tap the wall angle (slab / vertical / overhang / roof). Each cue then turns on, off or changes its cut-off to suit.
3. **Be honest about force.** Send does not measure force. It tracks body joints in the video and works out a centre of mass from body proportions. "Weight over feet" is a balance estimate, not a force reading. Reword the screen so it never sounds like force. Measuring real force needs sensors in the holds, or a hangboard on a scale.
4. **The other fix you mentioned.** You haven't told me what it is yet.

## Later
5. **"Good versus bad climbing" model (your friend's idea).** Train a model on pose data from labelled climbing.
   - No Kaggle climbing-pose set was found (searched 22 December 2026).
   - The closest sets:
     - CIMI4D: beginners to professionals, 3-D motion.
     - Ego-Exo4D: has expert versus non-expert labels for climbing.
     - The Way Up (2025): 22 videos with hold-usage labels.
   - Access and licences are not checked yet.
   - Main risk: "good" depends on the wall, the problem and the climber's height, so labels have to be per move and per style, not per photo.
   - A realistic first step: compare your tries with stronger climbers on the same problem. Move already does this.
6. **Ideas from other apps** (compared 22 December 2026):
   - A free weekly training plan that places hard finger days only when the Finger score allows. Crimpd and Lattice charge for plans, and theirs don't use readiness.
   - Max-hang result compared with published norms for your grade, with a cited source.
   - Optional Tindeq Progressor force sensor (about £165), so Send could measure real finger force. Its Bluetooth protocol is public.
   - Skip: route databases and social features.
7. **Kaggle holds dataset** (alirezachahardoli/object-detection-climbing-holds): about 192 MB of hold photos labelled for detection, from May 2024. The licence is unstated, so it can't be used in Send as things stand. Downloading it probably needs your Kaggle sign-in. It could later help Move tell when a hand or foot is on a hold. It can't tell good climbing from bad.
8. **"Best of the best" reference library.** Use freely licensed elite videos (Commons has IFSC competition clips) as reference climbers. They need a fixed camera first: see item 1.
9. **Body-weight check of the food log.** If logged intake and your weight trend disagree for 2–3 weeks, adjust.

## Waiting on a test on your iPhone
- Move v2: the review player, annotated video and climb check, on your own climbs.
- Meal photo with the new portion fixes, on a real meal.
- Fix the note in CLAUDE.md: Move v2 is already merged into main, not on a separate branch.
