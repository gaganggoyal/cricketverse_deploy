"""Run with python3 docs/quickcric-audit/test_chases.py after installing frontend dependencies."""
import unittest

from calibrate import Match
from compare_chases import frontend_chases, python_chase, read_squads, scenarios, summarize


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
