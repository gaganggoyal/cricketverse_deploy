# QuickCric final-over pilot

The [live showcase](https://quickcric.online/match/showcase?view=players) includes a scripted six-ball broadcast, three possible finishes and a handoff to the live simulator. The fictional players use real-time 3D animation and remain visibly computer-generated in close-ups. The match uses captured running motion and real stadium sound alongside animated cricket actions and synthetic commentary. No paid capture or external recording session has taken place.

[Watch the first delivery](players.mp4) to compare the batter at guard, the bowler's approach, the release and the defensive stroke in the local build. This offline render uses the Player camera, Full quality meshes, animated spectators in the lower stands and the opening audio mix. It approximates lighting, shadows, depth of field and texture filtering. It omits the interface and normal mapping. It cannot establish browser frame rate or final WebGL appearance.

The [player studies](../../assets/cricket/players.jpg) show separate Blender renders of [the two exported players](../../assets/cricket/README.md). They use Full quality face maps, including normal maps, and studio lighting.

## Local preview

[See six frames from the updated match](players-update.jpg). The Player camera shows the batter taking guard, the bowler approaching the crease, a wicket celebration, the winning salute, contact and a second run-up. These are offline renders of the game geometry, including the lower crowd tiers. The renderer approximates lighting and depth of field and omits normal mapping and the score overlay. Browser frame rate and WebGL appearance still need a device check.

The opening shot uses the selected players. Shirt numbers, body proportions, sleeve treatments and facial details follow the athlete when the strike changes. The six detailed men's faces share a set of fictional profiles. Other players and the crowd use lighter models. Full quality softens the stands in close-ups on compatible WebGL 2 devices. Focus returns to the field before release.

### Set up and captain a match

1. Open **Custom match** from Home. Choose T5, T10, T20 or ODI, then set the venue, pitch and playing conditions.
2. Load a fixture or select two XIs. Use **Custom XI** to substitute players and rename a team. The shirt previews show the colours that will be used in both innings. The second team changes colours when the shirts are too similar.
3. Choose **Auto-fill & review** or pick captains, batting orders, allocations and bowling orders manually. Expand each bowling schedule in Review to see the planned spells. Pick an opening camera and optionally pause at the end of each over. Reduced motion opens on Field.
4. Call the toss for the first side. The winning captain chooses whether to bat or bowl. Select **Start match**, then **Play live** or **Next ball**.
5. Open **Tactics** for the field, the striker's recent scoring shots and estimated chances from the simulation. These estimates cover selected outcomes and do not need to sum to 100%. Change bowlers before an over starts. Changes to intent, field and length during a delivery apply to the next ball.

### Player reactions

[Preview the wicket and winning six](reactions.mp4). This offline render pairs the new Player camera shots with two synthetic calls and stadium audio. It uses the same rendering approximations as the first delivery. The two shots are edited together for review.

In **Player**, pause a replay of the fourth or sixth delivery in Take 1 and choose **Reaction**. Jump back to **Wicket** or **Rope** to check the timing against the decision. The bowler turns and clenches a fist after the wicket. The batter raises the bat for a winning boundary or a boundary that brings up fifty or a hundred. An ordinary boundary gets a nod. Run-outs stay with the crease camera.

## Watch and play

For a close-up, open **/match/showcase?view=players** and press **Watch over**. The preview opens in **Full** with the **Player** camera. It stays in front of the bowler through release and cuts to the batter for the stroke. Reduced motion still starts on **Field**. You can change cameras at any time, including during a paused replay.

1. Open **The final over** from Home or visit **/match/showcase**. At 1×, choose **TV** and **Watch over** for the directed version with replays. **Next ball** advances one delivery. Reduced motion opens the overhead Field view.
2. Choose a take before starting or after pausing between deliveries. All versions reach 6/1 with six needed off the last ball. Take 1 ends with a winning six, Take 2 with a catch inside the rope and Take 3 with a boundary save for two. The final scores are 12/1, 6/2 and 8/1.
3. Choose **Take control** before play or while paused. This creates a new local game using the displayed score, batter on strike, bowler and remaining balls. A delivery still in flight starts again under simulation. Once its score appears it counts. **Tactics** controls batting intent, bowling length and field placement. The captain makes strategic decisions. Shot execution is simulated. After the result, **Play your chase** starts from 12 off six.
4. In **Stats**, filter by over or batter. Choose a delivery in **Ball tracking** to inspect the bounce, release speed, flight time and height at the batter. The overhead and side drawings exaggerate lateral and vertical scale. These are simulated paths. They cannot independently verify an umpiring decision.
5. Replay a selected delivery and pause to scrub or jump to **Release**, **Bounce**, **At batter** or the decision. For example, **Catch** jumps to the two-handed take and **Rope** to a boundary crossing. The −1f and +1f buttons move 1/60 second on the original match clock. Try Side, Stumps or Aerial for another view. Replay uses the original event and cannot add runs.
6. Open **Picture, sound & performance** below the ground name. Adjust the commentary and stadium levels separately. The speaker button mutes both. **Auto** chooses a crowd size when the stadium loads. **Compact** limits pixel density to 1× and omits individual hair locks. **Full** allows up to 2×, adds facial surface detail and increases hair density. Pause before changing quality.

For a device check, choose a 3D camera and quality, then reset the meter before **Watch over**. Record the resolution, fan count, average frame rate, sample duration and intervals over 50 ms when the result appears. The meter measures time between active draws. It excludes pauses, camera switches, seeking and gaps between clips. Resizing starts a fresh sample. These numbers measure application timing on the device, with no guarantee that the display presented every frame. The overhead Field view is available when WebGL fails or the user prefers a simpler display.

## Picture and sound

| Element | Included | Remaining work |
|---|---|---|
| Players | Six [CC0 male head models](../../assets/cricket/README.md) move with the batters, bowler and keeper in men’s matches. The [MakeHuman base mesh](https://github.com/makehumancommunity/makehuman/blob/master/makehuman/data/3dobjs/base.obj) and [system assets](https://download.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) supply the remaining heads, clothing topology, six face maps and short hair. Jawlines, eyebrows, beard length and complexion vary. A continuous kit bends with the joints and carries the player's name and number. Collars, helmet grilles, gloves, pads and spiked shoes have their own geometry. | More individual scanned or sculpted characters, skin and fabric shading, and facial performances during reactions |
| Movement | A sampled [CMU 09_01 run](https://github.com/una-dinosauria/cmu-mocap/blob/master/data/009/09_01.bvh) drives running joints. Code controls the front-foot plant, release, bat swing, grounded bat, pickup, overarm return, keeper, bails, umpire signals and a two-handed lunge at the rope. No-balls use an overstep. | Cricket-specific performer capture, independent bat tracking, left-handed actions, dives and more varied celebrations |
| Direction | TV opens on the batter taking guard and follows the bowler from the front before cutting to the end-on view for release. Later cuts follow the ball, runners, pickup, throw, crease, catch, signal and crowd. Slow replay changes pace around contact and the decision. The overhead view draws the return separately. | Review transitions, physical timing, camera obstructions and small-screen readability in motion |
| Stadium | On supported hardware, 1,296 or 3,312 lower-tier fans follow lofted shots, clap, raise boundary cards or react to a dismissal. Seat, team, timing and pose vary. Four instanced body meshes share the scene with the terraces and a sign mesh when needed. The upper tiers remain still. | Close-up spectator characters, more poses and measured device performance |
| Sound | Two synthetic English voices with 464 replaceable calls, [real cricket ambience by OroborosNZ](https://freesound.org/people/OroborosNZ/sounds/141250/), synthesized bounces and impacts, and a separate roar for decisive plays. Automatic replays omit the second roar and voice call. | Professional caller and analyst recordings, pronunciation review, real bat, glove and wicket recordings, and a listening test across devices |

The [production credits](../../frontend/public/arena/credits.txt) and [artwork notes](artwork.md) identify the sources. The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

## Recording a replacement

Open **/studio** and search by player, phrase, file name, group or speaker. Choose any of the 464 English calls and listen to the reference. Press **Record** to request microphone access, or import a browser-decodable audio file up to 5 MB. Recording stops manually, when the page hides, or after five seconds. Preview the take and check the cue limit. Choose **Use in showcase** or **Use in matches** to save it in IndexedDB, then reopen the match with English selected. Download individual takes to keep a backup. Removing an override restores the bundled reference. Clearing site data removes local recordings. The public preview mixes stay unchanged.

For a pack, choose **Download cue sheet** and use the requested file names. **Import batch** checks names, duplicates, size, silence, decoding and duration. Review skipped files and the replacement count before selecting **Save accepted takes**. The accepted files save together in one transaction. The match preloads the opening cue and reads later recordings on demand. A missing or delayed file falls back to its bundled line. Local recordings remain in that browser and origin.

For an external voice session, use the [cue sheet](commentary-session.csv) and [production brief](broadcast-pilot.md). The first twelve lines form the pilot. Record separate clean 48 kHz, 24-bit WAV files for the caller and analyst. Check consent and applicable usage rights before publishing. The named files can be processed in batches. The output directory must be new so the tool cannot overwrite approved takes.

From the repository root with frontend dependencies installed, Python 3, ffmpeg and ffprobe available, run the following commands as needed.

```sh
python3 scripts/generate_commentary.py --sheet docs/quickcric-audit/commentary-session.csv
python3 scripts/generate_commentary.py --takes path/to/wav path/to/new-review-folder
python3 scripts/mix_preview.py win
python3 scripts/mix_preview.py catch /tmp/quickcric-catch.mp3
python3 scripts/mix_preview.py saved /tmp/quickcric-saved.mp3
```

The mastering step checks filenames and durations, filters and levels each take, then creates mono MP3s. It leaves the bundled audio untouched. After review, approved replacements can use the matching filenames in `frontend/public/commentary`. Update voice credits and reference labels when publishing a human pack. The preview script reads the bundled audio and the game's delivery clock. It omits automatic replays. Listen to the [winning six](../../frontend/public/arena/final-over.mp3), [boundary catch](../../frontend/public/arena/final-over-catch.mp3) and [boundary save](../../frontend/public/arena/final-over-saved.mp3).

The app ships with the prepared player data. To rebuild the run cycle, install NumPy and run `python3 scripts/prepare_players.py path/to/09_01.bvh`. For the six close-up heads, follow the [Blender export instructions](../../assets/cricket/README.md). To rebuild the other heads, clothing, hair and cropped textures, install `cwebp` and put the credited `base.obj` alongside the extracted system pack's `skins/` and `hair/` directories. Run `python3 scripts/prepare_kit.py path/to/that-directory` from the repository root.

## Verification

* All 98 frontend tests passed on the local build. The setup tests cover manual and preset teams, keyboard selection, kit clashes, both toss results and two innings in every format. Match tests cover tactics, pausing after an over, the reaction camera, bat grip, face position, replay controls and unscripted winning boundaries. The suite also covers three complete TV takes with automatic replays and call order, ten unscripted chases, pause and handoff before and after scoring, the delivery stride for pace and spin, bat contact, keeper takes, the boundary catch, returns, crowd movements, replay seeking, frame measurements, audio levels and local recordings. Microphone, storage, audio and browser APIs were simulated. Scene tests used Babylon's NullEngine.
* Player tests check the change of ends, kit deformation and rewind, skin weights, wrist taper, pad rotation, bat fit, close-up helmet clearance and blink reversal, face maps, hair, seam grip, foot placement, shoulder-to-wrist reach, arm clearance around the head and moving shadows. Additional checks keep the bowling arm segments at their assigned lengths, test the sleeve through an overhead lift and check the uniform stays visible after rewinding. The two GLBs passed Khronos validation and Blender reimport checks across 572 frames.
* Camera tests project the ball into a 16∶9 viewport for the pilot deliveries plus a stumping and a run-out. At release, bounce, contact and the tested decisions, it cleared the reserved score-strip area in all five 3D views. Player also passed at 101 points from release to contact on each sampled delivery, including a wide. This checks positions only. Lighting, occlusion and smoothness require a display.
* 29 Python tests passed. TypeScript, the production build and whitespace checks passed. The existing multipart deprecation and Browserslist warnings remain. The local preview uses the standalone server with public assets and static chunks copied into its build directory.
* All eight setup pages, the local Player preview, stadium data and sampled player and stadium assets responded successfully on the local production build. The 8.3-second offline clip decoded successfully with 249 video frames at 1024 × 576 and an AAC audio track.
* The reaction preview decoded successfully with 134 frames at 1024 × 576, 24 fps and AAC audio. The rendered poses include a change of camera after each decision. The clip's frame rate is independent of browser performance.
* The benchmark ran 3,960 first innings. The IPL sample averaged 190.0 runs with 322 of 3,240 all out. The WPL sample averaged 164.7 with 71 of 720 all out. See the [calibration notes](delivery.md) for limitations.
* Home, setup, match, history, tournament, multiplayer, studio, the fallback player and venue APIs and sampled assets returned HTTP 200 locally. A 5,000-byte audio request returned HTTP 206. All 472 MP3 files decoded successfully. The three mixes peaked at −1.4 dBFS in ffmpeg. The cue sheet matched every bundled filename. The mastering test round-tripped one synthetic call through a temporary WAV.
* The 22 December deployment of `2c054e29` passed live HTTP checks for seven pages, the match JavaScript, player, stadium and leaderboard endpoints, simulator health, open rooms and all 18 portrait maps. A 4,096-byte range of the commentary mix returned HTTP 206. The public credits file matched the local copy.
* Browser discovery returned no available browser. Real WebGL appearance, frame rate, audio balance, player feedback, phone layouts, microphone permissions and physical devices still need review. The HTTP checks did not exercise sign-in or create any matches.

## Next production review

Use the [pilot brief](broadcast-pilot.md) to compare the same six deliveries across animation revisions. Have a batter and a bowler review foot placement, release and contact. Ask a keeper to review takes, then have a broadcast editor evaluate camera cuts, crowd levels and call timing. Measure a full over on an Android phone, an iPhone and a laptop before raising model or crowd detail.
