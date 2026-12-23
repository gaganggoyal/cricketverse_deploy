"""Compare complete T20 fixtures against IPL/WPL Cricsheet JSON archives."""
import argparse
import json
import statistics
import subprocess
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from pathlib import Path

from benchmark import ROOT, fixtures

REFERENCE_YEARS = range(2023, 2027)


@dataclass
class Match:
    runs: int
    wickets: int
    delivery_runs: list
    illegal: int
    chased: int
    lost: int
    balls: int
    defending: str = ""
    chasing: str = ""
    fixture: str = ""


def innings(card):
    deliveries = [d for over in card["overs"] for d in over["deliveries"]]
    scores = [d["runs"]["total"] for d in deliveries]
    illegal = sum(bool({"wides", "noballs"}.intersection(d.get("extras", {}))) for d in deliveries)
    wickets = sum(w["kind"] not in ("retired hurt", "retired not out")
                  for d in deliveries for w in d.get("wickets", []))
    return sum(scores) + sum(card.get("penalty_runs", {}).values()), wickets, scores, illegal


def historical(archive, years=REFERENCE_YEARS):
    with zipfile.ZipFile(archive) as data:
        for filename in sorted(data.namelist()):
            if not filename.endswith(".json"):
                continue
            game = json.loads(data.read(filename))
            info, cards = game["info"], game["innings"]
            if int(info["dates"][0][:4]) not in years or info["overs"] != 20:
                continue
            if len(cards) < 2 or "method" in info["outcome"] or info["outcome"].get("result") == "no result":
                continue
            first, second = cards[:2]  # Compare regulation ties before any Super Over.
            runs, wickets, scores, illegal = innings(first)
            chased, lost, chase_scores, chase_illegal = innings(second)
            target = second.get("target", {"runs": runs + 1, "overs": 20})
            if target["runs"] != runs + 1 or target["overs"] != 20:
                continue
            balls = len(chase_scores) - chase_illegal
            if len(scores) - illegal != 120 and wickets != 10:
                continue
            if balls != 120 and lost != 10 and chased <= runs:
                continue
            yield Match(runs, wickets, scores, illegal, chased, lost, balls,
                        first["team"], second["team"], filename)


def models():
    raw = subprocess.check_output(["node", "--import", "tsx", "tests/benchmark.ts", "--matches"],
                                  cwd=ROOT / "frontend", text=True)
    for line in raw.splitlines():
        league, *values = json.loads(line)
        yield league, "Frontend", Match(*values)
    for league, _, sim in fixtures():
        first = sim.simulate_innings("A")
        second = sim.simulate_innings("B", target=first["total"] + 1)
        events = first["ball_events"]
        yield league, "Python", Match(first["total"], first["wickets"], [e.runs for e in events],
                                      len(events) - first["balls"], second["total"],
                                      second["wickets"], second["balls"])


def summarize(rows):
    dist = Counter(r for m in rows for r in m.delivery_runs)
    total = sum(dist.values())
    wins = [m for m in rows if m.chased > m.runs]
    defeats = [m for m in rows if m.chased < m.runs]

    def median(values):
        return statistics.median(values) if values else None

    return {
        "N": len(rows),
        "mean": round(statistics.mean(m.runs for m in rows), 2),
        "SD": round(statistics.pstdev(m.runs for m in rows), 2),
        "wickets": round(statistics.mean(m.wickets for m in rows), 2),
        "all out %": round(100 * sum(m.wickets == 10 for m in rows) / len(rows), 2),
        "illegal %": round(100 * sum(m.illegal for m in rows) / total, 2),
        **{str(r) + " runs %": round(100 * dist[r] / total, 2) for r in range(7)},
        "7+ runs %": round(100 * sum(n for r, n in dist.items() if r >= 7) / total, 2),
        "chase %": round(100 * len(wins) / len(rows), 2),
        "ties": len(rows) - len(wins) - len(defeats),
        "balls left": median([120 - m.balls for m in wins]),
        "wickets left": median([10 - m.lost for m in wins]),
        "defence margin": median([m.runs - m.chased for m in defeats]),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path, help="Directory with ipl_json.zip and wpl_json.zip")
    parser.add_argument("--ipl-holdout", type=int, metavar="YEAR",
                        help="Also report IPL games from a calendar year outside the 2023–2026 reference")
    args = parser.parse_args()
    groups = defaultdict(list)
    if args.ipl_holdout is not None:
        year = args.ipl_holdout
        if year in REFERENCE_YEARS:
            parser.error(f"{year} already belongs to the calibration sample")
        rows = list(historical(args.reference / "ipl_json.zip", (year,)))
        if not rows:
            parser.error(f"No qualifying IPL games for {year}")
        groups["IPL", f"Cricsheet-{year}-holdout"] = rows
    for league in ("IPL", "WPL"):
        groups[league, "Cricsheet"].extend(historical(args.reference / (league.lower() + "_json.zip")))
    for league, name, row in models():
        groups[league, name].append(row)
    for (league, name), rows in sorted(groups.items()):
        print(league, name, json.dumps(summarize(rows)))


if __name__ == "__main__":
    main()
