# QuickCric launch progress

**23 December 2026 IST · Last deployed `78f2087c` · Local app `399e5b3b` · Chase comparison `fddb234a` · ₹0 spent**

[QuickCric](https://quickcric.online/) is live. The user authorized the push and deployment of sixteen commits from `2c054e29` through `78f2087c` on `migrate-supabase-to-mysql`. See the [production rollout](#production-rollout) and [remaining checks](#remaining-work).

**Local candidate.** Review the [showcase](http://127.0.0.1:3621/match/showcase) and [two offline replays](#review-the-build). The [build and automatic checks](#verification-at-399e5b3b) passed. Staging sign-in, rights review, device play and audio listening remain open. No hosted CI, push or deployment for this candidate. Obtain fresh confirmation before pushing or deploying. No database migration is required.

Branch `migrate-supabase-to-mysql` started at `fe7aff5c`. Commit `354cf4dc` preserves the uncommitted game code, rigs and previews found on that revision. Work resumed from `7e91272d`. The master prompt remains outside Git. During an isolated build, a temporary symlink caused npm to clear the ignored frontend dependencies. Reinstalling from the unchanged lockfile restored them and `npm ls --depth=0` passed.

## Local beta checks

The independent review covered `711663f0`. Its scores and frame rates describe that build. The browser connection was unavailable during this follow-up. Use the [retest instructions](beta-retest.md) for the isolated preview. Skip old copies on ports 3617–3620. An earlier localhost build could create real rooms.

### Audit follow-up in priority order

| Audit priorities | Changes in the local candidate | Still to verify |
|---|---|---|
| 1–5 · Public pages and accounts | `bf3a39ce` restores contrast on policy pages, sends Billing home and Analytics to actual match history, closes checkout with HTTP 410 and uses site-relative sign-in redirects. `fb130a7b` records [names and kit references](rights-inventory.md), including 200 player IDs and 328 player calls. | QC-04 needs a staging sign-in through its actual proxy. QC-05 needs owner review and rights clearance. Review the Terms promise of 14 days’ email notice and the liability wording before promotion. |
| 6–8 · Access and first play | Obsolete pages redirect, missing pages return 404, and simulation and multiplayer use the current origin. A postbuild check scans client chunks for live service addresses. `7485fa2e` waits for the picture, offers the tracker and retry, and settles skipped deliveries once. `a1832c69` guards duplicate teams, distinguishes WPL squads and fixes results panels. | Repeat slow-start and fallback tests in the browser. |
| 9 · Opponent | `8385553e` adds Easy, Standard and Hard computer captaincy. Quick and daily matches default to Standard. Custom and cup matches can still give the user both teams. Choose sides before the first ball. | Check tactics, difficulty and rematches with players. |
| 10–14 · Camera and play | `9a780172`, `d3ac0e16`, `f663c150`, `aa4547c4` and `3f7ec984` cover the broken wicket, ricochet, reactions, slides and dives, keeper depth, throw timing, three stroke families, half-second follow-through and loft trail. | Check motion and sound across every showcase ending. |
| 15–16 · Stadium | `e52d6076` and `7716e68a` add moving upper tiers, grounded spectators, lamp grids, sky, perimeter boards and fielder shadows. | Check crowd repetition and lighting in WebGL. |
| 17 · Cricket | `6acc0293` changes automatic orders and bowling spells, fielding at the death, dismissal details and new T20 ground weights. | [Chase outcomes](#candidate-chase-comparison) still differ from the historical sample. |
| 18 · Audio | `e4e84f31` adds 142 synthetic English takes. The 606 calls include 224 general, 12 showcase, 328 player and 42 target cues. In one seeded 241-ball match there were 234 distinct captions and 152 different recordings. The most frequent recording played three times. | Listen for timing, expression, pronunciation and crowd balance. |
| 19–20 · Phones and graphics | `0f02c55d` adds in-match tactics on phones, a 4∶3 portrait picture and separate score strip, a larger landscape view and lower CPU cost for uniforms. It also extends the bowling approach and follow-through and aligns the grip with the seam. The replay score and wording changes are in `7485fa2e`. | Try touch, rotation, denied landscape lock and full screen on real devices. |

### Additional broadcast checks

- QC-35 and QC-36. In `b476caf3` and `c1c3a838`, the showcase catch leaves at least a metre between the boots and the rope across 45 sampled poses. The 2.58-second call fits its 2.95-second window. In `beba7db0`, a plain polo, sun hat and resting pose distinguish the umpire. The raised finger follows all five wicket types. Camera framing determines which signals viewers see.
- QC-37, QC-38 and QC-41. `339804d0` and `da4f41d8` separate the Stumps and Side views, bring Aerial closer, and reserve space for the score below Field. Tests project the ball, helmet and shoes. At release, the lowest point of the bowler’s front boot in Player moved from 85.4% to 76.4% down the picture. At pose 0.85 of the catch the lowest TV boot moved from 96.3% to 69.4%. The test checks every boot vertex against the 82% limit at selected moments.
- QC-42. Compact now requests antialiasing on WebGL 2 and its WebGL 1 fallback. The test confirms both requests. Check actual line quality and the GPU cost on devices.
- QC-44. Automated tests cover refresh before and after the toss decision and returning from Review.
- QC-58. In `399e5b3b`, **Browser frames** tracks the interval between browser animation callbacks throughout unpaused playback, even with the panel closed. It includes camera changes, resizes and automatic waits between balls. It excludes hidden tabs, pauses, paused scrubbing and waits for a manual delivery. Automated tests cover each playback mode, hiding the tab, resetting both measurements and copying the report. Retest against an independent frame count on the same device.

### Verification at `399e5b3b`

| Local check | Result on 23 December |
|---|---|
| Build and tests | Node 20.20.2 passed 353 frontend tests. TypeScript, the Next production build with 25 static pages and the client service address check passed. All 36 Python engine tests and 16 historical chase checks passed. Starlette emitted one multipart deprecation warning. |
| Standalone preview | Passed 19 pages, five true 404s, the sitemap, 724 resources and four guest APIs. All 614 MP3 files decoded and supported byte ranges. GET and HEAD redirects passed for eight routes on loopback, with a simulated HTTPS host, and through local Caddy. |
| Accounts | A disposable MySQL 8.0.32 instance passed sign-in redirects, closed checkout, guest adoption, both innings, lost acknowledgement, retry, re-login, archive lookup, account isolation, rollback and admin grant tests. |
| Services | Private Caddy routed both WebSockets. Simulation streamed 60 deliveries consistent with both innings. Two multiplayer clients agreed on all 60 deliveries in the match, 52 in the rematch and both results. |
| Rig and assets | `fbcfee02` keeps the exported ball at a 39 mm radius through the 39 ms finger release. Blender 5.3.1 checked five clips across 733 frames, with 80 additional samples around release. Both GLBs passed Khronos validation. All 20 source checksums passed. |
| Mobile framing | 288 projections cover six viewport settings, six deliveries, two cameras and four markers. A 372-pixel portrait picture grows from 209 to 279 pixels tall. The 44-pixel score strip sits below it. |
| CPU sample | In an intermediate Node NullEngine run, 15 batches of 48 arm lifts took a median 0.954 ms per uniform pose at `6acc0293`, then 0.783 ms in Full and 0.621 ms in Compact before the sleeve adjustment. This measures one CPU operation. Browser FPS, GPU memory and thermals remain open. |

### Six-ground T20 check

The [venue tests](../../frontend/tests/conditions.test.cjs) run 400 matches per league at each ground, 4,800 in total. New T20 games at the six bundled grounds use `venueModel: 1`. Existing unversioned saves retain the previous condition weights. A comparison of 84,121 deliveries from 336 matches reproduced those earlier weights exactly.

| Ground | IPL first innings | IPL 200+ | IPL chase wins | WPL first innings | WPL chase wins |
|---|---:|---:|---:|---:|---:|
| Wankhede | 196.05 | 45.50% | 60.50% | 164.49 | 53.25% |
| Narendra Modi | 195.18 | 45.75% | 59.50% | 163.76 | 52.75% |
| Melbourne | 191.43 | 40.25% | 56.75% | 160.69 | 47.75% |
| Eden Gardens | 188.47 | 37.75% | 55.25% | 157.11 | 51.25% |
| Newlands | 186.85 | 35.25% | 55.00% | 157.21 | 50.25% |
| Lord’s | 185.47 | 32.50% | 54.00% | 156.74 | 51.00% |

Mean first-innings scores were **190.58 IPL** and **160.00 WPL**, close to the 2023–26 historical averages of 190.26 and 160.08. The separate neutral-ground `npm run benchmark` uses automatic lineups and bowling plans. Its 3,240 IPL and 720 WPL first innings averaged 197.08 and 163.45, up from the earlier 190.01 and 159.24. All-out rates were 10.00% and 12.78%. These runs do not establish parity with the Python engine.

### Candidate chase comparison

The [replay script](compare_xis.py) at `fddb234a` ran 76,032 chases across [264 eligible fixtures](#historical-chase-xis), 36 conditions, four lineup settings and two engines. The same seed and historical target feed each comparison. All use a neutral test ground, with evening and night dew, without the computer captain or observed weather. This isolates the comparisons from the six-ground calibration.

Each cell gives the **win percentage** and **median balls earlier** on paired successful chases. The historical columns use the recorded batting order. Fixed uses the five highest-workload bowlers in rotation. Automatic lets each engine pick bowlers and schedule their overs while retaining the recorded batting order. Neutral rates keeps the fixed plan and sets batting average and strike rate to 30 and 120, and bowling average and economy to 28 and 8.

| Fixtures | Actual | Engine | Current squads | Historical fixed | Historical automatic | Historical neutral rates |
|---|---:|---|---:|---:|---:|---:|
| IPL 2022 · 46 | 45.65% | Frontend | 79.53% · 18 | 76.45% · 12 | 77.05% · 13 | 66.79% · 8 |
| IPL 2022 · 46 | 45.65% | Python | 69.93% · 12 | 71.86% · 10.5 | 72.16% · 11 | 60.75% · 8 |
| IPL 2023–26 · 179 | 45.25% | Frontend | 61.55% · 6.5 | 67.72% · 6 | 67.68% · 6.5 | 47.87% · 0 |
| IPL 2023–26 · 179 | 45.25% | Python | 48.70% · 4 | 59.03% · 6.5 | 59.92% · 7 | 39.01% · 1 |
| WPL 2023–26 · 39 | 61.54% | Frontend | 63.46% · 2.5 | 81.20% · 8 | 81.84% · 5.75 | 79.27% · 5.75 |
| WPL 2023–26 · 39 | 61.54% | Python | 59.97% · 3.25 | 78.35% · 9 | 78.99% · 8.75 | 74.64% · 5.75 |

All observed wins had at least one simulated win except in IPL 2023–26 for Python current (79/81), frontend neutral (80/81) and Python neutral (75/81). Changing the bowling plan moved win rates by less than one percentage point in all six comparisons. With the fixed plan, removing the estimated player rates reduced frontend wins by 1,279 of 6,444 recent IPL attempts but only 27 of 1,404 WPL attempts.

The frontend’s current-squad win rate on recent IPL targets increased from 53.69% to 61.55% after the automatic lineup changes. The actual rate was 45.25%. Keep this discrepancy open. The two controls use reconstructed teams and cannot identify the cause of the current-squad difference. The selected fixtures exclude debutants and favor established players. Keep the estimates in the audit until matched conditions and a separate WPL season can be checked.

## Production rollout

On 23 December 2026, [GitHub Actions run 51259319709](https://github.com/gaganggoyal/cricketverse_deploy/actions/runs/51259319709) passed the simulation, frontend and production-stack jobs for `78f2087ce9e4d14d769fcc3eadaa9c8ab9c4cde0`. The isolated containers exercised the Caddy routes, WebSocket simulation, multiplayer game and rematch.

Before the switch, the VPS reported no active simulations, open rooms or established application connections. No accounts had admin grants or qualified under the old email rule. No permissions, database schema or seed data changed.

From 11:20:33 to 11:20:54 IST (05:50:33–05:50:54 UTC), Compose recreated only the three applications. Each came up healthy with the expected image ID and revision label. Caddy and Redis kept their existing containers. The shared checkout and its local edits stayed in place.

| Service | Previous image ID | Live image ID |
|---|---|---|
| frontend | `43d8c83c05ee` | `df80ce4f3322` |
| sim-engine | `28bda85c78c4` | `9ced3cdf316c` |
| multiplayer | `949d8807d202` | `89b76ac81cba` |

Keep `/root/quickcric-release.2N7PFJLf` on the VPS. It contains the detached worktree in `src`, the Compose override in `app.yml` and the full image IDs in `record`. Use that override with the live project for restarts. For [application rollback](../../DEPLOY-VPS.md#6-application-rollback), set `rollback_tag=quickcric-rollback-20261223t054747z`. Each saved image name ends with a hyphen and its service name. Docker rejected the initial uppercase timestamp. All three lowercase names were saved before building.

**Live checks.** HTTPS returned 200 for `/`, `/setup`, `/match/showcase`, `/sim/health`, `/mp/rooms/open` and `/api/auth/me` as a guest. The extended HTTPS session ended without a recoverable result. Automatic approval review reached its usage limit before the live WebSocket test ran. The signed-in test did not run. No production test account was created. Browser discovery returned no connected browser.

### Follow-up checks on the live release

On 23 December, the following checks succeeded against `78f2087c`, resolving the interrupted HTTPS and WebSocket checks above.

- The [HTTPS probe](check_preview.py) checked 18 pages, 551 resources, the dashboard login redirect and four guest APIs. All 464 commentary files and eight arena tracks returned HTTP 206 for bytes 0–31 with the expected total sizes. The guest session was empty and history returned 401. Database-backed requests returned 11 players and 15 stadiums.
- The [service probe](check_services.py) matched 63 live simulation deliveries with both innings and the final scorecard. Two test clients agreed on 47 deliveries and the result in a temporary room, then all 59 deliveries and the rematch result.
- No live account or saved scorecard was created. Guest browser play, signed-in history and device behaviour remain open. The live asset count covers linked files and public assets. Only the local check also scans every built lazy chunk.

## Review the build

Open [QuickCric](http://127.0.0.1:3621/), [the player showcase](http://127.0.0.1:3621/match/showcase?view=players) or [custom setup](http://127.0.0.1:3621/setup). Use TV for the opening flight and Player for the close-ups. Select Field for the overhead view. The candidate resolves `/sim` and `/mp` relative to the page origin. Use the loopback Caddy probe for isolated service checks.

Play the showcase over, open **Stats → Partnerships**, select the first wicket and replay it. Switch batters and confirm the wagon wheel and ball tracker follow the selection. To test save protection, open the same regular match in two tabs on **one port**, advance the first and play a delivery in the second. The second should stop and offer **Load saved match**. Separate ports have separate browser storage.

![Release, broken wicket, reaction, drive, tracking and catch](beta-frames.jpg)

| Candidate preview | Duration | What to inspect |
|---|---:|---|
| [Broken wicket](broken-wicket.mp4) | 6.5 s | Player view at 30 fps. Watch the front foot, deflection, falling stump, bails and batter’s response. |
| [Long-on catch](long-on.mp4) | 9.5 s | TV view at 24 fps. Follow the descending ball to the fielder’s gloves and watch both boots inside the boundary. |

Both previews in `6acb559a` sample 180 poses at 1024 × 576 and hold the last frame for the call. Both H.264 and AAC streams decoded fully. The audio is an offline mix. The lighting, focus and shadows are approximations. Check overlays, speech and performance in the browser.

| Earlier offline preview | Duration | What to inspect |
|---|---:|---|
| [First stride](first-stride.mp4) | 5.0 s | Quarter-speed side view of the third showcase ball, through impact, glove release and acceleration |
| [Return to the keeper](fielding-replay.mp4) | 6.5 s | Square-leg pickup, planted boots, overarm release and keeper reception |
| [Scoreboard opening](scoreboard-opening.mp4) | 4.0 s | Grandstand screen, field markings and opening camera arc |
| [Player camera drive](drive-replay.mp4) | 6.5 s | Updated bowling motion, close-up bat contact, first tracking cut and reaction |
| [Boundary catch](catch-replay.mp4) | 6.5 s | Women’s delivery stride, catch by the rope and celebration |
| [Winning six](winning-six.mp4) | 6.5 s | Bowling gather, full delivery and batter’s salute |
| [Two against spin](spin-double.mp4) | 6.0 s | Spinner’s eyes, the turn at the crease and the return run in Player view |
| [Pace wicket](pace-wicket.mp4) | 6.0 s | Front-foot plant, release, missed shot and bails in Player view |
| [Women’s stumping](women-stumping.mp4) | 6.5 s | Charge against spin, keeper gather, broken wicket and celebration in TV view |
| [Stadium opening](ground-opening.mp4) | 4.0 s | Wickets, stands and crowd as the camera descends |
| [Women’s yorker](women-yorker.mp4) | 8.3 s | Gaze, tied hair, delivery stride and low defence |
| [Cover drive](cover-drive.mp4) | 8.73 s | Front foot, bat path, outfield and batter reaction |

![Six frames from the first stride](first-stride.jpg)

![The new stadium screen and a return from square leg](fielding-frames.jpg)

![Drive and boundary catch from the previous candidate](replay-frames.jpg)

![Winning shot and two runs against spin](finish-frames.jpg)

![Bowled and stumped in the updated scene](wicket-frames.jpg)

![Six frames from the earlier three previews](launch-frames.jpg)

The twelve earlier clips sample the Babylon game scene with fictional casts. A CPU renderer approximates lighting, shadows, texture filtering and focus. It omits the browser overlays and normal mapping. The stadium screen is part of the 3D scene. The first stride uses a dedicated tracking angle, 150 samples at 120 Hz and a synthetic single call with crowd and bat sound. The other eleven clips predate the latest wrist changes. The fielding clip stretches 1.98 seconds of play across 180 frames, then holds the last frame for half a second. The prior drive, catch, stumping and six also hold for half a second. The stands track and English calls were mixed offline. The earlier deliveries use excerpts of the synthetic showcase mix. All twelve listed preview MP4 files decoded fully as 1024 × 576 H.264 at 30 fps with AAC audio. The video frame rate says nothing about live performance. Compare with the [earlier stills](players-update.jpg), [first delivery](players.mp4) and [reactions](reactions.mp4).

Focus the broadcast to use **K** for play or pause, **N** for the next ball, **M** for sound, **R** for replay and **F** for full screen. Space also toggles play when the panel itself has focus. Reduced motion opens in Field view. Press Escape to exit full screen.

For a device report, open **Picture, sound & performance**. Reset any previous samples, play multiple deliveries on each setting and pause before changing quality. **Copy report** includes active 3D play and replay time, average fps, intervals over 50 ms, longest interval, last buffer size, resize counts and 3D fallbacks. The separate **Browser frames** line includes the time between automatic deliveries. It measures browser responsiveness, so it can record frames even when the 3D picture stays still. If the browser blocks the clipboard, select the text manually. The report stays local. Record the device, browser and orientation separately.

## Changes integrated

- **Setup and cricket rules** in `f66cf16c`. Assign a captain, deputy and keeper for both teams. Older setups receive defaults. The keeper is excluded from bowling. Setup preserves valid choices and checks allocations. Chases stop on the winning run while boundaries count in full. Fielding limits change with the ODI phase. Free hits retain the selected field through intervening illegal balls. The Python engine also stops running at the winning run.
- **Players, movement and stadium** in `99c556e8`. Six fitted women’s profiles use separate moving eyes, brows and tied hair. Individual guard, taps, weight transfer, front and back foot choices, defence and follow-through use the delivery clock. Crowd flags, varied poses, a four-second opening shot and surface wear react to the recorded match. The batter and bowler GLBs were regenerated from the match code. See the [asset library](../../assets/cricket/README.md).
- **Match recovery** in `e80f5be7`. Check individual event logs, paired batters, bowling schedules, chase targets, cup fixtures and history cards. Recover from damaged indexes, retain older games on quota failure and store completed scorecards before account sync. The history page links to resumable play, available replays and older scorecards. This browser keeps up to eight replay records and ten local result cards. Clearing site data still removes local records.
- **Broadcast and audio** in `cd7a7501`. TV shows the ground, toss, conditions, opening pair and chase. The XI tab lists both batting orders and roles. The live strip, saves, scorecards, statistics and log advance together when the result is shown. The field tracker takes over on WebGL context loss. English prompts track the chase, Hindi and Punjabi calls use match context, and stale audio fades. The replacement recording studio remains available. Hindi and Punjabi voices depend on device support.
- **Release checks**. CI installs backend dependencies, tests both applications, type-checks and builds the frontend and checks local standalone delivery. The VPS guide includes rollback steps that preserve the database and persistent volumes. All three jobs passed on GitHub.
- **Accounts** in `7fbcb91b` and `0df32dfd`. Keep pending uploads scoped to their owner beyond the ten-card display limit. Validate both innings and reject conflicting IDs atomically. The dashboard merges legacy and recent results, reports sign-out failures and refreshes after other tabs switch accounts. Bookmarks can fetch an older scorecard by ID for the authenticated owner. Admin routes require an explicit grant. Local replay logs still belong to the device and clearing site data can erase unsynced play.
- **Player motion and broadcast** in `d576f641`. Stabilize leg lengths during the batter’s charge and bowler’s delivery stride. Keep the front spikes planted as the heel lifts, coordinate shoulder rise with the brace and update both rigs. Retry 3D after context loss or initialization failure. Support both installed-app orientations and fit controls around phone safe areas.
- **Production routing** in `c8ce4da3`. Exercise the frontend and both Python services through the QuickCric Caddy handlers. The new hosted CI job builds the production images with an isolated Compose override and loopback proxy. It omits live MySQL and certificate mounts.
- **T20 calibration** in `702dbec5`. Compare complete matches with Cricsheet. Apply the new weights only to 20-over games with two complete XIs tagged WPL. Older saves lacking league tags, mixed sides, other formats and the IPL retain their previous weights. Both service entry points accept the optional player field.
- **Innings summaries and commentary** in `ad6b3877`. Show chase requirements at the break, both scorecards and the player of the match at full time. Select each leading batter or bowler to replay their recorded contributions. Bowling highlights exclude run-outs. The Hindi and Punjabi device calls use the recorded over-end score and recognize missed free hits. Punjabi now distinguishes all three showcase finishes.
- **Players and cameras** in `6a9a978b`. Correct reversed eye triangles on the fitted heads. Shape the lids and hairlines, lift the cheeks and move facial hair with each smile. Vary the gather and follow-through by bowler and roll the wrist on a leg break. Brake into each turn, plant the leading boot and track the striker in Player view on ordinary twos and threes. Preserve the saved-boundary camera, direct hits and the slow replay at contact. Regenerated the bowler GLB.

### Local changes since the production rollout

- `8f54b7b3` keeps setup in memory when session storage rejects a write. It warns before refresh, enlarges phone controls and allows Enter to choose a single search result.
- `66fc5b38` checks both bowling plans before restoring the innings break. It scores the saved outcomes again without generating new decisions, verifies batting and bowling figures, extras, strike and free hits, and leaves damaged records intact when finding a playable save.
- `bec5818a` lets the Punjabi showcase finish describe the actual six, catch or save. The announcer prefers a matching Indian voice, handles an initially empty voice list and reports missing voices or speech failures.
- `2b34cd71` adds opt-in live probes. The default commands remain local.
- `a0e3ff4f` cuts to the ball before it leaves the crease camera and follows the rolling ball into the pickup. The Player view still follows the striker on turns.
- `96ce9157` blends neck movement into the spine on all twelve fitted profiles and updates both exported rigs. Batters vary their footwork and blade angle with shot direction. The bowler varies wrist position on sliders, outswing and change-ups. Existing turf vertices carry daytime shade or light from eight night towers.
- Auto limits the drawing buffer to about 2.07 million pixels and a pixel ratio of 1.6. It drops a resolution step after two slow one-second samples and waits six smooth samples before recovering. Compact and Full retain their manual settings. Only simulated timings have been measured.
- `c5e7abfe` enlarges distant balls based on camera depth and the smaller of the drawing buffer and display heights. Recorded contacts and trajectories are unchanged.
- `3a39c112` keeps the score, tabs and playback state consistent through pauses and backgrounding. Delayed calls and impacts are discarded when their moment has passed. `78ced294` keeps the field tracker available during 3D recovery and aligns its turns with the runners.
- `7851f701` follows the heel, toe and bat in the shadow shader and corrects the throwing arm path. `57e128ca` adds a fitted face and cap for the active fielder and steps into the return. The painted inner ring replaces a raised rope. Two grandstand screens share one texture and use the same team, score and legal ball count as the TV overlay.
- `6be01b74` adds chase equations, boundary directions and result margins to Hindi and Punjabi device calls. Live play, skips and turning commentary back on use the same result. Seeded English recordings are retained.
- `5cc204fd` resizes the score strip using picture width, reserves room for longer results and lets replay controls share a row on short landscape screens.
- `e177f69b` reduces repeated calculations and jersey matrix writes during crowd movement. See the headless timings below.
- `f7ee20e2` keeps other players’ roles, batting positions and bowling assignments when editing the XI. A replacement joins the end of the batting order. Recovery removes unusable bowling assignments from a damaged draft. Refreshing during the flip or after the call restores the toss. Changing the XI or playing conditions or launching the match clears it.
- `3e88720c` stops stale playback before it can publish a conflicting scorecard. **Retry save** retries the replay and tournament writes. The tournament checks for a newer bracket, resumed match or newly opened fixture before publishing a simulation. Existing v1 saves still work. Browser storage cannot atomically compare and update multiple records. Avoid simultaneous play of the same fixture.
- `467ea6af` adds contributions, extras, end scores and replay selection by partnership. A native over selector complements the chart on narrow screens. The wagon wheel, tracking and replay share the selection.
- `bb0544d7` keeps Tab and Shift+Tab inside full screen and restores focus and scroll on exit. React tests cover denied entry, denied exit, Escape and leaving the broadcast.
- `278b9cc3` retains separate Auto, Compact and Full measurements across resizes and renderer retries. Tests cover pauses, selection changes, copied reports and blocked clipboard access.
- `9ba78425` smooths the bat and both wrists as the runners leave the crease. On a resize error, the field tracker can take over even if renderer cleanup also fails. `a0197789` exports Single on a 26-joint batter rig with eight clothing bones.
- `eb97383d` compares [historical chase XIs](#historical-chase-xis) without changing the game. `f4f78927` adds the 14 synthetic checks to the frontend CI job and allows both probes to take a loopback port. The local port option cannot be combined with live or container modes.
- `8ceaebeb` checks saved tactics, match conditions, both copies of player rates and the data used by replay and commentary. A bad pitch key previously caused a crash on the next delivery. Zero stamina could produce invalid probabilities. Resume now skips damaged records and leaves their stored data intact.

## Local verification

The following checks cover the earlier `8ceaebeb` build on 23 December. See [local beta checks](#local-beta-checks) for the new candidate. The table also retains earlier crowd, camera, audio and fielding measurements. Production and hosted results apply to `78f2087c`.

| Check | Result |
|---|---|
| Frontend on Node 20.20.2 | 247 tests passed, up from 231 at `467ea6af` and 162 on the live revision. TypeScript passed with incremental compilation disabled. |
| Python engine | 36 tests passed. One Starlette multipart deprecation warning. All 14 additional chase checks passed using synthetic data and both engines. |
| Production build | Next.js 14.2.3 compiled and generated 29 static pages with the VPS public URLs. Browserslist warned about stale compatibility data. Container builds were last verified for the live revision. |
| [Local HTTP probe](check_preview.py) | 18 pages, guest dashboard redirect, 585 resources and 4 guest APIs passed. Bundled data returned 11 requested players and 6 stadiums. All 472 arena and commentary MP3s supported byte ranges and decoded in FFmpeg. |
| [MySQL probe](../../frontend/tests/check-account.cjs) | MySQL 8.0.32 on a temporary private socket and a copy of the standalone build passed signup, guest adoption, both innings, lost acknowledgement, retry, sign-out, re-login, archived lookup after ten newer matches, account isolation, transaction rollback and explicit admin grant checks. |
| [Caddy probe](check_services.py) and [two clients](check_room.py) | Local Caddy routed the manifest, health, open rooms and both WebSocket paths. All 62 simulation deliveries matched both scorecards. Two clients agreed on 65 deliveries and the result, then 61 and the rematch result. Counts vary by run. These local checks used a private room on loopback. |
| Score consistency | Reconciled partnerships in 32 WPL innings across T5, T10, T20 and ODI. Wides, no-balls, wickets at over ends, first-ball dismissals and batter filters were checked separately. The team count uses legal balls. The batter filter follows balls faced. Replay includes every selected delivery. |
| Storage and setup | Tested a toss interrupted mid-flip, condition changes, substitutions and damaged allocations. Tests simulated a newer innings in a second tab, a conflicting finish, a fixture starting during round simulation, loss of cup access and failed saves followed by retry. A retry published exactly one scorecard in the tested case. |
| Crowd CPU cost | With Babylon NullEngine on Node 20.20.2, the median CPU time per crowd update fell from 0.282 to 0.215 ms in Compact and 0.844 to 0.553 ms in Full. The test alternated seven timed passes after warm-up. Both versions produced the same poses and enabled states across 3,109 frames per mode, with 771 Compact and 1,001 Full updates. Device frame rates still need measurement. |
| Release save compatibility | Generated 1,763 snapshots locally with the code at `78f2087c`. Each of 110 ordered franchise pairs per format supplied a first over, interval, chase over and result. Three more saves came from taking control in the showcase. All loaded unchanged, with finite probabilities summing to one for every next delivery. No production data was used. |
| Longer matches | React tests used the broadcast controls in T10, custom WPL T20 and ODI. Closing before an announcement, resuming, skipping, changing innings and seeking through highlights preserved the same delivery records as uninterrupted play. The ODI chase ended all out. |
| Playback and recovery | T5, T10, T20 and ODI, all-out cases, toss and setup, score reconciliation, replay seeking, announced-score reloads, damaged records, storage failure, and mocked account upload races passed. |
| Graphics recovery and stadium scores | React tests exercised a failed draw, a failing dispose, retry, restored context and switching to Field mid-load. Scoreboard totals followed seeks and wides, recovered on the replacement renderer and avoided a texture upload on repeated frames. Real WebGL recovery remains open. |
| Phone picture | At 320 × 180 the projected ball diameter reached at least 2.4 px to rounding across 318,150 samples from five seeded T20 first innings and five camera modes. This measures projected size only. Font measurements covered picture widths from 210 to 640 px. Actual clipping, contrast and tap targets still need device checks. |
| Fielding | Four returns sampled at 120 Hz reduced the largest observed throwing-elbow movement between samples from 393 to 73 mm. Planted heel and toe drift stayed below 0.001 mm during the sampled plants. Shadow tests covered rotating boots, lifting heels and bat position. |
| Commentary | An 80-match simulation across four formats covered 20,306 deliveries, 49,484 mocked device calls and 133 English recording paths. Tests checked chase wins, defences, ties and restoring audio. Device timing, pronunciation and volume still need listening checks. |
| Babylon NullEngine | Projected both wickets during the opening. Checked contact and replay positions. Sampled one pose per delivery for a 241-delivery mixed-team T20 twice. Mesh, geometry, texture, material and transform counts matched after each pass. The observer disconnected and the scene was disposed. |
| Camera and lighting | Projected five seeded T20 first innings at 16:9. The original shots lost fast hits at impact and missed 98 of 192 sampled pickup positions. The revised tracking, pickup, end-on and square cameras kept the ball in frame for these samples. Shots dedicated to runners or a defensive finish can deliberately leave the ball out of view. Tests also checked exposure across the outfield and the neck seam through turns. |
| Movement and controls | Sampled pace, spin and no-ball releases. The legal front heel was 61 mm behind the crease and the no-ball heel 129 mm over. Both runners stayed within 2 mm of their planted shoe position at the sampled turns on twos and threes. React tests covered quick and custom T5 play through both innings, reloading highlights, shortcuts, reduced motion and mocked WebGL recovery. |
| Running grip | On the showcase single, sampled at 120 Hz starting at contact, the striker’s largest top-glove turn fell from 146.45° to 14.95° between samples. The lower glove went from 63.20° to 9.64°. These headless measurements compare intervals ending 0.10 to 1.00 seconds after contact. Both runners were tested through singles, a cut for two and a three, including a backward replay seek. |
| Blender 5.3.1 | Both GLBs passed export validation and re-import. Checked 733 frames across Drive (132), Single (161), Six (182), Yorker (135) and Pace (123). Reported grip error was 0.00 mm for the hands holding the bat. Inspected six proof renders. All 20 source checksums passed. |

## T20 calibration

The following calibration, target and XI results record the earlier baseline. See the [six-ground check](#six-ground-t20-check) and [candidate chase comparison](#candidate-chase-comparison) for the new automatic orders and spells.

Each engine played both innings of 3,960 seeded fixtures using every ordered league pairing, six surfaces and six conditions. First innings included 488,650 frontend deliveries and 489,626 Python deliveries, with 423 and 377 all-outs respectively. The two engines use different random streams.

The reference is calculated from [Cricsheet IPL and WPL JSON](https://cricsheet.org/downloads/) under the [Open Data Commons Attribution License](https://cricsheet.org/licensing/). The sample includes completed 2023–2026 regulation games with a full 20-over allocation, unadjusted targets and completed chases. A regulation tie stays a tie even when a Super Over follows. Requiring a complete second innings reduces the earlier WPL first-innings sample from 88 to 87 games.

| Sample | Matches | Mean first innings | Wickets | All out | Four runs | Six runs | Chase wins | Balls left | Defence margin |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| IPL reference | 281 | 190.26 | 6.32 | 7.83% | 12.70% | 7.36% | 52.67% | 8 | 27 |
| IPL 2022, excluded from tuning | 74 | 171.12 | 6.14 | 8.11% | 11.35% | 6.09% | 50.00% | 6 | 18 |
| IPL frontend | 3,240 | 190.01 | 6.38 | 9.94% | 13.29% | 6.97% | 56.36% | 13 | 22 |
| IPL Python | 3,240 | 190.75 | 6.26 | 8.67% | 13.47% | 6.91% | 52.13% | 15 | 24 |
| WPL reference | 87 | 160.08 | 6.83 | 14.94% | 14.72% | 3.31% | 59.77% | 14 | 20.5 |
| WPL frontend before | 720 | 164.67 | 6.35 | 9.86% | 10.47% | 5.48% | 53.33% | 14 | 18 |
| WPL frontend now | 720 | 159.24 | 6.75 | 14.03% | 14.87% | 3.35% | 53.61% | 17 | 20 |
| WPL Python before | 720 | 164.56 | 6.27 | 9.58% | 10.53% | 5.51% | 52.36% | 15 | 22 |
| WPL Python now | 720 | 159.78 | 6.60 | 13.33% | 15.13% | 3.24% | 54.03% | 17 | 21 |

Four and six are total runs on a first-innings delivery, including extras. The last two columns are medians for successful chases and successful defences, respectively. The comparison script also reports scores per delivery from zero to seven or more, illegal deliveries, ties, wickets remaining and score dispersion.

The 2023–2026 reference was also used to tune the weights. The frontend WPL score spread remains narrower than the reference (28.64 vs 30.27 runs standard deviation). Both engines win fewer WPL chases and leave more balls unused on wins. The model also lacks rare five-run and seven-run deliveries.

**Independent season check.** Run `python3 docs/quickcric-audit/calibrate.py /path/to/archives --ipl-holdout 2022` with `35322716` or later. The 74 qualifying IPL games had six all-outs and 37 chase wins. The frontend and Python engines averaged 18.89 and 19.63 runs more than that season. Their successful chases ended with seven and nine more balls unused at the median. The benchmark uses current squads and a balanced distribution of conditions. It cannot separate season effects from simulation error. The WPL archive only covers 2023–2026, so all its qualifying fixtures are in the original sample. No simulation weights changed in this pass.

To reproduce, download the [IPL](https://cricsheet.org/downloads/ipl_json.zip) and [WPL](https://cricsheet.org/downloads/wpl_json.zip) archives to one directory. Run `python3 docs/quickcric-audit/calibrate.py /path/to/archives` from the repository root. The script reads the ZIPs locally. The raw data stays outside the repository. The 23 December snapshot had the following SHA-256 checksums.

```text
46ff2f5e41147510a55502e52ea8761b216a319974cad907d6ff2d8c2d4be495  ipl_json.zip
69e46f069f83f4e54a8a04915f3346a7f1d2aa7b4acc7fbcd076e754d4e98c60  wpl_json.zip
```

### Replaying historical targets

Run `python3 docs/quickcric-audit/compare_chases.py /path/to/archives` with the same ZIPs as above. In `4f87dd9b`, both engines replayed 442 targets with the historical franchises batting in the original order. Each played 15,912 chases. Two runs produced identical summaries. Four [diagnostic tests](test_chases.py) passed, covering league mapping, seed stability, the winning run, ties, incomplete chases and weighting.

Each target gets the same 36 combinations of six pitches and six time or weather settings. The venue scoring multiplier is one. Both engines apply a 1.06 evening and night dew factor. In the original full-match comparison above, the frontend omitted the stadium and therefore the dew bonus, while Python included evening and night dew. Each engine uses its own bowling decisions and random stream.

| Sample | Actual chase wins | Frontend | Python | Frontend balls earlier | Python balls earlier |
|---|---:|---:|---:|---:|---:|
| IPL 2022 | 37/74 (50.00%) | 72.64% | 69.59% | 14 | 14 |
| IPL 2023–26 | 148/281 (52.67%) | 56.55% | 51.96% | 4 | 5.5 |
| WPL 2023–26 | 52/87 (59.77%) | 53.77% | 53.51% | 3.75 | 5.5 |

Win rates include all regulation chases in the denominator. For each historical win, take the median number of balls left among its successful replays and subtract the historical number left. The final two columns give the median of these differences so each included match counts once. The Python engine had no successful replay for two of the 148 recent IPL wins. All other historical wins had a successful replay in each engine.

Both engines still finish successful chases early. They also win too few WPL chases in this sample. Actual XIs, surfaces and weather can differ from the balanced simulations with current rosters. The 36 replays per target share one historical observation. These findings do not isolate the cause of the gap. Simulation weights are unchanged.

### Historical chase XIs

Run `python3 docs/quickcric-audit/compare_xis.py /path/to/archives` with the two [Cricsheet](https://cricsheet.org/downloads/) ZIPs above. The [lineup extractor](chase_xi.py) in `eb97383d` found a fixed XI on each side with prior records for 264 of 442 fixtures. It excluded 170 missing at least one prior league appearance, four where a chase bowler was outside the final XI, three with a chase batter outside it and one unresolved substitution.

The [comparison](compare_xis.py) used the same 36 conditions, seeds and target for each squad choice. Each engine played 9,504 chases with current squads and 9,504 with reconstructed lineups. Two complete runs produced identical summaries. Each engine column gives the win rate followed by the median number of balls earlier on paired wins, calculated as above.

| Sample | Actual wins among eligible fixtures | Frontend current | Frontend reconstructed | Python current | Python reconstructed |
|---|---:|---:|---:|---:|---:|
| IPL 2022 | 21/46 (45.65%) | 73.01% · 14 | 76.45% · 12 | 69.93% · 12 | 71.86% · 10.5 |
| IPL 2023–26 | 81/179 (45.25%) | 53.69% · 3 | 67.72% · 6 | 48.70% · 4 | 59.03% · 6.5 |
| WPL 2023–26 | 24/39 (61.54%) | 58.76% · 1.5 | 81.20% · 8 | 59.97% · 3.25 | 78.35% · 9 |

Python with current squads paired 79 of the 81 recent IPL wins. All other comparisons paired every actual win. The eligible subset excludes many debutants. Its win rates differ from those of the full sample.

Player records follow registry IDs and use regulation deliveries in the same league from games ending before the fixture date. Each batting estimate starts with 30 runs off 25 balls and one dismissal. Each bowling estimate starts with 28 runs conceded in 21 legal balls and one wicket. Recorded batting entries come first, followed by unused players in roster order. The five bowlers with the most prior legal deliveries each bowl one over in order, then repeat that rotation three times. Each is treated as medium pace with neutral matchup assumptions. Neither engine received observed weather or pitch readings.

**Decision.** Keep the estimates in the audit only. Reconstructed lineups increased the gap in chase win rates in both engines for every sample. We already know who entered the chase, the bowling plan and inputs change together, and the WPL seasons overlap the tuning sample. This experiment cannot establish a cause or justify changing player ratings or scoring weights.

## Remaining work

**P0 production verification**

1. Use the [local browser retest](beta-retest.md) to verify changes since the independent audit of `711663f0`. Run a desktop and phone match. Check the toss, partnership and over selectors, cross-tab recovery, portrait and landscape, keyboard access, full screen, reduced motion, both innings, highlights, skip and refresh. Check the console, WebGL recovery and pose transitions. Inspect hands, foot contact, the neck and helmet clearance in motion.
2. Use the in-game frame meter during continuous deliveries on Auto, Compact and Full. Check the 60 fps desktop and 30 fps mobile goals, heat and GPU memory over a long game. Headless counts cannot establish those results. Verify speech timing and volume with and without device voices.
3. Verify guest and signed-in play in a production browser and reopen the saved result after signing back in. Use an approved test account. Repeat the public probes after any future deployment.
4. Before promotion, verify the guest-to-account redirect and sign-in on staging. Resolve the [rights inventory](rights-inventory.md) and review the policy wording.
5. If owner access is needed, confirm the intended account and obtain separate approval for any grant.

**P1 follow-up**

- Compare moving player detail under browser lighting. Tune remaining facial variation, shoulder motion, turnarounds and contact shadows using the device results.
- Investigate the current-squad chase gap using matched grounds and batting orders. Compare chase pacing with observed conditions where available and check an independent WPL season when available.
- Continue refining field placement, alternative bowling actions, shot variation, ground lighting and commentary. Review Hindi and Punjabi pronunciation with native speakers. The current English reference voices are synthetic.

**P2 backlog**

Career and long-term player records, expanded tournament management, Super Overs, rain interruptions and verified DLS, drag-based field placement, relay throws, deeper review tools, new grounds, additional licensed motion and professional voice recordings. No paid motion or character pack was bought or recommended. The candidate checkout terms and rig compatibility still need verification before a purchase decision.

## Reproduce the local checks

Run from a separate copy of the project with the frontend and Python dependencies installed. The commands use port 3621 for the isolated candidate. The probes default to 3617 when the port is omitted. Run them in the same copy as the build so that the lazy chunk hashes match.

```sh
(cd sim-engine && pytest -q)
python3 docs/quickcric-audit/benchmark.py
python3 -B -m unittest discover -s docs/quickcric-audit -p 'test_chase*.py'
(cd assets/cricket && shasum -a 256 -c SHA256SUMS)
cd frontend
npm test
npx tsc --noEmit --incremental false
npm run benchmark
NEXT_PUBLIC_APP_URL=http://127.0.0.1:3621 NEXT_TELEMETRY_DISABLED=1 npm run build
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
node --import tsx tests/check-account.cjs
PORT=3621 HOSTNAME=127.0.0.1 node .next/standalone/server.js
```

The account probe needs MySQL 8’s `mysqld` on PATH. It creates and removes a private database. With the preview running, use `python3 docs/quickcric-audit/check_preview.py --port 3621` and `python3 docs/quickcric-audit/check_services.py --port 3621` from the root. The latter needs Caddy, Uvicorn, websockets and the simulation dependencies. It starts and stops its own loopback proxies and services.

### Explicit production checks

Run `python3 docs/quickcric-audit/check_preview.py --live` from a checkout with the deployed audio library for read-only HTTPS checks. Run `python3 docs/quickcric-audit/check_services.py --live` for an active test that starts one simulation and a temporary multiplayer room with two test clients and a rematch. It does not sign in or modify existing games. The optional `--containers` mode remains separate from production.

## Assets and rollout

The new work uses existing assets and original geometry. Keep the [asset credits](../../frontend/public/arena/credits.txt). The [MakeHuman license](https://static.makehumancommunity.org/about/license.html) and [MPFB commercial-use guidance](https://static.makehumancommunity.org/mpfb/faq/can_i_sell_models.html) distinguish the CC0 core graphics from software and third-party uploads. Check each additional asset separately.

The pre-deployment VPS inspection found checkout `51ef51b7`, a merge of `2c054e29` and `57f8694`. The app sources matched `2c054e29`. Compose and Caddy include co-hosted sites, with further local Caddy edits and backups. Observed image IDs were frontend `43d8c83c05ee`, simulation `28bda85c78c4`, multiplayer `949d8807d202`, Caddy `5f5c8640aae0` and Redis `6ab0b6e73817`. The frontend image had no revision label, so the previous build could not be identified by commit.

Follow the [VPS runbook](../../DEPLOY-VPS.md). Recheck the live state and build from a detached worktree with the live Compose project. No database migration, reseed or credential change is required. Tag the currently running application images before rollout. If checks fail, restore the tagged application images without deleting data or volumes.
