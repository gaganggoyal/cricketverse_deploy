# QuickCric launch progress

**23 December 2026 IST · Local release candidate · ₹0 spent**

The local application at `0df32dfd` passed the checks below. The remaining launch checks cover desktop and phone play, the production images, owner access and rollout approval. Nothing was pushed or deployed.

Branch `migrate-supabase-to-mysql` started at `fe7aff5c`. Commit `354cf4dc` preserves the uncommitted game code, rigs and previews found on that revision. Work resumed from `7e91272d`. The master prompt remains outside Git. During an isolated build, a temporary symlink caused npm to clear the ignored frontend dependencies. Reinstalling from the unchanged lockfile restored them and `npm ls --depth=0` passed.

## Review the build

Open [QuickCric](http://127.0.0.1:3617/), [the player showcase](http://127.0.0.1:3617/match/showcase?view=players) or [custom setup](http://127.0.0.1:3617/setup). Use TV for the opening flight and Player for the close-ups. Select Field for the overhead view. The production frontend has the public QuickCric service URLs baked in. The separate multiplayer probe used only loopback.

| Offline preview | Duration | What to inspect |
|---|---:|---|
| [Pace wicket](pace-wicket.mp4) | 6.0 s | Front-foot plant, release, missed shot and bails in Player view |
| [Women’s stumping](women-stumping.mp4) | 6.5 s | Charge against spin, keeper gather, broken wicket and celebration in TV view |
| [Stadium opening](ground-opening.mp4) | 4.0 s | Wickets, stands and crowd as the camera descends |
| [Women’s yorker](women-yorker.mp4) | 8.3 s | Gaze, tied hair, delivery stride and low defence |
| [Cover drive](cover-drive.mp4) | 8.73 s | Front foot, bat path, outfield and batter reaction |

![Bowled and stumped in the updated scene](wicket-frames.jpg)

![Six frames from the earlier three previews](launch-frames.jpg)

These clips sample the Babylon game scene with fictional casts. A CPU renderer approximates lighting, shadows, texture filtering and focus. It omits the score graphics and normal mapping. The new wicket clips use 180 replay samples each, with a half-second final hold on the stumping. The stands track and English calls were mixed offline. The earlier deliveries use excerpts of the synthetic showcase mix. All five MP4 files decoded fully as 1024 × 576 H.264 at 30 fps with AAC audio. The video frame rate says nothing about live performance. Compare with the [earlier stills](players-update.jpg), [first delivery](players.mp4) and [reactions](reactions.mp4).

Focus the broadcast to use **K** for play or pause, **N** for the next ball, **M** for sound, **R** for replay and **F** for full screen. Space also toggles play when the panel itself has focus. Reduced motion opens in Field view.

## Changes integrated

- **Setup and cricket rules** in `f66cf16c`. Assign a captain, deputy and keeper for both teams. Older setups receive defaults. The keeper is excluded from bowling. Setup preserves valid choices and checks allocations. Chases stop on the winning run while boundaries count in full. Fielding limits change with the ODI phase. Free hits retain the selected field through intervening illegal balls. The Python engine also stops running at the winning run.
- **Players, movement and stadium** in `99c556e8`. Six fitted women’s profiles use separate moving eyes, brows and tied hair. Individual guard, taps, weight transfer, front and back foot choices, defence and follow-through use the delivery clock. Crowd flags, varied poses, a four-second opening shot and surface wear react to the recorded match. The batter and bowler GLBs were regenerated from the match code. See the [asset library](../../assets/cricket/README.md).
- **Match recovery** in `e80f5be7`. Check individual event logs, paired batters, bowling schedules, chase targets, cup fixtures and history cards. Recover from damaged indexes, retain older games on quota failure and store completed scorecards before account sync. The history page links to resumable play, available replays and older scorecards. This browser keeps up to eight replay records and ten local result cards. Clearing site data still removes local records.
- **Broadcast and audio** in `cd7a7501`. TV shows the ground, toss, conditions, opening pair and chase. The XI tab lists both batting orders and roles. The live strip, saves, scorecards, statistics and log advance together when the result is shown. The field tracker takes over on WebGL context loss. English prompts track the chase, Hindi and Punjabi calls use match context, and stale audio fades. The replacement recording studio remains available. Hindi and Punjabi voices depend on device support.
- **Release checks**. CI installs backend dependencies, tests both applications, type-checks and builds the frontend and checks local standalone delivery. The VPS guide includes rollback steps that preserve the database and persistent volumes. The changed CI workflow has not run on GitHub.
- **Accounts** in `7fbcb91b` and `0df32dfd`. Keep pending uploads scoped to their owner beyond the ten-card display limit. Validate both innings and reject conflicting IDs atomically. The dashboard merges legacy and recent results, reports sign-out failures and refreshes after other tabs switch accounts. Bookmarks can fetch an older scorecard by ID for the authenticated owner. Admin routes require an explicit grant. Local replay logs still belong to the device and clearing site data can erase unsynced play.
- **Player motion and broadcast** in `d576f641`. Stabilize leg lengths during the batter’s charge and bowler’s delivery stride. Keep the front spikes planted as the heel lifts, coordinate shoulder rise with the brace and update both rigs. Retry 3D after context loss or initialization failure. Support both installed-app orientations and fit controls around phone safe areas.
- **Production routing** in `c8ce4da3`. Exercise the frontend and both Python services through the QuickCric Caddy handlers. The new hosted CI job builds the production images with an isolated Compose override and loopback proxy. It omits live MySQL and certificate mounts.

## Local verification

| Check | Result |
|---|---|
| Frontend on Node 20.20.2 | 152 tests passed, up from 134 at the preceding checkpoint. TypeScript passed with incremental compilation disabled. |
| Python engine | 35 tests passed, up from 29. One Starlette multipart deprecation warning. |
| Production build | Next.js 14.2.3 compiled and generated 29 static pages with the VPS public URLs. Browserslist warned about stale compatibility data. The container image itself was not built. |
| [Local HTTP probe](check_preview.py) | 18 pages, guest dashboard redirect, 585 resources and 3 guest APIs passed. Bundled data returned 11 requested players and 6 stadiums. All 464 commentary calls supported byte ranges. FFmpeg separately decoded all 472 arena and commentary MP3s. |
| [MySQL probe](../../frontend/tests/check-account.cjs) | MySQL 8.0.32 on a temporary private socket and a copy of the standalone build passed signup, guest adoption, both innings, lost acknowledgement, retry, sign-out, re-login, archived lookup after ten newer matches, account isolation, transaction rollback and explicit admin grant checks. |
| [Caddy probe](check_services.py) and [two clients](check_room.py) | Local Caddy routed the manifest, health, open rooms and both WebSocket paths. All 52 simulation deliveries matched both innings and the result. Two clients agreed on 62 deliveries and the result, then 61 and the rematch result. Counts vary by run. No public room was created. |
| Playback and recovery | T5, T10, T20 and ODI, all-out cases, toss and setup, score reconciliation, replay seeking, announced-score reloads, damaged records, storage failure, and mocked account upload races passed. |
| Babylon NullEngine | Projected both wickets during the opening. Checked contact and replay positions. Sampled one pose per delivery for a 241-delivery mixed-team T20 twice. Mesh, geometry, texture, material and transform counts matched after each pass. The observer disconnected and the scene was disposed. |
| Movement and controls | Sampled pace, spin and no-ball releases. The legal front heel was 61 mm behind the crease and the no-ball heel 129 mm over. React tests covered quick and custom T5 play through both innings, reloading highlights, shortcuts, reduced motion and mocked WebGL recovery. |
| Blender 5.3.1 | Both GLBs passed export validation and re-import. Drive 132, six 182, yorker 135 and pace 123 frames checked, 572 total. Maximum reported grip error 0.00 mm. Inspected five proof renders. All 20 source checksums passed. |

Each T20 benchmark covered 3,960 first innings across the available league pairings, six surfaces and six playing conditions. These are simulated samples. They do not establish agreement with real matches.

| Simulation | IPL mean | WPL mean | All out | Deliveries including wides and no-balls |
|---|---:|---:|---:|---:|
| Frontend | 190.01 | 164.67 | 393 | 490,083 |
| Python | 190.75 | 164.56 | 350 | 490,633 |

## Remaining work

**P0 before launch**

1. Browser discovery returned no connected browser. Run a desktop and phone match on the release build. Check tap targets, portrait and landscape, keyboard access, full screen, reduced motion, both innings, highlights, skip and refresh. Check the console, WebGL context recovery and joins between poses. Inspect hands, foot contact, the neck and helmet clearance in motion.
2. Use the in-game frame meter during continuous deliveries on Auto, Compact and Full. Check the 60 fps desktop and 30 fps mobile goals, heat and GPU memory over a long game. Headless counts cannot establish those results. Verify speech timing and volume with and without device voices.
3. Confirm the intended owners have explicit `admin_users` grants. The local Docker CLI lacks Compose and the existing Colima VM is stopped. Run the production stack job on hosted CI after an approved push. Get separate deployment confirmation and repeat live checks after rollout.

**P1 follow-up**

- Compare moving player detail under browser lighting. Tune remaining facial variation, shoulder motion, turnarounds and contact shadows using the device results.
- Review the difference in all-out rates across the two simulations against a representative real match sample. Check the full delivery distribution and chase margins before changing the model.
- Continue refining field placement, alternative bowling actions, shot variation, ground lighting and commentary. Review Hindi and Punjabi pronunciation with native speakers. The current English reference voices are synthetic.

**P2 backlog**

Career and long-term player records, expanded tournament management, Super Overs, rain interruptions and verified DLS, drag-based field placement, relay throws, deeper review tools, new grounds, additional licensed motion and professional voice recordings. No paid motion or character pack was bought or recommended. The candidate checkout terms and rig compatibility still need verification before a purchase decision.

## Reproduce the local checks

Run from the project root with the frontend and Python dependencies installed.

```sh
(cd sim-engine && pytest -q)
python3 docs/quickcric-audit/benchmark.py
(cd assets/cricket && shasum -a 256 -c SHA256SUMS)
cd frontend
npm test
npx tsc --noEmit --incremental false
npm run benchmark
NEXT_PUBLIC_APP_URL=https://quickcric.online \
NEXT_PUBLIC_SIM_URL=https://quickcric.online/sim \
NEXT_PUBLIC_MP_URL=wss://quickcric.online/mp npm run build
cp -R public .next/standalone/
cp -R .next/static .next/standalone/.next/
node --import tsx tests/check-account.cjs
PORT=3617 HOSTNAME=127.0.0.1 node .next/standalone/server.js
```

The account probe needs MySQL 8’s `mysqld` on PATH. It creates and removes a private database. With the preview running, use `python3 docs/quickcric-audit/check_preview.py` and `python3 docs/quickcric-audit/check_services.py` from the root. The latter needs Caddy, Uvicorn, websockets and the simulation dependencies. It starts and stops its own loopback proxies and services.

## Assets and rollout

The new work uses existing assets and original geometry. Keep the [asset credits](../../frontend/public/arena/credits.txt). The [MakeHuman license](https://static.makehumancommunity.org/about/license.html) and [MPFB commercial-use guidance](https://static.makehumancommunity.org/mpfb/faq/can_i_sell_models.html) distinguish the CC0 core graphics from software and third-party uploads. Check each additional asset separately.

The read-only VPS inspection found checkout `51ef51b7`, a merge of `2c054e29` and `57f8694`. The app sources matched `2c054e29`. Compose and Caddy include co-hosted sites, with further local Caddy edits and backups. Observed image IDs were frontend `43d8c83c05ee`, simulation `28bda85c78c4`, multiplayer `949d8807d202`, Caddy `5f5c8640aae0` and Redis `6ab0b6e73817`. The frontend image had no revision label, so the exact running build remains unconfirmed.

Follow the [VPS runbook](../../DEPLOY-VPS.md). Recheck the live state and build from a detached worktree with the live Compose project. No database migration, reseed or credential change is required. Tag the currently running application images before rollout. If checks fail, restore the tagged application images without deleting data or volumes.
