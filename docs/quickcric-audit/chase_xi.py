"""Extract fixed chase XIs and prior league records from local Cricsheet JSON."""
import json
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass


@dataclass(frozen=True)
class PriorPlayer:
    id: str
    name: str
    appearances: int
    runs: int = 0
    balls: int = 0
    outs: int = 0
    bowling_balls: int = 0
    conceded: int = 0
    wickets: int = 0


BOWLER_WICKETS = {"bowled", "caught", "caught and bowled", "hit wicket", "lbw", "stumped"}


def deliveries(card):
    for over in card["overs"]:
        yield from over["deliveries"]


def figures(cards, ids):
    """League appearances and regulation deliveries, excluding Super Overs."""
    stats = {name: Counter(appearances=1) for name in ids}
    for card in cards:
        for d in deliveries(card):
            bat, bowl = stats[d["batter"]], stats[d["bowler"]]
            extras = d.get("extras", {})
            runs = d["runs"]["batter"]
            bat["runs"] += runs
            bat["balls"] += "wides" not in extras
            bowl["bowling_balls"] += "wides" not in extras and "noballs" not in extras
            bowl["conceded"] += runs + extras.get("wides", 0) + extras.get("noballs", 0)
            for w in d.get("wickets", []):
                if w["kind"] not in ("retired hurt", "retired not out"):
                    stats[w["player_out"]]["outs"] += 1
                bowl["wickets"] += w["kind"] in BOWLER_WICKETS
    return {ids[name]: line for name, line in stats.items()}


def fixed_xis(cards, rosters, ids):
    """Use the final active XI only if it covers every chase batter and bowler."""
    if len(cards) != 2 or {c["team"] for c in cards} != set(rosters) or len(rosters) != 2:
        raise ValueError("missing regulation teams")
    defending, chasing = (rosters[c["team"]] for c in cards)
    removed, entered = set(), set()
    for card in cards:
        for d in deliveries(card):
            for sub in d.get("replacements", {}).get("match", []):
                team = rosters[sub["team"]]
                old, new = sub["out"], sub["in"]
                if (old not in team or new not in team or old == new or old in removed
                        or new in entered or new in removed):
                    raise ValueError("inconsistent match replacement")
                removed.add(old)
                entered.add(new)
    defending = [p for p in defending if p not in removed]
    chasing = [p for p in chasing if p not in removed]
    if len(defending) != 11 or len(chasing) != 11:
        raise ValueError("unresolved XI after replacements")

    order = {}
    for d in deliveries(cards[1]):
        if d["bowler"] not in defending:
            raise ValueError("chase bowler outside fixed XI")
        for name in (d["batter"], d["non_striker"]):
            if name not in chasing:
                raise ValueError("chase batter outside fixed XI")
            order[name] = None
    if not order:
        raise ValueError("no chase deliveries")
    order.update(dict.fromkeys(chasing))
    return [[(ids[p], p) for p in team] for team in (defending, order)]


def historical_xis(archive, filenames, skipped=None):
    """Yield (filename, defending, chasing) for 22 players with earlier appearances.

    The optional skipped dictionary receives an exclusion reason per omitted file.
    Preserve registry identity across spelling changes. Use the fixture's recorded
    names and batting entries, and only statistics from strictly earlier dates.
    """
    wanted = set(filenames)
    if skipped is None:
        skipped = {}
    requests, updates = defaultdict(list), defaultdict(list)
    with zipfile.ZipFile(archive) as data:
        for filename in sorted(data.namelist()):
            if not filename.endswith(".json"):
                continue
            game = json.loads(data.read(filename))
            try:
                info = game["info"]
                league, dates = info["event"]["name"], info["dates"]
                rosters, people = info["players"], info["registry"]["people"]
                names = [p for team in rosters.values() for p in team]
                ids = {p: people[p] for p in names}
                if len(set(ids.values())) != len(names) or not all(ids.values()):
                    raise ValueError("ambiguous player registry")
                cards = [c for c in game["innings"] if not c.get("super_over")]
                if not cards:
                    raise ValueError("no regulation innings")
                # A game with an unresolved fixed XI still provides prior records.
                updates[max(dates)].append((league, figures(cards, ids)))
                if filename in wanted:
                    sides = fixed_xis(cards, rosters, ids)
                    requests[min(dates)].append((filename, league, sides))
            except (KeyError, ValueError) as error:
                if filename in wanted:
                    skipped[filename] = "missing archive data" if isinstance(error, KeyError) else str(error)
        for filename in wanted.difference(data.namelist()):
            skipped[filename] = "fixture absent from archive"

    # All starts precede all updates on the same day, including multi-day games.
    history = defaultdict(Counter)
    for date in sorted(requests.keys() | updates.keys()):
        for filename, league, sides in requests.get(date, []):
            if any((league, pid) not in history for team in sides for pid, _ in team):
                skipped[filename] = "missing prior league appearance"
                continue
            defending, chasing = [
                [PriorPlayer(pid, name, **history[league, pid]) for pid, name in team]
                for team in sides
            ]
            yield filename, defending, chasing
        for league, stats in updates.get(date, []):
            for pid, line in stats.items():
                history[league, pid].update(line)
