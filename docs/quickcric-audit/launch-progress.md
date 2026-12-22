# QuickCric launch progress

**23 December 2026 IST · Local release candidate · ₹0 spent**

Branch `migrate-supabase-to-mysql`. The checkout started at `fe7aff5c`. Commit `354cf4dc` preserves the uncommitted game code, rigs and previews found on that revision. The master prompt remains in place outside Git. The last reported live revision is `2c054e29`. Confirm the actual VPS revision before rollout. Nothing was pushed or deployed.

## Review the build

Open [QuickCric](http://127.0.0.1:3617/), [the player showcase](http://127.0.0.1:3617/match/showcase?view=players) or [custom setup](http://127.0.0.1:3617/setup). Use TV for the opening flight and Player for the close-ups. Select Field for the overhead view. The production frontend has the public QuickCric service URLs baked in. The separate multiplayer probe used only loopback.

| Offline preview | Duration | What to inspect |
|---|---:|---|
| [Stadium opening](ground-opening.mp4) | 4.0 s | Wickets, stands and crowd as the camera descends |
| [Women’s yorker](women-yorker.mp4) | 8.3 s | Gaze, tied hair, delivery stride and low defence |
| [Cover drive](cover-drive.mp4) | 8.73 s | Front foot, bat path, outfield and batter reaction |

![Six frames from the three offline previews](launch-frames.jpg)

These clips sample the Babylon game scene with fictional casts. A CPU renderer approximates lighting, shadows, texture filtering and focus. It omits the score graphics and normal mapping. The two deliveries use excerpts of the existing synthetic English showcase mix. The opening uses the stands track. All three MP4 files decoded fully as 1024 × 576 H.264 at 30 fps with AAC audio. The video frame rate says nothing about live game performance. Compare with the [earlier stills](players-update.jpg), [first delivery](players.mp4) and [reactions](reactions.mp4).

## Changes integrated

- **Setup and cricket rules** in `f66cf16c`. Assign a captain, deputy and keeper for both teams. Older setups receive defaults. The keeper is excluded from bowling. Setup preserves valid choices and checks allocations. Chases stop on the winning run while boundaries count in full. Fielding limits change with the ODI phase. Free hits retain the selected field through intervening illegal balls. The Python engine also stops running at the winning run.
- **Players, movement and stadium** in `99c556e8`. Six fitted women’s profiles use separate moving eyes, brows and tied hair. Individual guard, taps, weight transfer, front and back foot choices, defence and follow-through use the delivery clock. Crowd flags, varied poses, a four-second opening shot and surface wear react to the recorded match. The batter and bowler GLBs were regenerated from the match code. See the [asset library](../../assets/cricket/README.md).
- **Match recovery** in `e80f5be7`. Check individual event logs, paired batters, bowling schedules, chase targets, cup fixtures and history cards. Recover from damaged indexes, retain older games on quota failure and store completed scorecards before account sync. The history page links to resumable play, available replays and older scorecards. This browser keeps up to eight replay records and ten local result cards. Clearing site data still removes local records.
- **Broadcast and audio** in `cd7a7501`. TV shows the ground, toss, conditions, opening pair and chase. The XI tab lists both batting orders and roles. The live strip, saves, scorecards, statistics and log advance together when the result is shown. The field tracker takes over on WebGL context loss. English prompts track the chase, Hindi and Punjabi calls use match context, and stale audio fades. The replacement recording studio remains available. Hindi and Punjabi voices depend on device support.
- **Release checks**. CI installs backend dependencies, tests both applications, type-checks and builds the frontend and checks local standalone delivery. The VPS guide includes rollback steps that preserve the database and persistent volumes. The changed CI workflow has not run on GitHub.

## Local verification

| Check | Result |
|---|---|
| Frontend on Node 20.20.2 | 134 tests passed, up from 98. TypeScript passed with incremental compilation disabled. |
| Python engine | 35 tests passed, up from 29. One Starlette multipart deprecation warning. |
| Production build | Next.js 14.2.3 compiled and generated 29 static pages with the VPS public URLs. Browserslist warned about stale compatibility data. The container image itself was not built. |
| [Local HTTP probe](check_preview.py) | 17 pages, 122 resources including lazy chunks, icons, portraits and partial audio, and 3 guest APIs passed. Bundled data returned 11 requested players and 6 stadiums. |
| [Two-client multiplayer probe](check_room.py) | On the final local run both clients agreed on 62 deliveries and the result, then 64 deliveries and the rematch result. No public room was created. |
| Playback and recovery | T5, T10, T20 and ODI, all-out cases, toss and setup, score reconciliation, replay seeking, announced-score reloads, damaged records, storage failure, and mocked account upload races passed. |
| Babylon NullEngine | Projected both wickets during the opening. Checked contact and replay positions. Sampled one pose per delivery for a 241-delivery mixed-team T20 twice. Mesh, geometry, texture, material and transform counts matched after each pass. The observer disconnected and the scene was disposed. |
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
3. Verify account history and retry with an actual MySQL-backed account, and test Caddy routing for multiplayer and simulation services. Get explicit approval before pushing or deploying. Repeat live checks after an authorized rollout.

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
PORT=3617 HOSTNAME=127.0.0.1 node .next/standalone/server.js
```

With the preview running, use `python3 docs/quickcric-audit/check_preview.py` from the root. For the separate multiplayer check start `python3 -m uvicorn multiplayer.server:app --host 127.0.0.1 --port 8001 --ws websockets` from `sim-engine`, then run `python3 docs/quickcric-audit/check_room.py` from the root.

## Assets and rollout

The new work uses existing assets and original geometry. Keep the [asset credits](../../frontend/public/arena/credits.txt). The [MakeHuman license](https://static.makehumancommunity.org/about/license.html) and [MPFB commercial-use guidance](https://static.makehumancommunity.org/mpfb/faq/can_i_sell_models.html) distinguish the CC0 core graphics from software and third-party uploads. Check each additional asset separately.

Follow the [VPS runbook](../../DEPLOY-VPS.md). No database migration, reseed or credential change is required. Tag the currently running application images before rollout. If the checks fail, restore the tagged application images without deleting data or volumes.
