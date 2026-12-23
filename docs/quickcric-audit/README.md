# QuickCric · Gameplay and reliability review

> This document records the pre-change audit. See the [implementation and verification report](delivery.md) for the revised simulation results, broadcast features, test commands and remaining limitations.

**22 December 2026** · [quickcric.online](https://quickcric.online) · Local revision `d8bc63c5`

**Make captaining a team worth the player's time.** A player can spend ten setup steps planning an attack, see a different bowler take the new ball, and lose all ten wickets before the death overs. Fix the match engine and the path to the first ball together. Then build a short, replayable captaincy challenge around the improved simulation.

## How far the simulation is from real T20 cricket

I ran every ordered pairing of the built-in franchise XIs within their respective leagues, across all six pitch types and six time or weather choices in setup. The comparison uses first innings only, so a successful chase cannot shorten the innings.

| First innings | Sample | Mean runs | Mean wickets | Median legal balls | All out |
|---|---:|---:|---:|---:|---:|
| QuickCric IPL | 3,240 | 94.7 | 9.93 | 65 | 96.9% |
| IPL 2023–2026 | 281 | 190.3 | 6.32 | 120 | 7.8% |
| QuickCric WPL | 720 | 87.2 | 9.92 | 66 | 96.7% |
| WPL 2023–2026 | 88 | 160.6 | 6.81 | 120 | 14.8% |

**3,837 of 3,960 simulated innings ended all out (96.9%)**, compared with 35 of 369 historical innings (9.5%). Even the flat pitch produced 598 all-outs in 660 innings. Only 133 of the 3,960 simulated sides faced ball 120. A captain who saves their best bowler for over 20 rarely gets to use that plan.

Historical figures are my calculations from [Cricsheet IPL and WPL JSON](https://cricsheet.org/downloads/), available under the [Open Data Commons Attribution License](https://cricsheet.org/licensing/). I excluded no-results, adjusted results and innings that ended short of both 120 legal balls and ten wickets. The simulation weights each setup combination equally and uses the app's bundled XIs. Real seasons have different squads and condition mixes. This comparison measures model calibration. The frequency in live user matches is unknown.

**Where to tune first.** In the IPL sample, wickets per 100 deliveries were 14.6 in the simulation and 5.0 in the historical data. One-run deliveries made up 27.3% versus 42.3%. The model needs longer partnerships and more strike rotation. Simply increasing boundary frequency would leave innings too short. Across both simulated leagues there were zero wides or no-balls in 269,310 deliveries, compared with 1,986 in 46,033 historical deliveries.

## Fix these first

### 1. Restore public data services

**Live HTTP checks.** [Players](https://quickcric.online/api/players?limit=50) returned HTTP 500 for limits of 50, 80 and 500. [Stadiums](https://quickcric.online/api/stadiums) failed three times. The [batting leaderboard](https://quickcric.online/api/leaderboard?type=batters&limit=10) also returned 500. [Simulation health](https://quickcric.online/sim/health) returned 200 twice. The team picker uses bundled squads and the stadium selector has six fallback venues. Fantasy can show an empty list and Analytics can switch to demo data.

Inspect the frontend's `[api]` logs and verify the shared MySQL connection, mounted socket, tables and leaderboard views. The HTTP errors alone cannot establish the cause. Add a separate database readiness check and visible retry states. Test sign-in and history with a test account once the data path is healthy.

**Pass when** all three queries return valid data after a clean deployment and a database interruption produces a clear error or labelled offline state.

### 2. Make setup choices binding

**Local API test.** I compared the T20 auto-allocation and bowling-order defaults with the first ball returned by the server. **10 of 15** opening bowlers differed. Mumbai's default was Jasprit Bumrah, but Hardik Pandya bowled. The [match request](../../frontend/src/app/match/%5BmatchId%5D/page.tsx#L139) sends the original teams. The [server](../../sim-engine/server.py#L63) has no fields for the edited batting orders, bowling allocations or bowling sequences. The browser fallback uses the edited orders and allocations.

Send player IDs for ordered XIs and an explicit, editable over schedule. Validate the schedule before the toss. Rebuild affected selections when a player is replaced. Preserve the plan with the match so a player can compare it with the actual scorecard.

**Pass when** swapping openers and changing the first bowler works for either toss outcome, every scheduled over respects the quota, and no player bowls consecutive overs. I found consecutive overs in 369 of 2,200 T20 innings in a separate neutral-pitch run, including Piyush Chawla bowling overs five and six. Check [bowler selection](../../sim-engine/simulator.py#L287) against [MCC Law 17.6](https://www.lords.org/getmedia/a4ef9f77-2a25-4f5b-a286-4601f08e6334/Laws-of-Cricket-2017-Code-4th-Edition-%282026%29_5.pdf#page=26).

### 3. Correct scoring across the engine, display and fallback

| Reproduced locally | Expected behaviour |
|---|---|
| At 80 after 60 balls chasing 181 in a T20, the [live store](../../frontend/src/lib/store.ts#L171) calculated 0.59 required per over. | 101 off 60 means **10.10**. Use remaining legal balls and clear the rate when the match ends. |
| A one-ball chase for one run produced 20 entries in the engine's over summary and 4.1 overs for the opening bowler. | End the outer loop at victory. One ball means 0.1 overs, economy 6.00 and no maiden. Derive figures from legal balls. |
| Team B batted first and won 212/10 to 124/10. The [result payload](../../sim-engine/simulator.py#L743) assigned 212/10 to Team A. | Map runs, wickets and overs by batting team ID. The result UI separately builds cards from ball events, so the payload bug may be hidden. |
| At 150 apiece the [browser fallback](../../frontend/src/lib/localSim.ts#L147) awarded the first batting side victory by zero runs. Multiplayer maps a non-A winner to B. | Use a common tie state across match, history, voice and multiplayer. Offer a Super Over when the selected competition calls for it. |

**Pass when** every innings reconciles across ball log, team total, batting card, bowling figures, result and saved replay. Include a last-ball tie, winning wide, run-out, partial over and both toss orders in automated tests.

### 4. Calibrate each format and use one match model

In a separate run of 1,100 full matches per format on a neutral afternoon, the median first innings lasted **73 balls in both T20 and ODI**. All 1,100 ODI sides batting first were all out. The [model](../../sim-engine/simulator.py#L465) compounds wicket multipliers and uses the same over-phase cutoffs in every format. The browser fallback uses fixed probabilities. In 1,000 Mumbai batting innings against Chennai per engine, the server averaged 139.9 on a neutral afternoon and the fallback averaged 246.4.

- Fit separate phase and wicket probabilities by format and competition. Test early collapses, partnerships, scoring rates, extras and the lower and upper tails of totals on held-out seasons.
- Implement wides, no-balls, free hits, byes and leg-byes with separate team, batter and bowler accounting. Make interruptions and revised targets explicit before advertising rain rules.
- Use a single versioned simulation model for normal play, tournament fixtures and competition results. Label simplified offline play clearly and exclude it from ranked results until it has equivalent rules.
- As a first proposed acceptance target, get mean first-innings runs within 10% and all-out frequency within five percentage points of each league's held-out benchmark. Check phase distributions before tightening those limits.

### 5. Keep a match intact through refresh and disconnection

**Local test.** Starting the same match ID twice with unchanged inputs returned first-innings totals of 184 and 95. [Match initialization](../../frontend/src/app/match/%5BmatchId%5D/page.tsx#L122) posts a new start on mount. Setup persists within the tab, but the server replaces the match and the client has no socket recovery path. A JSON error response can also be treated as a successful start.

Make repeat starts return the existing game. Store a match ID, seed, model version, choices, event sequence and last viewed delivery. Validate HTTP responses and show reconnect, retry or resume. Distinguish **Resume** from **Play again**.

**Pass when** refreshing mid-over, losing the socket at the innings break and backgrounding the app all resume with the same score, without duplicate commentary or a changed result.

## What would make QuickCric distinctive

**Build a playable final over first.** Put **Defend 12 off 6** beside **Build your match**. Let guests choose a bowler, set a field and pick a plan for the next delivery. A wide yorker with deep point should carry a different risk from a bouncer with fine leg up. Show the trade-off before the ball and explain the result afterward. Offer a replay from the same situation with a different decision, then let a friend attempt the same challenge.

| Priority | Improvement | What the player should experience |
|---|---|---|
| Next | **Quick Play and Custom Match** | Choose a preset IPL or WPL rivalry and start as a guest. Keep the detailed ten-step wizard for custom games. Offer sign-in to sync results. Today, a signed-out match URL redirects to login after the toss. |
| Next | **Live captaincy** | Set batting intent, promote a hitter, hold back a quick for the death, and adjust line, length and field at over breaks. Let Auto handle routine overs. The current engine precomputes whole innings, so generate only up to the next decision point or recompute future events from a checkpoint. |
| Next | **Pacing and accessibility** | Add 2×, 4×, highlights, skip to next wicket and replay last ball alongside pause and skip innings. Keep the chase equation visible. Give setup cards keyboard controls, label the reorder arrows and enlarge the 24–34 px controls for touch. |
| Next | **Broadcast accuracy** | Use one event to drive delivery, bounce, bat contact, fielder, dismissal, score and commentary. In Mumbai vs Chennai, seed 20261222, ball 0.6 was recorded as stumped but called bowled. The [3D scene](../../frontend/src/components/match/MatchEngine3D.tsx#L180) creates 11 fielders plus a bowler and one batter. Show a non-striker, keeper, nine other fielders and bowler, with running, catches and throws. Scatter the stumps only when appropriate. |
| Next | **Mobile performance** | Offer a lightweight 2D field with the same controls and a switch to 3D. Preload 3D during the toss where bandwidth allows. The local Babylon chunk measured 4.21 MB raw and 0.95 MB gzipped. Measure frame time on actual phones and adapt shadows and resolution during play. |
| Next | **Player identity and conditions** | Show the stats source, season and confidence. Separate estimated attributes from measured ones. The bundled data has 200 IDs and 197 distinct names, with generated form and matchup ratings. Use a stable player ID across squads and store stats by format. Show why a spinner or swing bowler suits this pitch. |
| Later | **Explain the result** | Open with three turning points, a real wagon wheel and a rematch button. Use the recorded events in history, analytics and shared replays. [Analytics](../../frontend/src/app/analytics/page.tsx#L181) generates random shot positions and can fall back to demo matches. The result page writes to `match_history`, while the dashboard reads `matches`. |
| Later | **Competition and retention** | Rotate daily chases and defending challenges. Let friends compare results under identical starting conditions. Build a season with qualification, net run rate and squad progression once [tournament results](../../frontend/src/app/tournament/page.tsx#L65) use the real engine. The current winner is a coin flip. |

**Why player differentiation needs work.** I ran Mumbai vs Chennai with 100 fixed seeds, varying one input at a time. Changing the venue name, raw batting strike rate or bowling economy left the outcome sequence unchanged for every seed. Changing the pitch from neutral to spin changed 99 of 100. Batting style was held fixed, since the roster builder already derives style from strike-rate bands. Make venue dimensions, pace/spin matchups and phase-specific skill affect the relevant deliveries. Show the statistical effect over many matches.

### Multiplayer and sharing

- Both local multiplayer clients received the same events in the wrong order. The sequence was `17.6 → innings break → 18.1 of innings one → 0.1 of innings two`. [Send the final delivery before the break](../../sim-engine/multiplayer/server.py#L367). Test reconnects and rematch votes on both clients.
- The [lobby](../../frontend/src/app/multiplayer/page.tsx#L106) sends sample XIs. A guest-shaped room creation request returned 422 locally because identity fields were absent. Show a guest-name field or require sign-in before room creation. Let each captain submit their own XI, implement a fair toss and return useful errors for invalid codes.
- Fix the public [sitemap](https://quickcric.online/sitemap.xml). All 11 entries pointed at `cricketverse.app` during testing. The homepage preview image URL also used that domain. Generate links from the QuickCric origin, add a match-specific scorecard preview and test opening a shared replay in a fresh session.

## Release checks and measurement

| Stage | Suggested release criteria |
|---|---|
| Reliability | Public data calls return valid payloads. Every seeded rules fixture passes, including both toss orders and interrupted sessions. Both clients see exactly one innings break and one final result. |
| Cricket quality | Run the benchmark by competition on every model change. Track phase scoring, wickets, dots, boundaries and extras. Compare predicted win chances with actual outcomes and show a final 0% or 100% once decided. |
| First experience | Aim for a median under 30 seconds from tapping Quick Play to first delivery and sustained 30 fps on a selected mid-range Android device. Verify portrait layout, keyboard play, screen reader controls, audio interruptions and background recovery on Android and iOS. |
| Replay value | Track setup completion by step, first-ball success, matches completed, immediate rematches, challenge shares that lead to play, and return rates after one and seven days. Compare Quick Play with custom matches separately. |

The time and frame-rate numbers are proposed product targets. No device measurements or production engagement data were available.

## What was tested

- **Production, read-only.** The homepage, eight setup routes, login, multiplayer, fantasy, tournament, analytics, manifest and service worker returned HTTP 200. A guest match request returned HTTP 307 to login. Page responses establish reachability only.
- **Local.** All 24 existing pytest tests passed, and the Next.js production build passed in a temporary copy. I ran 4,400 two-innings simulations across T5, T10, T20 and ODI, plus the 3,960-innings condition benchmark. I tested the live state store, fallback results, local FastAPI match streams for all four formats, and a two-client multiplayer stream.
- **Limits.** No interactive browser was connected. I did not create a production account, complete a signed-in live match, inspect production logs, run payments or measure visual quality, touch response, FPS or audio on devices. The local revision may differ from production.

### Repeat the T20 comparison

[benchmark.py](benchmark.py) reads the frontend's franchise XIs and runs the Python engine locally. It needs Python 3.9+, Node.js and the frontend's TypeScript dependency. From the repository root, install dependencies with `npm ci --prefix frontend` if needed, then run `python3 docs/quickcric-audit/benchmark.py`.

For the historical columns, put the [IPL archive](https://cricsheet.org/downloads/ipl_json.zip) and [WPL archive](https://cricsheet.org/downloads/wpl_json.zip) in one folder, keeping their original filenames. Run `python3 docs/quickcric-audit/benchmark.py --reference /path/to/folder`. The script reads both ZIPs locally. It makes no network requests and writes no match data.

To compare the speed of successful chases, run `python3 docs/quickcric-audit/compare_chases.py /path/to/folder`. Both engines play each historical target using the current XIs for the same franchises across six pitches and six times or weather settings. The [launch log](launch-progress.md#replaying-historical-targets) explains the scoring and limitations.

Run `python3 docs/quickcric-audit/compare_xis.py /path/to/folder` to compare current squads with [reconstructed chase XIs](launch-progress.md#candidate-chase-comparison) on identical fixtures and seeds. The script estimates rates from earlier league games and uses the recorded chase batting order. Two controls vary the bowling plan and the player rates separately. It leaves the game and its player data unchanged. Run `python3 -B -m unittest discover -s docs/quickcric-audit -p 'test_chase*.py'` for all 16 checks without downloading match data.
