# QuickCric broadcast build

The [live showcase](https://quickcric.online/match/showcase?view=players) follows the [original audit](README.md). QuickCric deployed the frontend, simulator and multiplayer services from commit `2c054e29` on 22 December 2026.

Start with the [playable final over](pilot-results.md) for the latest cameras, tracking, animated crowd and local commentary studio.

## Try a match

On the home page choose **Play match**, then **Play live** to start automatic play and enable sound. The default is Mumbai batting first against Chennai in a five-over night game at Wankhede. **Match settings** switches sides, league, venue and match length. **Custom match** retains the full team, bowling, batting and toss setup.

* Use **Tactics** to change the batting intent, delivery and field. Pick a bowler before the first delivery of an over. The app limits choices to rotations that can still fulfil the plan. A tactical change during a delivery takes effect on the next one.
* **TV** at 1× automatically cuts to a second angle for sixes and wickets during continuous play, except when play stops for the interval or result. Toggle **Auto replay** or skip the second angle. **Player** follows the bowler from the front through release, then cuts to the batter. Open `/match/showcase?view=players` to preview this camera in Full quality. **Side** follows from square of the wicket. **Field** uses the lightweight overhead tracker. Reduced-motion preferences select Field on entry.
* **Next ball**, **Over**, **Innings**, pause and playback speeds control the pace. **Start chase** opens the second innings. The **Stats** panel filters the wagon wheel by side, over or batter and replays that selection. Click a ball in the log to see it again. **Highlights** collects boundaries, wickets, batting milestones and the latest delivery.
* **Daily challenge** starts with 12 to win from six balls. The seed and fixture rotate at midnight in India. Retries use the same starting conditions. **Tournament** supports a league, knockout or two groups with finals. League ties share points. A tied knockout creates a replay fixture.
* A browser keeps the most recent eight match simulations, including paused matches and their replays. Completed two-innings games also use the existing scorecard history. A shared link alone cannot move the event data to another device. Browser storage restrictions can prevent saving.

## Implementation plan and result

| Stage | Changes | Checks |
|---|---|---|
| Match rules | Count legal balls independently of events. Keep free hits across wides. Track byes, leg byes, no-balls, strike changes, run-outs, required rates, bowling limits, toss order and ties. | Deterministic rule cases, both toss orders, full score reconciliation across T5, T10, T20 and ODI |
| Entry and setup | Allow guest play. Carry custom lineups, order, allocations, ground and toss into play. Add daily chases and local resume. | Guest routes, squad coverage, resume from the saved random seed |
| Broadcast | Drive the score, ball trajectory, reaction, audio, scoreboard and replay from the same event. Add changing angles, umpire signals, running, shot distances, score strips and cutaways. | Mounted React controls, camera and mesh checks with the Babylon null engine, MP3 decoding |
| Competition | Store cup progress, calculate standings and net run rate, resume a partially played fixture, and order multiplayer messages around the innings break. | League, groups and knockout tests, two local WebSocket clients, immediate rematch |
| Reliability | Serve bundled squads and stadiums on database failure. Return an explicit service error for unavailable rankings. Keep account data out of the static cache. | Production build, localhost route checks, partial audio requests |

Solo and cup fixtures use [the TypeScript implementation](../../frontend/src/game/engine.ts) so tactics can be applied before every ball. The [Python simulator](../../sim-engine/simulator.py) supplies the server and multiplayer game. Each implementation has its own probability model and random stream. A seed is reproducible within the local match engine. Cross-engine event parity is not guaranteed.

## T20 calibration

The simulations cover all ordered within-league pairings of the bundled first XIs, six pitch choices and six weather or time choices. Each combination contributes one first innings. The reference uses completed, unadjusted first innings from the [Cricsheet IPL and WPL downloads](https://cricsheet.org/downloads/) for 2023–2026, under the [Open Data Commons Attribution License](https://cricsheet.org/licensing/). The audit documents the filters.

| Sample | Innings | Mean runs | Mean wickets | All out |
|---|---:|---:|---:|---:|
| Original Python IPL | 3,240 | 94.7 | 9.93 | 96.9% |
| Updated Python IPL | 3,240 | 190.75 | 6.26 | 8.67% |
| Browser IPL | 3,240 | 190.01 | 6.38 | 9.94% |
| Historical IPL | 281 | 190.3 | 6.32 | 7.8% |
| Original Python WPL | 720 | 87.2 | 9.92 | 96.7% |
| Updated Python WPL | 720 | 164.56 | 6.27 | 9.58% |
| Browser WPL | 720 | 164.67 | 6.35 | 9.86% |
| Historical WPL | 88 | 160.6 | 6.81 | 14.8% |

Overall, the Python model recorded 350 all-outs out of 3,960, the browser recorded 393 out of 3,960 and the historical sample had 35 out of 369. The Python model reached a median of 120 legal balls and produced 19,721 wides or no-balls in 490,633 events. The browser model produced 19,757 in 490,083 events.

This is a calibration check using the same historical aggregates that guided tuning. It does not establish predictive accuracy. WPL wicket rates, venue effects, chases, individual form, non-T20 formats and extreme tactics warrant independent testing. Extras and dismissals are simplified. The simulator does not cover all multi-run extras, rain adjustments, reviews or every dismissal combination.

## Sound and picture

[Listen to the 55-second pilot mix](../../frontend/public/arena/final-over.mp3). The matches now use [cricket ambience by OroborosNZ](https://freesound.org/people/OroborosNZ/sounds/141250/). See the [production credits](../../frontend/public/arena/credits.txt) for all sources, including the football crowd in the earlier ten-second sample. The two default English commentators are synthetic Kokoro voices, bm_george and bf_emma. Player pronunciations may vary. Hindi and Punjabi depend on speech synthesis installed on the device.

The 606 English clips include 12 pilot cues, 224 standard calls, 200 batter introductions, 128 bowling introductions, 36 final-over equations and six last-ball equations. The [generation script](../../scripts/generate_commentary.py) uses [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx), its v1 model and voice files, and ffmpeg. Clips are served on demand and require no runtime speech service for English.

The [six artwork briefs and paths](artwork.md) describe the built-in ImageGen stills. The moving players use fictional 3D models, sampled running motion and procedural cricket actions. Animated lower rows supplement the stadium panorama on compatible devices. The stadium is a common model across venues. The [production brief](broadcast-pilot.md) covers the remaining character, motion and recording work.

## Verification

With the frontend dependencies installed and the Python simulator environment active, run the following from the repository root.

```sh
(cd frontend && npm test)
(cd frontend && node_modules/.bin/tsc --noEmit --incremental false)
(cd frontend && npm run benchmark)
(cd frontend && npm run build)
(cd sim-engine && pytest -q)
python3 docs/quickcric-audit/benchmark.py
```

For the reference comparison, pass `--reference` followed by a directory containing `ipl_json.zip` and `wpl_json.zip`. For the optional two-client test, use separate terminals for the room server and the check.

```sh
(cd sim-engine && uvicorn multiplayer.server:app --host 127.0.0.1 --port 8001)
python3 docs/quickcric-audit/check_room.py
```

* All 77 frontend tests and 29 Python tests passed after the [player asset update](../../assets/cricket/README.md). Type checking and the production build completed. Python reported a pending multipart import deprecation and the build reported an outdated Browserslist database.
* The local room test verified both sides received the same 56 deliveries in one match and 62 in its rematch, with the correct break, target and final totals. Match lengths vary across runs. Multiplayer retains the separate scoreboard and chat view with preset XIs and host batting first.
* Local HTTP checks returned 200 for the home page, setup, guest match route, studio, tournament, multiplayer, match history, player and stadium APIs, and sample assets. An audio range request returned 206. All 464 calls and eight stadium tracks and mixes decoded in ffmpeg.
* MySQL was unavailable. The local leaderboard returned 503. Signed-in syncing, rankings and live production services need a configured test environment.
* No browser was connected for visual or listening tests. The React tests use simulated browser APIs and the renderer checks use Babylon's null engine. Check real WebGL lighting and frame rate, small screens, full screen, audio activation, balance, pronunciation and mobile resume before release. Test the production WebSocket proxy and a real pair of devices as well.
