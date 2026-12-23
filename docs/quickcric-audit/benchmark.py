"""Repeatable, local QuickCric T20 benchmark. See README.md for usage."""
import argparse
import itertools
import json
import random
import statistics
import subprocess
import sys
import zipfile
from dataclasses import dataclass, fields
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "sim-engine"))

from simulator import CricketSimulator, PitchType, PlayerStats, TimeOfPlay

# Read the same first eleven players that the franchise picker selects.
# Use the project's TypeScript dependency in a short-lived Node process.
READ_SQUADS = """
const ts = require('typescript')
const fs = require('fs')
require.extensions['.ts'] = (mod, file) => {
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020}
  })
  mod._compile(js.outputText, file)
}
const {FRANCHISES} = require('./src/data/teams.ts')
const {PLAYER_BY_ID} = require('./src/data/players.ts')
const teams = FRANCHISES.map(f => ({
  id: f.id, name: f.name, league: f.league, xi: f.playerIds.slice(0, 11).map(id => PLAYER_BY_ID[id])
}))
console.log(JSON.stringify(teams))
"""


@dataclass
class Innings:
    score: int
    wickets: int
    balls: int
    deliveries: int
    illegal: int


def read_squads():
    raw = subprocess.check_output(
        ["node", "-e", READ_SQUADS], cwd=ROOT / "frontend", text=True
    )
    squads = json.loads(raw)
    stats = {f.name for f in fields(PlayerStats)}
    for squad in squads:
        squad["xi"] = [PlayerStats(**{k: v for k, v in p.items() if k in stats}) for p in squad["xi"]]
    return squads


def fixtures():
    squads = read_squads()
    seeds = itertools.count(20261222)
    for league in ("IPL", "WPL"):
        teams = [s["xi"] for s in squads if s["league"] == league]
        if len(teams) < 2 or any(len(xi) != 11 for xi in teams):
            raise ValueError(f"Check {league} squad data before comparing runs")
        for batting, bowling in itertools.permutations(teams, 2):
            for pitch in PitchType:
                if pitch == PitchType.NEUTRAL:
                    continue  # The current setup menu offers the other six pitches.
                for time in TimeOfPlay:
                    random.seed(next(seeds))
                    sim = CricketSimulator(batting, bowling, total_overs=20,
                                           pitch=pitch, time_of_play=time)
                    yield league, pitch.value, sim


def simulations():
    for league, pitch, sim in fixtures():
        inn = sim.simulate_innings("A")
        events = inn["ball_events"]
        illegal = sum(e.outcome.value in ("WD", "NB") for e in events)
        yield league, pitch, Innings(
            inn["total"], inn["wickets"], inn["balls"], len(events), illegal
        )


def historical(archive):
    """First innings of completed, unadjusted 20-over games from Cricsheet JSON."""
    with zipfile.ZipFile(archive) as data:
        for filename in data.namelist():
            if not filename.endswith(".json"):
                continue
            game = json.loads(data.read(filename))
            info = game["info"]
            year = int(info["dates"][0][:4])
            if not 2023 <= year <= 2026 or info["overs"] != 20:
                continue
            if info["outcome"].get("result") == "no result" or "method" in info["outcome"]:
                continue
            first = game["innings"][0]
            events = [d for over in first["overs"] for d in over["deliveries"]]
            illegal = sum(bool({"wides", "noballs"}.intersection(d.get("extras", {})))
                          for d in events)
            balls = len(events) - illegal
            wickets = sum(w["kind"] not in ("retired hurt", "retired not out")
                          for d in events for w in d.get("wickets", []))
            if balls != 120 and wickets != 10:
                continue
            score = sum(d["runs"]["total"] for d in events)
            score += sum(first.get("penalty_runs", {}).values())
            yield Innings(score, wickets, balls, len(events), illegal)


def report(label, rows):
    if not rows:
        raise ValueError(f"No qualifying innings for {label}")
    all_out = sum(row.wickets == 10 for row in rows)
    runs = statistics.mean(row.score for row in rows)
    wickets = statistics.mean(row.wickets for row in rows)
    balls = statistics.median(row.balls for row in rows)
    deliveries = sum(row.deliveries for row in rows)
    illegal = sum(row.illegal for row in rows)
    print(f"{label:17} {len(rows):5} {runs:7.2f} {wickets:6.2f} {balls:6.1f} "
          f"{all_out:7} {all_out / len(rows):7.2%} {illegal:6} {deliveries:10}")


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--reference", type=Path, help="Folder containing ipl_json.zip and wpl_json.zip")
    args = cli.parse_args()
    print("First innings         N    Runs   Wkts  Balls All out       %  WD/NB Deliveries")
    simulated = list(simulations())
    report("QuickCric", [row for _, _, row in simulated])
    for league in ("IPL", "WPL"):
        report(f"QuickCric {league}", [r for lg, _, r in simulated if lg == league])
    for pitch in sorted({p for _, p, _ in simulated}):
        report(f"  {pitch}", [r for _, p, r in simulated if p == pitch])
    if args.reference:
        combined = []
        for league in ("ipl", "wpl"):
            rows = list(historical(args.reference / f"{league}_json.zip"))
            report(f"Cricsheet {league.upper()}", rows)
            combined.extend(rows)
        report("Cricsheet", combined)


if __name__ == "__main__":
    main()
