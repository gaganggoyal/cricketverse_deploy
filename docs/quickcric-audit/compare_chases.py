"""Replay historical T20 targets with today's franchise XIs under balanced conditions."""
import argparse
import json
import random
import statistics
import subprocess
from pathlib import Path

from benchmark import ROOT, CricketSimulator, PitchType, TimeOfPlay, read_squads
from calibrate import REFERENCE_YEARS, historical


def scenarios(league, matches, squads):
    names = {s["name"]: s["id"] for s in squads if s["league"] == league}
    names["Royal Challengers Bangalore"] = names["Royal Challengers Bengaluru"]
    for match in matches:
        # Stable per fixture even when another year is added to the archive.
        seeds = random.Random(league + "/" + match.fixture)
        for pitch in PitchType:
            if pitch == PitchType.NEUTRAL:
                continue
            for time in TimeOfPlay:
                yield dict(league=league, defending=names[match.defending], chasing=names[match.chasing],
                           target=match.runs + 1, pitch=pitch.value, time=time.value, seed=seeds.getrandbits(32))


def python_chase(case, teams, lineup=None):
    random.seed(case["seed"])
    defending, chasing = ((lineup.defending, lineup.chasing) if lineup else
                          (teams[case["defending"]], teams[case["chasing"]]))
    fixed = lineup and not lineup.auto_plan
    sim = CricketSimulator(defending, chasing, total_overs=20,
                           bowling_schedules={"A": lineup.bowlers * 4} if fixed else None,
                           pitch=PitchType(case["pitch"]), time_of_play=TimeOfPlay(case["time"]))
    end = sim.simulate_innings("B", target=case["target"])
    return dict(runs=end["total"], wickets=end["wickets"], balls=end["balls"])


def frontend_chases(cases, lineups=None):
    payload = cases if lineups is None else {"fixtures": cases, "lineups": lineups}
    raw = subprocess.check_output(["node", "--import", "tsx", "tests/replay-targets.ts"],
                                  input=json.dumps(payload), cwd=ROOT / "frontend", text=True)
    results = json.loads(raw)
    if len(results) != len(cases):
        raise ValueError("Frontend returned the wrong number of chases")
    return results


def summarize(matches, results):
    if not matches or not results or len(results) % len(matches):
        raise ValueError("Each historical match must have the same number of replays")
    size = len(results) // len(matches)
    wins, paired, ties = [], [], 0
    for i, match in enumerate(matches):
        left = []
        for chase in results[i * size:(i + 1) * size]:
            runs, balls, wickets = chase["runs"], chase["balls"], chase["wickets"]
            if not (0 <= balls <= 120 and 0 <= wickets <= 10 and runs >= 0):
                raise ValueError("Invalid chase scorecard")
            if runs > match.runs:
                left.append(120 - balls)
            elif balls != 120 and wickets != 10:
                raise ValueError("Unfinished chase")
            elif runs == match.runs:
                ties += 1
        wins.extend(left)
        # Give every historical win one vote, regardless of how many of
        # its simulated chases also succeeded. Report coverage explicitly.
        if left and match.chased > match.runs:
            paired.append(statistics.median(left) - (120 - match.balls))
    return {"chases": len(results), "wins": len(wins), "chase %": round(100 * len(wins) / len(results), 2),
            "ties": ties, "median balls left": statistics.median(wins) if wins else None,
            "paired wins": len(paired), "median paired difference": statistics.median(paired) if paired else None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path, help="Directory containing ipl_json.zip and wpl_json.zip")
    args = parser.parse_args()
    squads = read_squads()
    teams = {s["id"]: s["xi"] for s in squads}
    for league, years in [("IPL", [2022]), ("IPL", REFERENCE_YEARS), ("WPL", REFERENCE_YEARS)]:
        label = f"{league} {years[0]}–{years[-1]}" if len(years) > 1 else f"{league} {years[0]}"
        matches = list(historical(args.reference / (league.lower() + "_json.zip"), years))
        actual = [dict(runs=m.chased, balls=m.balls, wickets=m.lost) for m in matches]
        print(label, "Cricsheet", json.dumps(summarize(matches, actual)), flush=True)
        cases = list(scenarios(league, matches, squads))
        print(label, "Frontend", json.dumps(summarize(matches, frontend_chases(cases))), flush=True)
        backend = [python_chase(case, teams) for case in cases]
        print(label, "Python", json.dumps(summarize(matches, backend)), flush=True)


if __name__ == "__main__":
    main()
