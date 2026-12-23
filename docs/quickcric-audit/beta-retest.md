# QuickCric local browser retest

Please retest QuickCric at `399e5b3b` against your 23 December audit of `711663f0`. Use the running preview at **http://127.0.0.1:3621** in a fresh guest browser profile. All paths below are relative to this origin.

**Keep the test local.** Before navigation, allow network requests only to that exact origin. Block external assets, other ports, redirects off origin and all WebSockets. If you cannot isolate traffic or the preview is down, stop and report the blocker. Never substitute another build. Skip Multiplayer, sign-in, registration, purchases and external links. Leave the project, servers and existing browser data untouched. Return the report and screenshots in chat.

## Checks in order

1. **Public pages.** Read `/terms` and `/privacy` at desktop and phone widths. Check that `/billing` returns home, `/analytics` opens `/matches` with honest empty history, and `/missing-qc-page` shows a real 404. Flag any blocked off-origin requests.
2. **Cold start.** Load `/match/showcase` with cache disabled under slow 4G. Press **Watch over** as soon as enabled. Time the first usable picture. Check for blank play, missing heads, skipped action or a tracker that loses the score. Repeat at normal speed.
3. **All three finishes.** Use **Scripted finish** and watch each take in TV at 1×. Compare the strip, captions, scorecard, automatic replay and result. The first five scores should be **0/0 → 4/0 → 5/0 → 5/1 → 6/1**.

   | Take | Last ball | Final | Winner |
   | --- | --- | --- | --- |
   | 1 | Six | 12/1 | Harbour Blues by 9 wickets |
   | 2 | Catch inside the rope | 6/2 | Sun Kings by 5 runs |
   | 3 | Two | 8/1 | Sun Kings by 3 runs |

4. **Replay close-ups.** Compare the block, drive and loft. Inspect the bowling grip and release in Player, keeper depth in Side, and striker and bowler in Stumps. On ball four capture bails, deflection, batter reaction and any visible umpire signal. On ball five check the throw finishes before the score changes. Track the last ball in Aerial and Field. Look for clipping, obscured feet, missing crease lines, crowd freezes, awkward dives and both boots at the catch. Distinguish an off-camera official from a missed signal. If you can hear English audio, check call timing and crowd levels.
5. **Guest matches.** From home open **Match settings**, try duplicate teams, then complete a desktop T5 against the computer. Check that only your side is controllable. In a second T5 via `/setup`, replace a player before the toss and check the assignments. Refresh during the toss, visit Review and return without changing teams. Verify the winner and any decision persist (QC-44). Check **Choose opponent** before ball one. Try **Over** and **Innings** during play. Check both innings panels, dismissals, **Stats → Partnerships**, **Runs per over → Over**, replay selection and highlights. Reload mid-match and reopen the result from `/matches`. Check for lost or double-counted balls.
6. **Phone controls.** Complete the second match at 390×844, rotating to 844×390 during play. Try **Set tactics** mid-ball and **Match tactics** in full screen. Check pause, change, close, resume, rotation, score visibility and touch targets. On desktop try keyboard focus, F and Escape.
7. **Recovery.** Open the same new guest match in two tabs. Advance the first and play a ball in the second. Expect **Load saved match** in the second tab and verify that it restores the first tab’s score. If the disposable profile supports temporarily denying storage, check the warning and **Retry save** after restoring access. With reduced motion enabled, check that play opens in Field. If a 3D failure occurs, verify the tracker, retry and score continuity. Mark any unavailable checks untested.
8. **Performance.** At 1366×768 play one uninterrupted TV over per quality mode on a fresh page. Save **Picture, sound & performance → Copy report** for Auto, Compact and Full. Repeat Auto and Compact at phone width with 6× CPU slowdown if available. Separately resize mid-over and switch cameras (QC-58). Confirm that per-mode 3D samples survive and that **Browser frames** continues through camera changes and automatic waits between balls. Pause or hide the tab, resume, and check that the pause was excluded. Report visible stutter separately and label emulation explicitly.

## Return

Give a limited beta verdict and rank remaining issues by impact. For each, include the original QC number if applicable, steps, expected and observed behavior, browser, viewport, take and ball, plus a labeled screenshot. Include the performance reports, console failures and any blocked destinations without credentials. Mark each check **passed**, **failed** or **untested**. Leave staging sign-in, rights clearance, real phones and any inaudible sound unverified.
