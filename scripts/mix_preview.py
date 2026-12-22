"""Create an audio-only reference of the pilot, without replays.

Usage: python3 scripts/mix_preview.py [win|catch|saved] [output.mp3]
Needs ffmpeg and the frontend npm packages. Always uses the bundled voices.
"""
from array import array
from pathlib import Path
from subprocess import check_output, run
import json
import math
import sys

root = Path(__file__).resolve().parents[1] / "frontend"
arena = root / "public/arena"
ending = sys.argv[1] if len(sys.argv) > 1 else "win"
if ending not in ("win", "catch", "saved"):
    raise SystemExit("Choose win, catch or saved")
dest = Path(sys.argv[2]) if len(sys.argv) > 2 else arena / (
    "final-over.mp3" if ending == "win" else f"final-over-{ending}.mp3")
schedule = json.loads(check_output(["node", "--import", "tsx", "-e", """
const {showcase, bowl, current}=require('./src/game/engine')
const {leadIn}=require('./src/game/audio')
const {actionTimes, deliveryPhysics, secondsAt, loftCall, callTime, decisionTime}=require('./src/game/flight')
const rows=[]
let g=showcase(process.argv[1])
while(g.state==='playing'){
  const intro=leadIn(g)
  g=bowl(g)
  const e=current(g).events.at(-1)
  const {landAt}=deliveryPhysics(e)
  rows.push({...actionTimes(e),intro,cue:e.cue,pressure:e.pressure_index,bounce:secondsAt(e,landAt),
    high:['win','catch'].includes(e.cue)?secondsAt(e,loftCall):null,
    call:secondsAt(e,callTime(e)),decide:secondsAt(e,decisionTime(e))})
}
console.log(JSON.stringify(rows))
""", ending], cwd=root))

rate = 24000
length = sum(row["total"] + .65 for row in schedule) + 1.8
mix = array("f", [0]) * round(rate * length)


def decode(path):
    samples = array("f")
    samples.frombytes(check_output(["ffmpeg", "-v", "error", "-xerror", "-i", str(path),
                                    "-ac", "1", "-ar", str(rate), "-f", "f32le", "-"]))
    return samples


def layer(samples, start, level):
    offset = round(start * rate)
    for i in range(min(len(mix) - offset, len(samples))):
        mix[offset + i] += samples[i] * level


def knock(start, freq, level):
    samples = array("f", (math.exp(-i / 495) * (
        math.sin(2 * math.pi * freq * i / rate) + .48 * math.sin(4.81 * math.pi * freq * i / rate))
        for i in range(2900)))
    layer(samples, start, level)


def call(name, when):
    voice = decode(root / f"public/commentary/{name}-0.mp3")
    print(f"{when:5.2f}s   {name:<16}  {len(voice) / rate:.2f}s")
    layer(voice, when, .9)


bed, cheer = (decode(arena / (track + ".mp3")) for track in ("terrace", "surge"))
trim, overlap = round(.35 * rate), round(.4 * rate)
tail = len(bed) - trim - overlap
for i in range(overlap):
    angle = math.pi * .5 * i / (overlap - 1)
    bed[tail+i] = math.cos(angle) * bed[tail+i] + math.sin(angle) * bed[trim+i]
bed = bed[trim+overlap:-trim]
for i in range(len(mix)):
    mix[i] = .18 * bed[i % len(bed)]


def reaction(cue, when, pressure, variation):
    peak = {"win": .31, "drive": .2, "saved": .24}.get(cue, .26) + .08 * pressure
    rise = .115 + .12 * variation
    offset = round(rate * ({"drive": .65, "saved": .35}.get(cue, 0) + .41 * variation))
    duration = {"bowled": 2.55, "drive": 1.9}.get(cue, 3.9) + .35 * (pressure + variation)
    length = round(rate * duration)
    assert offset + length <= len(cheer)
    swell = array("f")
    for i in range(length):
        t = i / rate
        if t < rise:
            volume = t / rise
        elif t < duration * .48:
            volume = 1 - .26 * (t - rise) / (duration * .48 - rise)
        else:
            volume = .74 * (duration - t) / (duration * .52)
        swell.append(cheer[i + offset] * volume)
    layer(swell, when, peak)


start = .35
variations = iter([0, .61, .28, 1, .43])
for row in schedule:
    cue = row["cue"]
    if row.get("intro"):
        call(row["intro"], start)
    knock(start + row["bounce"], 153, .068)
    if cue == "bowled":
        for lag, freq in [(0, 245), (.031, 357), (.079, 277)]:
            knock(start + row["decide"] + lag, freq, .21)
    else:
        knock(start + row["hit"], 638, .14 if cue == "yorker" else .34)
    if row["high"]:
        call("show-high", start + row["high"])
    if cue in ("win", "bowled", "drive", "catch", "saved"):
        reaction(cue, start + row["decide"], row["pressure"], next(variations))
    call("show-" + cue, start + row["call"])
    start += row["total"] + .65

run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ac", "1", "-ar", str(rate),
     "-i", "-", "-af", f"alimiter=limit=0.90:level=false,afade=t=out:st={length-1.4}:d=1.4",
     "-b:a", "96k", str(dest)], input=mix.tobytes(), check=True)
print(f"{length:.1f}s   {dest}")
