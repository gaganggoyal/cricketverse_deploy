"""Compare current and historical chase XIs on exactly the same fixtures and seeds."""
import argparse
import json
from collections import Counter
from dataclasses import asdict, dataclass, replace
from pathlib import Path

from benchmark import PlayerStats, read_squads
from calibrate import REFERENCE_YEARS, historical
from chase_xi import historical_xis
from compare_chases import frontend_chases, python_chase, scenarios, summarize


@dataclass
class Lineup:
    defending: list
    chasing: list
    bowlers: list
    auto_plan: bool = False

    def payload(self):
        def rows(xi):
            return [{k: v for k, v in asdict(p).items() if v is not None} for p in xi]
        return dict(defending=rows(self.defending), chasing=rows(self.chasing), bowlers=self.bowlers,
                    auto_plan=self.auto_plan)

    def neutral_rates(self):
        # Keep roles, identities, entry order and the same 20-over plan.
        # These are the priors in player(), before adding any observations.
        def neutral(p):
            bowler = p.bowl_avg is not None
            return replace(p, bat_avg=30, bat_sr=120, bowl_avg=28 if bowler else None,
                           bowl_economy=8 if bowler else None)
        return replace(self, defending=list(map(neutral, self.defending)),
                       chasing=list(map(neutral, self.chasing)), auto_plan=False)


def player(record, league):
    # One prior dismissal at PlayerStats defaults (30 off 25) and one prior
    # wicket at the simulator's neutral rates (28 off 21). This bounds the
    # influence of short records without looking at the game being replayed.
    stats = PlayerStats(record.id, record.name, "", "Batter", roster_league=league,
                        bat_avg=(record.runs + 30) / (record.outs + 1),
                        bat_sr=100 * (record.runs + 30) / (record.balls + 25))
    if record.bowling_balls:
        stats.role = "Bowler"
        stats.bowl_type = "Medium"
        stats.bowl_avg = (record.conceded + 28) / (record.wickets + 1)
        stats.bowl_economy = 6 * (record.conceded + 28) / (record.bowling_balls + 21)
    return stats


def lineups_for(archive, league, matches, skipped):
    lineups = {}
    for filename, defenders, chasers in historical_xis(archive, [m.fixture for m in matches], skipped):
        # A common legal 20-over plan, independent of the actual chase result
        # or length. Use prior workload, breaking ties in roster order.
        bowlers = sorted(defenders, key=lambda p: -p.bowling_balls)[:5]
        if not all(p.bowling_balls for p in bowlers):
            skipped[filename] = "fewer than five prior bowlers"
            continue
        lineups[filename] = Lineup([player(p, league) for p in defenders],
                                   [player(p, league) for p in chasers], [p.id for p in bowlers])
    return lineups


def compare(archive, league, years, squads):
    label = f"{league} {years[0]}" + (f"–{years[-1]}" if len(years) > 1 else "")
    sample = list(historical(archive, years))
    skipped = {}
    lineups = lineups_for(archive, league, sample, skipped)
    matches = [m for m in sample if m.fixture in lineups]
    if not matches or len(matches) + len(skipped) != len(sample):
        raise ValueError(f"{label} incomplete lineup coverage")
    print(label, len(matches), "of", len(sample), "eligible, excluded", json.dumps(Counter(skipped.values())),
          flush=True)

    def report(name, results):
        print(label, name, json.dumps(summarize(matches, results)), flush=True)

    report("Cricsheet", [dict(runs=m.chased, balls=m.balls, wickets=m.lost) for m in matches])
    teams = {s["id"]: s["xi"] for s in squads}
    cases = [dict(case, fixture=m.fixture) for m in matches for case in scenarios(league, [m], squads)]
    current = [{k: v for k, v in case.items() if k != "fixture"} for case in cases]
    report("Frontend current", frontend_chases(current))
    report("Python current", [python_chase(case, teams) for case in current])
    for name, group in [
        ("historical", lineups),
        ("historical auto plan", {k: replace(v, auto_plan=True) for k, v in lineups.items()}),
        ("historical neutral rates", {k: v.neutral_rates() for k, v in lineups.items()}),
    ]:
        report("Frontend " + name, frontend_chases(cases, {k: v.payload() for k, v in group.items()}))
        report("Python " + name, [python_chase(case, teams, group[case["fixture"]]) for case in cases])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference", type=Path, help="Directory containing ipl_json.zip and wpl_json.zip")
    args = parser.parse_args()
    squads = read_squads()
    for league, years in [("IPL", [2022]), ("IPL", REFERENCE_YEARS), ("WPL", REFERENCE_YEARS)]:
        compare(args.reference / (league.lower() + "_json.zip"), league, years, squads)


if __name__ == "__main__":
    main()
