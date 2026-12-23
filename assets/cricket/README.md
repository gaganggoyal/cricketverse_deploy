# QuickCric 3D library

**Spent ₹0** through 23 December 2026. The match uses QuickCric’s moving bodies, fitted faces and separate equipment. The Blender files below are exports of those players. They stay outside the web download.

[Watch the first delivery](../../docs/quickcric-audit/players.mp4) · [See the new offline previews](../../docs/quickcric-audit/launch-progress.md) · [Check sources](SHA256SUMS)

## QuickCric players for Blender

![QuickCric batter and bowler in Blender](players.jpg)

| Player | Pieces | Joints | Triangles | Animation clips |
|---|---:|---:|---:|---|
| [Ari Sethi, batter](rig/batsman.glb) | 15 | 26 | 36,767 | Yorker, Drive, Six, Single |
| [Luca Fox, bowler](rig/bowler.glb) | 11 | 24 | 27,312 | Pace |

Import a file using **File → Import → glTF 2.0**. Select the QuickCric armature and choose a clip in the Action Editor. **Rest Position** shows the neutral A-pose. Use **Pose Position** for playback. In the batter file, the helmet shell, grille, gloves, shoes, pads, handle and blade are individually selectable. The right hand drives the bat. Removing the helmet exposes hair shaped to fit under the shell.

These are sampled match actions in player space. Both players run in place so the game can control travel. On each rig, eight extra bones adjust the clothing during a stride. In [Single](../../docs/quickcric-audit/first-stride.mp4), watch both hands stay on the bat through impact. The left glove then lets go and the right carries the bat to the opposite crease. See the [six frames](../../docs/quickcric-audit/first-stride.jpg) for the transition into the run.

Each upper arm measures 34 cm and the elbow to grip distance is 36 cm. The leading arm pulls down as the bowling arm straightens through release. The game handles cloth smoothing and changing ends.

In **Pace**, the bowler holds the seam between the index and middle fingers. The ball leaves the right hand at 3.07 seconds and travels relative to the moving bowler. The exported ball keeps its 39 mm radius throughout the clip. Scrub between frames 92 and 94 at 30 fps to see the fingers roll off the ball and open over 39 ms.

The GLBs use up to four joint weights per vertex, vertex colours, a uniform print, face colour and normal maps, and fitted hair geometry. Each head has a **Blink** shape key. The bowler’s right hand uses **Lift**, **Roll**, **Relax** and **Release** in sequence. When changing clips in Blender, select the matching action for the shape keys as well as the armature. The verification script switches these together. There are no individual finger bones, expression rig or professional cricket motion capture. The [credits](../../frontend/public/arena/credits.txt) cover the head, clothing and running sources.

To generate both GLBs from the current match code, install the offline tools in a temporary folder. Run from the repository root after installing the frontend dependencies. The exporter checks each file with the Khronos validator before writing it. The Blender check uses the timing data in each clip to measure finger clearance during release and the distance from the ball centre to the blade at impact. It also checks body movement, grip spacing and knee guards. Omit the final `-- "$tools/proof"` argument to skip rendering.

```sh
tools="$(mktemp -d)"
npm install --prefix "$tools" --ignore-scripts --no-audit --no-fund @gltf-transform/core@4.5.1 @napi-rs/canvas@1.2.1 gltf-validator@2.0.0-dev.3.10
(cd frontend && NODE_PATH="$tools/node_modules" node --import tsx ../scripts/export_cricketers.cjs)
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/verify_cricketers.py -- "$tools/proof"
```

## What is in the match

The six [Mint heads](https://mint.gg/free-3d-models/collection/male-heads/realistic) are available under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The supplier describes them as realistic models. We have no evidence they are human scans. They are used for fictional adult men.

![Blender renders of the six unmodified head models](heads.jpg)

| Source model in preview order | Original file | Game texture |
|---|---|---|
| [African](https://mint.gg/free-3d-models/african-man-head) | [GLB](heads/african-man-head.glb) | [2](../../frontend/public/arena/portrait-2.webp) |
| [Bearded](https://mint.gg/free-3d-models/bearded-man-head) | [GLB](heads/bearded-man-head.glb) | [0](../../frontend/public/arena/portrait-0.webp) |
| [European](https://mint.gg/free-3d-models/european-man-head) | [GLB](heads/european-man-head.glb) | [5](../../frontend/public/arena/portrait-5.webp) |
| [Latin American](https://mint.gg/free-3d-models/latin-american-man-head) | [GLB](heads/latin-american-man-head.glb) | [3](../../frontend/public/arena/portrait-3.webp) |
| [Middle Eastern](https://mint.gg/free-3d-models/middle-eastern-man-head) | [GLB](heads/middle-eastern-man-head.glb) | [4](../../frontend/public/arena/portrait-4.webp) |
| [South Asian](https://mint.gg/free-3d-models/south-asian-man-head) | [GLB](heads/south-asian-man-head.glb) | [1](../../frontend/public/arena/portrait-1.webp) |

QuickCric selects faces by a stable hash of the player name, including the appointed keeper. Different names can select the same face. The head follows the animated neck, and the eyelids move during blinks. The men’s portraits use painted eyes. Auto and Full add tapered locks along the exposed hairline and on two bearded faces. The helmet hides the crown.

The women’s close-ups use six fitted MakeHuman heads with separate eyes, gaze motion, brows and tied hair. Helmet clearance and geometry vary with the role and quality setting. The match retains the simpler heads on distant fielders and umpires. The two exported GLBs above cover the fictional male players. The [women’s delivery](../../docs/quickcric-audit/women-yorker.mp4) uses the game meshes.

To rebuild the fitted meshes and WebP textures from the repository root with Blender 5.3 and cwebp installed, run

```sh
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/prepare_portraits.py
(cd frontend && node --import tsx --test tests/kit.test.cjs)
```

The export trims the shoulders, aligns the eyes and nose, welds UV seams, preserves smooth normals and stores a tangent basis for surface lighting. Each base head has fewer than 2,500 triangles. The [match code](../../frontend/src/components/match/portrait.ts) uses 512 × 512 colour maps in Auto and Compact. Compact skips the added hair geometry. Pause the match and choose **Picture, sound & performance → Full** for 1024 × 1024 colour and normal maps and denser hair. The source GLBs stay out of the browser download. Open `/match/showcase?view=players` to start with the Player camera and Full quality. Reduced motion still opens on Field.

## Rigged adult for testing movement

![Run and walk frames rendered from the smaller GLB](rig.jpg)

[Grab3D’s clothed male base](https://grab3d.com/models/characters/man-base-character/) is offered under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The [original GLB](rig/man-base-character-rigged.glb) has 262,348 triangles. The [smaller GLB](rig/runner.glb) has 14,429 triangles and retains 24 joints, three embedded maps, a 0.625-second run and a one-second walk. Reimporting it into Blender confirmed the mesh moves in both clips. The images above show the smaller file.

The model has a T-shirt, shorts and bare feet. It needs a cricket uniform, boots, hand controls for bat and ball contact, and cricket actions before it can replace a match player. It is available for offline rig tests. The conversion keeps the four largest joint weights per vertex and normalises them. Rebuild from the project root with `blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/prepare_runner.py`.

## Other downloaded assets

![Blender inspection renders of the 12 cricket models](models.jpg)

Six [adult figures and officials](https://mint.gg/free-3d-models/collection/cricket-players) and six [equipment pieces](https://mint.gg/free-3d-models/collection/cricket-equipment) are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). All twelve [original GLBs](models/) opened in Blender with embedded colour, material and normal maps. Each has one mesh and no skeleton or animation. The renders show the source models, separate from the match.

* The batter, bowler, keeper, umpire and two additional players are useful for pose, costume and silhouette reference. Their body parts and gear need separating and rigging before they can follow a live delivery.
* The ball, bat, glove, helmet, pads and stumps are static props. The source ball is red, the pads show straps across the front and the stumps have fixed bails. The bat and glove have markings that need review before public use. The match keeps its white ball, fitted guards, working grips and independent bails.
* [KinemIQ’s original animation archive](motion/KinemIQ_Free_Animations_CC0_GLB.zip) contains a rigged mannequin and 35 separate motion files. [KinemIQ](https://github.com/Kinemiq/free-game-animations/releases/tag/v1.0) adapted the Quaternius Universal Animation Library under [CC0](https://github.com/Kinemiq/free-game-animations). The archive includes idle, sprint, crouch and jump clips. None is a cricket delivery or stroke. These clips require mapping to QuickCric’s joints. The match keeps the CMU run cycle and timed cricket actions.

To verify the downloaded files against the local checksums, run `(cd assets/cricket && shasum -a 256 -c SHA256SUMS)`. The motion ZIP also matched the SHA-256 published in the GitHub release. Mint hashes are locally recorded for reproducibility.

## Optional purchases

The Indian checkout and CGTrader listing showed the following prices on 22 December 2026. No purchase or subscription was made.

| Priority | Listed cost | What to verify first |
|---|---:|---|
| 1. [Krikey Cricket Sports India](https://www.krikey.ai/3d-motion-capture-animations-library/cricket-sports-india) | ₹649 for the pack | The checkout lists nine FBX animations, commercial use and one month of editor access. Three listed actions are unrelated to cricket. Preview the bowling, hit and catch for arm position, bat path, hand alignment and stable feet. Check renewal terms before using the editor pass. |
| 2. [Hisenberg rigged cricket player](https://www.cgtrader.com/3d-models/character/man/cricket-player-rigged-a9aa8b36-ce22-4ad1-ab50-ab1390a04bb0) | $21.41 | The listing offers FBX and glTF. Confirm the skeleton, removable equipment, team recolouring and [CGTrader’s restrictions on extracting assets](https://help.cgtrader.com/hc/en-us/articles/360015124437-Royalty-Free-License). Keep raw files out of public folders and confirm the proposed web delivery is permitted before paying. |

**Recommended spend now is ₹0.** Krikey could improve specific movements if its previews show better technique. It would leave the players’ faces, clothes and equipment unchanged. QuickCric now has its own rigged players. Buying another model would still require fitting it to the match engine.
