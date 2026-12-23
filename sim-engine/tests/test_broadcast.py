"""Checks spanning the simulator, match session and multiplayer delivery stream."""
import asyncio
import json
import random
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from simulator import CricketSimulator, Outcome, PlayerStats
import server
from multiplayer import server as rooms


def squad():
    return [PlayerStats(id=str(i), name=f"Player {i}", country="X",
                        role="Bowler" if i >= 6 else "Batter", bat_avg=28)
            for i in range(11)]


def test_extras_free_hit_and_partial_over(monkeypatch):
    sim = CricketSimulator(squad(), squad(), total_overs=5)
    # Wides do not consume a free hit. A bye consumes one and is not
    # charged to either the bowler or the batter.
    draws = iter([.034, .001, .042, .047, .001])
    monkeypatch.setattr(random, "random", lambda: next(draws))
    innings = sim.simulate_innings("B", target=5)
    events = innings["ball_events"]
    assert [e.outcome.value for e in events] == ["NB", "WD", "B", "LB", "WD"]
    assert [e.free_hit for e in events] == [False, True, True, False, False]
    assert innings["overs"] == "0.2"
    assert innings["over_runs"] == [5]
    assert [e.batter_name for e in events] == ["Player 0"]*3 + ["Player 1", "Player 0"]
    assert sum(p["runs"] for p in innings["batting_scorecard"]) == 0
    assert innings["bowling_figures"][0]["runs"] == 3
    assert innings["bowling_figures"][0]["economy"] == 9


def test_chase_ends_on_wide(monkeypatch):
    monkeypatch.setattr(random, "random", lambda: 0.01)
    sim = CricketSimulator(squad(), squad(), total_overs=5)
    chase = sim.simulate_innings("A", target=1)
    assert chase["balls"] == 0
    assert len(chase["ball_events"]) == 1
    assert chase["bowling_figures"][0]["overs"] == "0.0"
    assert chase["batting_scorecard"][0]["balls"] == 0


def test_team_mapping_and_tie():
    sim = CricketSimulator(squad(), squad(), total_overs=5)
    first = sim.simulate_innings("B")
    second = sim.simulate_innings("A", target=first["total"]+1)
    assert sim.get_result()["team_a_score"] == f"{second['total']}/{second['wickets']}"
    assert sim.get_result()["team_b_score"] == f"{first['total']}/{first['wickets']}"
    second["total"] = first["total"]
    assert sim.get_result()["winner"] == "tie"


def test_match_request_is_idempotent_and_validates_rotation():
    players = [server.PlayerInput(**p.__dict__) for p in squad()]
    req = server.StartMatchRequest(match_id="rotation", team_a_players=players, team_b_players=players,
                                   format="T5", total_overs=5, toss_winner="B", toss_decision="bat",
                                   bowling_schedules={"A":["10","7","9","6","8"]})
    try:
        server.start_match(req)
        balls = server.active_sessions["rotation"]["ball_queue"]
        assert balls[0].bowler_name == "Player 10"
        server.start_match(req)
        assert server.active_sessions["rotation"]["ball_queue"] is balls
        req.match_id = "invalid"
        req.bowling_schedules["A"][1] = "10"
        with pytest.raises(server.HTTPException) as err:
            server.start_match(req)
        assert err.value.status_code == 422
    finally:
        server.active_sessions.pop("rotation", None)


def test_multiplayer_delivers_final_ball_before_break_and_tie(monkeypatch):
    class Client:
        def __init__(self):
            self.items = []

        async def send_text(self, message):
            self.items.append(json.loads(message))

    async def run():
        one, two = Client(), Client()
        room = rooms.Room("test", rooms.Player(one,"a","A"), {})
        room.guest = rooms.Player(two,"b","B")
        room.status = "playing"
        room.innings1_boundary = 1
        room.innings2_result = {}
        room.sim = SimpleNamespace(get_result=lambda:dict(winner="tie",margin="tie"))
        sim = CricketSimulator(squad(), squad(), total_overs=5)
        monkeypatch.setattr(random, "random", lambda: .01)
        event = sim.simulate_innings("A", target=1)["ball_events"][0]
        assert event.outcome == Outcome.WIDE
        room.ball_queue = [event, event]
        room.auto_task = asyncio.current_task()
        async def no_wait(_):
            return None
        monkeypatch.setattr(asyncio, "sleep", no_wait)
        await rooms._auto_bowl(room, 5)
        assert one.items == two.items
        assert [m["type"] for m in one.items] == ["ball","innings_break","ball","match_over"]
        assert one.items[-1]["winner"] == "Match tied"
        assert one.items[-1]["score_a"] == {"r":1,"w":0,"b":0}
        assert one.items[-1]["score_b"] == {"r":1,"w":0,"b":0}
    asyncio.run(run())


@pytest.mark.parametrize("draw, target, expected", [
    (.30, 3, 3), (.30, 2, 2), (.30, 1, 1), (.32, 1, 1), (.23, 1, 4), (.14, 1, 6),
])
def test_winning_run_limits_running_but_preserves_boundaries(monkeypatch, draw, target, expected):
    monkeypatch.setattr(random, "random", lambda: draw)
    sim = CricketSimulator(squad(), squad(), total_overs=5)
    chase = sim.simulate_innings("A", target=target)
    event, = chase["ball_events"]
    assert event.outcome.value == str(expected)
    assert event.runs == chase["total"] == expected
    assert chase["batting_scorecard"][0]["runs"] == expected
    assert chase["bowling_figures"][0]["runs"] == expected


def test_wpl_rates_require_two_complete_tagged_t20_teams(monkeypatch):
    raw = dict(id="1", name="Player", role="Batter", country="X", roster_league="WPL")
    assert server.player_input_to_stats(server.PlayerInput(**raw)).roster_league == "WPL"
    assert rooms._build_player_stats(raw).roster_league == "WPL"
    a, b = squad(), squad()
    for p in a + b:
        p.roster_league = "WPL"
    monkeypatch.setattr(random, "random", lambda: .028)

    def first(overs):
        sim = CricketSimulator(a, b, total_overs=overs)
        return sim.simulate_innings("B", target=1)["ball_events"][0].outcome

    assert first(20) == Outcome.NO_BALL
    for overs in (5, 10, 50):
        assert first(overs) == Outcome.WIDE
    for league in ("IPL", None):
        a[-1].roster_league = league
        assert first(20) == Outcome.WIDE
