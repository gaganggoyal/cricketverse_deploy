"""Run with python3 docs/quickcric-audit/test_chases.py after installing frontend dependencies."""
import json
import subprocess
import unittest
from dataclasses import replace

from benchmark import ROOT
from calibrate import Match
from chase_xi import PriorPlayer
from compare_chases import frontend_chases, python_chase, read_squads, scenarios, summarize
from compare_xis import lineups_for, player
from test_chase_xi import archive, ball, game


def match(filename, balls=114):
    return Match(170, 4, [], 0, 171, 6, balls, "Royal Challengers Bangalore", "Mumbai Indians", filename)


def result(runs, balls):
    return {"runs": runs, "wickets": 5, "balls": balls}


class TargetChecks(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.squads = read_squads()

    def test_league_franchises_target_and_stable_draws(self):
        for league, ids in [("IPL", ("RCB", "MI")), ("WPL", ("RCBW", "MIW"))]:
            cases = list(scenarios(league, [match("1"), match("2")], self.squads))
            self.assertEqual(len(cases), 72)
            self.assertEqual(len({(c["pitch"], c["time"]) for c in cases[:36]}), 36)
            self.assertEqual({(c["defending"], c["chasing"]) for c in cases}, {ids})
            self.assertEqual({c["target"] for c in cases}, {171})
            self.assertEqual(cases[36:], list(scenarios(league, [match("2")], self.squads)))

    def test_replays_ignore_batch_order_and_stop_at_the_target(self):
        teams = {s["id"]: s["xi"] for s in self.squads}
        cases = [next(scenarios(league, [match("1")], self.squads)) for league in ("IPL", "WPL")]
        cases += [dict(c, target=1, seed=123, pitch="flat", time="evening") for c in cases]
        for run in (frontend_chases, lambda batch: [python_chase(c, teams) for c in batch]):
            replays = run(cases)
            self.assertEqual(replays, list(reversed(run(cases[::-1]))))
            for chase in replays[2:]:
                self.assertGreaterEqual(chase["runs"], 1)
                self.assertLess(chase["balls"], 120)

    def test_prior_rates_and_unplayed_roles(self):
        record = PriorPlayer("p", "Player", 3, runs=90, balls=50, outs=2,
                             bowling_balls=39, conceded=42, wickets=1)
        stats = player(record, "WPL")
        self.assertEqual((stats.bat_avg, stats.bat_sr), (40, 160))
        self.assertEqual((stats.bowl_avg, stats.bowl_economy), (35, 7))
        self.assertEqual((stats.roster_league, stats.bowl_type), ("WPL", "Medium"))
        unused = player(PriorPlayer("q", "Unused", 1), "IPL")
        self.assertEqual((unused.bat_avg, unused.bat_sr), (30, 120))
        self.assertIsNone(unused.bowl_avg)
        self.assertIsNone(unused.bowl_economy)

    def test_prior_workload_selects_five_bowlers_with_roster_order_for_ties(self):
        data = archive(first=game(1, [ball(bowler=f"A{i}") for i in range(4)]),
                       short=game(2, [ball(bowler=f"A{i}") for i in (5, 4, 5, 4, 5)]),
                       full=game(3, [ball("B8", "B4", "A9")]))
        skipped = {}
        lineups = lineups_for(data, "IPL", [match("short.json"), match("full.json")], skipped)
        self.assertEqual(skipped, {"short.json": "fewer than five prior bowlers"})
        self.assertEqual(list(lineups), ["full.json"])
        xi = lineups["full.json"]
        self.assertEqual(xi.bowlers, ["id-A5", "id-A4", "id-A0", "id-A1", "id-A2"])
        self.assertEqual([p.id for p in xi.chasing[:3]], ["id-B8", "id-B4", "id-B0"])

    def test_neutral_rates_keep_the_same_players_roles_and_fixed_rotation(self):
        old = game(1, [ball(bowler=f"A{i}", runs=6) for i in range(6)])
        xi = lineups_for(archive(old=old, new=game(2)), "WPL", [match("new.json")], {})["new.json"]
        neutral = xi.neutral_rates()
        self.assertEqual(xi.bowlers, neutral.bowlers)
        self.assertFalse(neutral.auto_plan)
        for original, control in zip(xi.defending + xi.chasing, neutral.defending + neutral.chasing):
            bowling = original.bowl_avg is not None
            self.assertEqual(control, replace(original, bat_avg=30, bat_sr=120,
                                              bowl_avg=28 if bowling else None,
                                              bowl_economy=8 if bowling else None))
        self.assertNotEqual(xi.defending[0].bowl_avg, neutral.defending[0].bowl_avg)
        self.assertNotEqual(xi.chasing[0].bat_sr, neutral.chasing[0].bat_sr)

    def test_auto_plan_uses_the_same_xi_and_can_select_a_sixth_bowler(self):
        old = game(1, [ball(bowler=f"A{i}") for i in range(6)])
        xi = lineups_for(archive(old=old, new=game(2)), "IPL", [match("new.json")], {})["new.json"]
        self.assertNotIn(xi.defending[5].id, xi.bowlers)
        altered = replace(xi, defending=[*xi.defending[:5],
                                        replace(xi.defending[5], bowl_economy=14, bowl_avg=55),
                                        *xi.defending[6:]])
        sides = {"fixed": xi, "fixed2": altered, "auto": replace(xi, auto_plan=True),
                 "auto2": replace(altered, auto_plan=True)}
        payload = {key: side.payload() for key, side in sides.items()}
        self.assertEqual(dict(payload["fixed"], auto_plan=True), payload["auto"])
        draws = list(scenarios("IPL", [match("new.json")], self.squads))
        cases = [dict(c, fixture=key, target=1000) for key in sides for c in draws]
        for results in (frontend_chases(cases, payload),
                        [python_chase(c, {}, sides[c["fixture"]]) for c in cases]):
            n = len(draws)
            self.assertEqual(results[:n], results[n:2*n])
            self.assertNotEqual(results[2*n:3*n], results[3*n:])

    def test_both_engines_use_fixture_batting_rates_on_identical_draws(self):
        data = archive(old=game(1, [ball(bowler=f"A{i}", runs=1) for i in range(5)]), new=game(2))
        xi = lineups_for(data, "IPL", [match("new.json")], {})["new.json"]
        lineups = {key: replace(xi, chasing=[replace(p, bat_sr=rate) for p in xi.chasing])
                   for key, rate in (("slow", 80), ("fast", 180))}
        payload = {key: side.payload() for key, side in lineups.items()}
        # Use the same unreachable target so hitting the target cannot truncate the scores.
        draws = list(scenarios("IPL", [match("new.json")], self.squads))
        cases = [dict(c, fixture=key, target=1000) for key in lineups for c in draws]
        cases.append(dict(draws[0], fixture="fast", target=1))
        for run in (lambda batch: frontend_chases(batch, payload),
                    lambda batch: [python_chase(c, {}, lineups[c["fixture"]]) for c in batch]):
            results = run(cases)
            self.assertEqual(results, list(reversed(run(cases[::-1]))))
            short = results.pop()
            self.assertGreaterEqual(short["runs"], 1)
            self.assertLess(short["balls"], 120)
            self.assertTrue(all(r["balls"] == 120 or r["wickets"] == 10 for r in results))
            self.assertGreater(sum(r["runs"] for r in results[len(draws):]),
                               sum(r["runs"] for r in results[:len(draws)]))

    def test_archive_requests_cannot_silently_fall_back_to_current_players(self):
        case = next(scenarios("IPL", [match("new.json")], self.squads))
        for payload, reason in [
            ({"fixtures": [case]}, "Expected a historical lineup map"),
            ({"fixtures": [dict(case, fixture="new.json")], "lineups": {}}, "Missing historical lineup"),
        ]:
            with self.subTest(reason=reason):
                result = subprocess.run(["node", "--import", "tsx", "tests/replay-targets.ts"],
                                        input=json.dumps(payload), cwd=ROOT / "frontend",
                                        capture_output=True, text=True)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(reason, result.stderr)

    def test_regulation_ties_and_per_match_weighting(self):
        matches = [match("1"), match("2"), match("3")]
        cases = [result(171, 108), result(172, 104), result(171, 116),
                 result(170, 120), result(167, 120), result(169, 120)]
        # First win has two successful replays (+8 at the median), second
        # has one (-2), and the third is absent from the paired statistic.
        self.assertEqual(summarize(matches, cases), {
            "chases": 6, "wins": 3, "chase %": 50, "ties": 1, "median balls left": 12,
            "paired wins": 2, "median paired difference": 3,
        })

    def test_unfinished_and_incomplete_batches_are_rejected(self):
        with self.assertRaises(ValueError):
            summarize([match("1")], [result(170, 119)])
        with self.assertRaises(ValueError):
            summarize([match("1"), match("2")], [result(171, 116)])


if __name__ == "__main__":
    unittest.main()
