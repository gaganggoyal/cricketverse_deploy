# QuickCric production brief for a broadcast-quality final over

See the [working pilot and test results](pilot-results.md) for what the local game now implements. The [recording sheet](commentary-session.csv) includes all twelve pilot cues at the top.

**Proposed pilot for estimates and creative review.** Deliver one playable final over in a browser at a floodlit ground. The chasing side needs 12 off six. The audience should be able to follow strike changes, recognize the deliveries and hear the tension build. Use original fictional characters and consenting adult performers. Price the pilot separately from a full match library.

## Six-ball reference take

Use the following sequence for rehearsals, recording, regression tests and side-by-side review. Also demonstrate unscripted play using the same assets and the normal match engine. A, B and C identify the batters. A starts on strike.

| Ball | Action to capture | Score situation after the ball | Broadcast cue |
|---|---|---|---|
| 1 | A digs out a yorker. Bowler turns and walks back. | 12 off 5 | Stay behind the bowler. Let the bat and crowd breathe. |
| 2 | A drives through cover for four. A fielder gives chase. | 8 off 4 | Follow the rolling ball to the rope. Cut to the crowd in that section. |
| 3 | A pushes to mid-on. A and B cross, turn and ground their bats. | 7 off 3 | Show the pickup and throw from square of the wicket. B takes strike. |
| 4 | The fast bowler hits B's stumps. C walks in. | 7 off 2 | Show the bail coming off, then the bowler's reaction and a side replay. |
| 5 | C takes a single to square leg. A gets back on strike. | 6 off 1 | Hold on the batters checking the field. Let the analyst speak. |
| 6 | A hits a full ball over long-on for six. | Chase won | Follow the ball over the rope, show the umpire's signal, then a reaction and replay. |

Also supply two alternatives for ball six, a diving catch just inside the rope and a mistimed shot for two. Record a separate spinner test delivery for timing comparison. In free play, retain existing fallback animation for actions outside the pilot.

## Character and capture package

* Commission two detailed fictional adult player models with interchangeable heads, skin tones, body shapes and kits. Use a common skeleton. Include a helmet and grille, pads, gloves, footwear and a separate bat with grip and blade reference points. Supply lower-detail versions for distant shots. Quote the keeper and umpire separately.
* Cast experienced cricket players who can demonstrate batting, pace bowling, spin and fielding. Include a cricket coach in the review. Record a synchronized side view and bowler-end reference view. Track the bat independently through the swing. Supply one cleaned drive and a pace delivery as an approval sample before the full session.
* Record approach, gather, front-foot plant, release, follow-through, turns, recovery and walk-back. Capture batting guard, trigger movement, the shots above, running, grounding the bat, disappointment and celebration. Include keeper crouch and take, fielding sprint, pickup, throw and catch. Obtain neutral poses for transitions.
* Deliver editable character sources, cleaned motion on the shared skeleton, synchronized reference footage, browser-ready GLB files, material textures and a clip list. For each clip, supply frame rate, scale, movement through space and frame numbers for relevant events such as foot plant, release, impact, catch or crease crossing.
* Quote a separate expansion covering left-handed batting, left-arm bowling, more pace and spin variations, women's and men's competitions and further dismissal types. Specify which animations can be reused across models and which require new takes.

## Spectators and sound

* Supply 8–12 spectator variations with interchangeable shirts and accessories. Capture sitting, leaning forward, looking up, standing, clapping, waving, disappointment and celebration. Include a few fully animated close-up groups. Let home and visiting sections respond differently. Stagger the reactions around what spectators can see.
* Record clean cricket-ground ambience, appeals, a quiet wait, applause, a wicket roar, a boundary roar and a winning roar. Supply separate bat impacts, bounce, gloves, stumps and footfalls. Keep music and public-address announcements out of the base ambience.
* Audition a ball-by-ball caller and a former player or coach as analyst together, using the reference take. For the pilot, quote 60–100 edited lines with restrained, tense and excited variants. Include natural exchanges and quieter alternatives. Record complete phrases, alternate endings, and a pronunciation guide. Deliver separate 48 kHz, 24-bit WAV files with a transcript, speaker, cue, intensity and duration for each line. Quote additional languages separately.

### Sample rehearsal dialogue

| Cue | Speaker | Line |
|---|---|---|
| Before ball one | Caller | “Twelve to win. Six balls left.” |
| Ball two reaches the rope | Caller | “Through extra cover! Four. Eight needed off four.” |
| Stumps broken on ball four | Caller | “Bowled him! Seven needed, and a new batter on strike.” |
| After ball five | Analyst | “That single matters. The batter who found the gap at cover is back on strike.” |
| Before ball six | Caller | “Six to win.” |
| Ball six in the air | Caller | “High towards long-on…” |
| Ball clears the rope | Caller | “He's cleared it! They've won it off the last ball!” |
| Alternative catch confirmed | Caller | “Taken! Right on the rope. What a finish.” |

Leave space for the sound of contact and the crowd. Only use lines whose conditions match the actual play. For example, the analyst's callback needs the returning striker to have hit the earlier four through cover. Avoid replaying the live call on the slow-motion angle.

## Integration and acceptance

1. Build one timeline from the simulated delivery, release speed, bounce point, contact, fielding action and outcome. Match the captured hands, feet and bat to that timeline. Test an 85 km/h spinner and 145 km/h fast bowler over the same distance at normal playback speed. Account for bounce and deceleration.
2. Check release, bounce, contact, catches and crease crossings from behind the bowler and square-on at quarter speed. Reject visible foot sliding, a ball passing through the bat, implausible throws, or an outcome contradicted by the replay. Set a target of one rendered frame or less between visible impact and the sound cue in recorded test footage.
3. Use full animation near the camera, precomputed animation for the middle tiers and simpler distant sections. Measure a complete over on an agreed mid-range Android phone, an iPhone and a laptop. Aim for sustained 30 fps on the phones and 60 fps on the laptop. Log load time, frame drops, download size and memory before expanding the crowd.
4. Play the reference over, both alternate endings and at least ten unscripted chases. Check for repeated calls, premature outcomes and incorrect scores. Verify pause, replay, mute, seeking and speed changes. Replays must leave the event log unchanged.
5. Show the pilot to a batter, a bowler, a wicketkeeper and a broadcast professional. Ask each to identify the first moment the illusion breaks. Fix recurring issues before commissioning more content.

## Quote request

Itemize talent, studio and equipment, character artwork, motion cleanup, application to the shared skeleton, voice direction and editing, sound recording, usage rights, source files, revisions and delivery dates. Identify any third-party assets. Include commercial game, browser delivery, replay and promotional usage terms. Quote further sessions and additional clips separately. Exclude voice cloning and model training from the requested scope.
