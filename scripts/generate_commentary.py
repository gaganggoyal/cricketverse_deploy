"""Build the English broadcast pack locally with kokoro-onnx 0.6.1 and ffmpeg.

Use --sheet cues.csv for a voice session, or --takes input_dir output_dir
to master WAV takes into a separate, new directory. To generate synthetic audio,
pass the Kokoro v1 ONNX and voices files as the two arguments. Model weights
are only used at authoring time. See https://github.com/thewh1teagle/kokoro-onnx
"""
import csv
import json
import subprocess
import sys
from pathlib import Path

frontend = Path(__file__).resolve().parents[1] / "frontend"
lines = json.loads((frontend / "src/data/broadcast.json").read_text())
# Export only the identifying fields from the same roster that ships with the game.
roster = json.loads(subprocess.check_output([
    "node", "--import", "tsx", "-e",
    """const { ALL_PLAYERS } = require('./src/data/players')
    console.log(JSON.stringify(ALL_PLAYERS.map(p=>[p.id,p.name,!!p.bowl_type])))""",
], cwd=frontend))
speakers = {}
for i, (player_id, name, bowls) in enumerate(roster):
    bat = "bat-" + player_id
    lines[bat] = [[f"{name} takes guard.", f"Here's {name} on strike.",
                   f"{name} at the crease."][i % 3]]
    speakers[bat] = i % 2
    if bowls:
        bowler = "bowl-" + player_id
        lines[bowler] = [[f"Here's {name} to bowl.", f"The ball goes to {name}.",
                          f"{name} starts the over."][i % 3]]
        speakers[bowler] = (i + 1) % 2
for needed in range(1, 37):
    key = f"chase-{needed}"
    lines[key] = [f"{needed} to win from the final over."]
    speakers[key] = needed % 2
    if needed <= 6:
        key = f"last-{needed}"
        lines[key] = [f"{needed} needed off the last ball!"]
        speakers[key] = needed % 2

limits = {}
for cue in json.loads((frontend / "src/data/showcase.json").read_text()):
    event = "show-" + cue["id"]
    limits[event] = cue["seconds"]
    speakers[event] = int(cue["speaker"] == "analyst")
    lines[event] = [cue["text"]]

output = frontend / "public/commentary"
rows = [
    (f"{key.replace(' ', '-')}-{i}", ("caller", "analyst")[speakers.get(key, i % 2)], limits.get(key), text)
    for key, phrases in lines.items() for i, text in enumerate(phrases)
]
if sys.argv[1:2] == ["--sheet"]:
    with Path(sys.argv[2]).open("w", newline="", encoding="utf-8") as sheet:
        writer = csv.writer(sheet, lineterminator="\n")
        writer.writerow(["Source file", "Speaker", "Pilot limit in seconds", "Line"])
        for stem, role, seconds, text in sorted(rows, key=lambda row: row[2] is None):
            writer.writerow([stem + ".wav", role, seconds, text])
    raise SystemExit(0)

if sys.argv[1:2] == ["--takes"]:
    source, dest = map(Path, sys.argv[2:4])
    allowed = {stem: limit for stem, _, limit, _ in rows}
    files = sorted(source.glob("*.wav"))
    if not files:
        raise SystemExit("No WAV files found")
    for path in files:
        if path.stem not in allowed:
            raise SystemExit(f"Unknown filename {path.name}. Use the cue sheet.")
        duration = float(subprocess.check_output([
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", str(path)
        ]))
        if not .25 <= duration <= (allowed[path.stem] or 10):
            raise SystemExit(f"{path.name} is outside its cue window at {duration:.2f} seconds")
    dest.mkdir(parents=True, exist_ok=False)
    for path in files:
        subprocess.run([
            "ffmpeg", "-v", "error", "-xerror", "-nostdin", "-i", str(path),
            "-af", "highpass=f=75,loudnorm=I=-16:TP=-1.5:LRA=8",
            "-ac", "1", "-ar", "48000", "-b:a", "128k", str(dest / (path.stem + ".mp3")),
        ], check=True)
    print(f"Mastered {len(files)} takes into {dest}. Review before publishing.")
    raise SystemExit(0)

from kokoro_onnx import Kokoro

# The first pack keeps its original performance and mix when rebuilt. The
# additional big calls get a small lift in pitch, pace and level, with gentle
# compression to keep the loudest syllables under the same peak limit.
excited_from = {
    "6": 6, "shortSix": 1, "Bowled": 2, "Caught": 3, "Run out": 2,
    "LBW": 2, "Stumped": 2, "first": 1, "finish": 2, "defend": 2,
}

output.mkdir(exist_ok=True)
model = Kokoro(*sys.argv[1:3])
for event, texts in lines.items():
    for index, text in enumerate(texts):
        voice = ("bm_george", "bf_emma")[speakers.get(event, index % 2)]
        if "--missing" in sys.argv and (output / f"{event.replace(' ', '-')}-{index}.mp3").exists():
            continue
        excited = event in excited_from and index >= excited_from[event]
        samples, rate = model.create(text, voice=voice, speed=1.12 if excited else 1.09, lang="en-gb")
        mix = "highpass=f=85,loudnorm=I=-16:TP=-1.5:LRA=8"
        if excited:
            mix = (f"asetrate={round(rate * 1.04)},highpass=f=85,"
                   "acompressor=threshold=0.13:ratio=2.5:attack=5:release=90,"
                   "loudnorm=I=-13.5:TP=-1.5:LRA=8")
        path = output / f"{event.replace(' ', '-')}-{index}.mp3"
        subprocess.run([
            "ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(rate),
            "-ac", "1", "-i", "-", "-af", mix,
            "-ar", "24000", "-b:a", "64k", str(path),
        ], input=samples.astype("float32").tobytes(), check=True)
        print(path.name, round(len(samples)/rate, 2), flush=True)
