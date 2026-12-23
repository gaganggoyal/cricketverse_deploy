"""Run with python3 docs/quickcric-audit/test_chase_xi.py."""
import io
import json
import unittest
import zipfile

from chase_xi import PriorPlayer, historical_xis


def ball(batter="B0", partner="B1", bowler="A0", runs=0, **extra):
    return dict(batter=batter, non_striker=partner, bowler=bowler, runs={"batter": runs}, **extra)


def game(day, chase=None, league="IPL", sizes=(11, 11)):
    teams = {t: [f"{t}{i}" for i in range(n)] for t, n in zip("AB", sizes)}
    ids = {p: f"id-{p}" for team in teams.values() for p in team}
    info = dict(dates=[f"2024-04-{day:02d}"], event={"name": league},
                players=teams, registry={"people": ids})
    return dict(info=info, innings=[
        dict(team="A", overs=[dict(deliveries=[ball("A0", "A1", "B0")])]),
        dict(team="B", overs=[dict(deliveries=chase or [ball()])]),
    ])


def archive(**fixtures):
    data = io.BytesIO()
    with zipfile.ZipFile(data, "w") as z:
        for key, fixture in fixtures.items():
            z.writestr(key + ".json", json.dumps(fixture))
    return data


class XIRecords(unittest.TestCase):
    def test_only_finished_earlier_league_games_count_regardless_of_file_order(self):
        extended = game(2)
        extended["info"]["dates"].append("2024-04-04")
        data = archive(early=game(1), same_day=game(3), other=game(1, league="WPL"),
                       delayed=extended, target=game(3), later=game(4), final=game(5))
        rows = list(historical_xis(data, {"target.json", "later.json", "final.json"}))
        self.assertEqual([(filename, defenders[0].appearances) for filename, defenders, _ in rows],
                         [("target.json", 1), ("later.json", 3), ("final.json", 5)])

    def test_recorded_entries_precede_unused_batters_and_ids_survive_name_changes(self):
        prior = game(1, [ball("B3", runs=4)], sizes=(12, 12))
        changes = {"match": [{"team": "A", "in": "A11", "out": "A3"},
                             {"team": "B", "in": "B11", "out": "B2"}]}
        target = game(2, [ball("B11", "new", "A11", replacements=changes),
                          ball("B4", "new", "A11")], sizes=(12, 12))
        target["info"]["players"]["B"][3] = "new"
        target["info"]["registry"]["people"]["new"] = "id-B3"
        data = archive(prior=prior, target=target)
        [(_, defenders, chasers)] = historical_xis(data, {"target.json"})
        self.assertEqual([p.name for p in defenders], ["A0", "A1", "A2"] + [f"A{i}" for i in range(4, 12)])
        self.assertEqual([p.name for p in chasers], ["B11", "new", "B4", "B0", "B1"]
                         + [f"B{i}" for i in range(5, 11)])
        self.assertEqual((chasers[1].id, chasers[1].runs), ("id-B3", 4))

    def test_extras_dismissals_and_super_overs(self):
        prior = game(1, [
            ball(extras={"wides": 2}), ball(runs=4, extras={"noballs": 1}),
            ball(extras={"byes": 2}), ball(extras={"legbyes": 4}),
            ball(runs=1, wickets=[dict(kind="run out", player_out="B1")]),
            ball(partner="B2", wickets=[dict(kind="retired hurt", player_out="B2")]),
            ball(partner="B3", wickets=[dict(kind="caught", player_out="B0")]),
        ])
        prior["innings"].append(dict(team="B", super_over=True, overs=[dict(deliveries=[ball(runs=6)])]))
        [(_, defenders, chasers)] = historical_xis(archive(old=prior, new=game(2)), {"new.json"})
        self.assertEqual(chasers[0], PriorPlayer("id-B0", "B0", 1, runs=5, balls=6, outs=1, bowling_balls=1))
        self.assertEqual((chasers[1].outs, chasers[2].outs), (1, 0))
        self.assertEqual(defenders[0], PriorPlayer("id-A0", "A0", 1, balls=1,
                                                  bowling_balls=5, conceded=8, wickets=1))

    def test_ambiguous_missing_and_unseen_players_are_excluded(self):
        ambiguous = game(2)
        ambiguous["info"]["registry"]["people"]["B1"] = "id-A2"
        missing = game(2)
        del missing["info"]["registry"]["people"]["A1"]
        debut = game(2)
        debut["info"]["registry"]["people"]["B9"] = "debut-id"
        data = archive(a=ambiguous, b=missing, c=debut, d=game(2, sizes=(11, 12)), first=game(1))
        skipped = {}
        self.assertEqual(list(historical_xis(data, {f"{i}.json" for i in "abcde"}, skipped)), [])
        self.assertEqual(skipped, {"a.json": "ambiguous player registry", "b.json": "missing archive data",
                                   "c.json": "missing prior league appearance",
                                   "d.json": "unresolved XI after replacements",
                                   "e.json": "fixture absent from archive"})

    def test_never_drop_a_batter_or_bowler_who_played_in_the_chase(self):
        fixtures = {}
        for team, sizes in [("A", (12, 11)), ("B", (11, 12))]:
            sub = {"team": team, "in": team + "11", "out": team + "0"}
            replacement = ball("B11" if team == "B" else "B0", bowler="A11" if team == "A" else "A0",
                               replacements={"match": [sub]})
            fixtures[team] = game(2, [ball(), replacement], sizes=sizes)
        skipped = {}
        self.assertEqual(list(historical_xis(archive(**fixtures), {"A.json", "B.json"}, skipped)), [])
        self.assertEqual(skipped, {"A.json": "chase bowler outside fixed XI",
                                   "B.json": "chase batter outside fixed XI"})

    def test_only_valid_match_replacements_change_membership(self):
        wrong_team = {"team": "A", "in": "B11", "out": "A5"}
        a = game(2, [ball(replacements={"match": [wrong_team]})], sizes=(11, 12))
        b = game(2, [ball(replacements={"role": [{"role": "bowler", "in": "A0"}]})])
        skipped = {}
        data = archive(a=a, b=b, old=game(1))
        [(filename, _, _)] = historical_xis(data, {"a.json", "b.json"}, skipped)
        self.assertEqual(filename, "b.json")
        self.assertEqual(skipped, {"a.json": "inconsistent match replacement"})


if __name__ == "__main__":
    unittest.main()
