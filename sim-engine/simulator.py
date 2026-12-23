"""
CricketVerse Simulation Engine
================================
Ball-by-ball cricket match simulator using real player stats,
stamina decay, pressure index, pitch/weather conditions.
"""

import random
import math
from dataclasses import dataclass, field
from typing import Optional
from enum import Enum


# ─────────────────────────────────────────────
# ENUMS
# ─────────────────────────────────────────────

@dataclass(frozen=True)
class DeliveryWeights:
    wicket: float
    six: float
    four: float
    single: float
    two: float = .064
    wide: float = .032
    no_ball: float = .008


# Base weights before player, phase and venue adjustments, as in game/engine.ts.
LIMITED = DeliveryWeights(.042, .073, .131, .393)
WPL = DeliveryWeights(.045, .045, .188, .362, .048, .026, .006)
ODI = DeliveryWeights(.023, .021, .079, .358)


class Outcome(str, Enum):
    DOT   = "0"
    ONE   = "1"
    TWO   = "2"
    THREE = "3"
    FOUR  = "4"
    SIX   = "6"
    WICKET = "W"
    WIDE   = "WD"
    NO_BALL = "NB"
    BYE = "B"
    LEG_BYE = "LB"

class PitchType(str, Enum):
    FLAT    = "flat"
    SPIN    = "spin"
    SEAM    = "seam"
    DUSTY   = "dusty"
    DAMP    = "damp"
    BOUNCY  = "bouncy"
    NEUTRAL = "neutral"

class TimeOfPlay(str, Enum):
    MORNING   = "morning"
    AFTERNOON = "afternoon"
    EVENING   = "evening"
    NIGHT     = "night"
    OVERCAST  = "overcast"
    DRIZZLE   = "drizzle"


# ─────────────────────────────────────────────
# DATA CLASSES
# ─────────────────────────────────────────────

@dataclass
class PlayerStats:
    id: str
    name: str
    country: str
    role: str                          # 'Batter', 'Bowler', 'All-rounder', 'WK-Batter'
    bat_avg: float = 30.0
    bat_sr: float = 120.0
    bat_style: str = "balanced"        # aggressive / balanced / defensive
    bat_vs_spin: float = 1.0           # multiplier — >1 means good vs spin
    bat_vs_pace: float = 1.0
    bat_weakness: list = field(default_factory=list)
    bowl_avg: Optional[float] = None
    bowl_economy: Optional[float] = None
    bowl_type: Optional[str] = None    # 'Fast', 'Medium', 'Spin'
    bowl_variations: list = field(default_factory=list)
    stamina: int = 85                  # 0–100, decays during match
    form: int = 75                     # 0–100
    pressure_handling: int = 75        # 0–100
    fitness: int = 85
    roster_league: Optional[str] = None

@dataclass
class BatterState:
    player: PlayerStats
    runs: int = 0
    balls: int = 0
    fours: int = 0
    sixes: int = 0
    out: bool = False
    stamina: int = 100                 # starts full, decays ball by ball
    dots_in_row: int = 0              # consecutive dots increase scoring pressure

@dataclass
class BowlerState:
    player: PlayerStats
    overs_bowled: int = 0
    balls_bowled: int = 0
    runs_conceded: int = 0
    wickets: int = 0
    maidens: int = 0
    stamina: int = 100                 # decays per over

@dataclass
class BallEvent:
    over: int
    ball: int
    label: str                         # e.g. "4.3"
    batter_name: str
    non_striker_name: str
    bowler_name: str
    outcome: Outcome
    runs: int
    is_wicket: bool
    wicket_type: Optional[str]
    speed_kmh: int
    delivery_type: str
    commentary: str
    animation_key: str
    landing_x: float
    landing_z: float
    pressure_index: float
    batter_stamina: int
    bowler_stamina: int
    free_hit: bool = False


# ─────────────────────────────────────────────
# CONDITION MODIFIERS
# ─────────────────────────────────────────────

PITCH_MODIFIERS = {
    PitchType.FLAT:    {"six": 1.15, "four": 1.10, "wicket": 0.88, "dot": 0.90},
    PitchType.SPIN:    {"six": 0.90, "four": 0.92, "wicket": 1.12, "dot": 1.15},
    PitchType.SEAM:    {"six": 0.88, "four": 0.95, "wicket": 1.15, "dot": 1.10},
    PitchType.DUSTY:   {"six": 0.85, "four": 0.90, "wicket": 1.20, "dot": 1.18},
    PitchType.DAMP:    {"six": 0.82, "four": 0.88, "wicket": 1.25, "dot": 1.20},
    PitchType.BOUNCY:  {"six": 1.05, "four": 1.02, "wicket": 1.08, "dot": 1.05},
    PitchType.NEUTRAL: {"six": 1.00, "four": 1.00, "wicket": 1.00, "dot": 1.00},
}

TIME_MODIFIERS = {
    TimeOfPlay.MORNING:   {"swing": 1.20, "batting": 0.92},
    TimeOfPlay.AFTERNOON: {"swing": 1.00, "batting": 1.00},
    TimeOfPlay.EVENING:   {"swing": 0.95, "batting": 1.05},
    TimeOfPlay.NIGHT:     {"swing": 0.85, "batting": 1.10},  # dew aids batting
    TimeOfPlay.OVERCAST:  {"swing": 1.30, "batting": 0.90},
    TimeOfPlay.DRIZZLE:   {"swing": 1.15, "batting": 0.88},
}

DELIVERY_TYPES_FAST   = ["Yorker","In-swinger","Out-swinger","Bouncer","Full toss","Slower ball","Reverse swing","Back-of-hand"]
DELIVERY_TYPES_SPIN   = ["Leg-break","Googly","Top-spinner","Flipper","Slider","Arm ball","Carrom ball","Drift"]
DELIVERY_TYPES_MEDIUM = ["Outswing","Inswing","Cutter","Slower ball","Knuckle ball","Seam up","Back of hand","Off-cutter"]

WICKET_TYPES = ["Bowled","Caught","LBW","Stumped","Run out","Caught behind","Caught & bowled","Hit wicket"]

ANIMATION_MAP = {
    "six_pull":        "pull_shot_six",
    "six_drive":       "lofted_drive_six",
    "six_slog":        "slog_sweep_six",
    "six_scoop":       "scoop_six",
    "four_drive":      "cover_drive_four",
    "four_cut":        "cut_shot_four",
    "four_flick":      "flick_four",
    "four_sweep":      "sweep_four",
    "run_push":        "push_single",
    "run_rotate":      "rotate_strike",
    "dot_defend":      "defensive_block",
    "dot_miss":        "leave_outside_off",
    "wicket_bowled":   "bowled_wicket",
    "wicket_caught":   "caught_wicket",
    "wicket_lbw":      "lbw_appeal",
    "wicket_stumped":  "stumped_wicket",
}


# ─────────────────────────────────────────────
# COMMENTARY TEMPLATES
# ─────────────────────────────────────────────

COMMENTARY = {
    Outcome.SIX: [
        "MAXIMUM! {batter} launches {bowler} clean over the ropes! The crowd erupts!",
        "SIX! {batter} reads the length early and sends it soaring into the stands!",
        "HUGE SIX! {batter} makes that look effortless — {bowler} can only watch!",
        "That's gone all the way! {batter} clears the boundary with absolute authority!",
        "SIX! Pure timing from {batter}. {bowler}'s {delivery} gets absolutely carted!",
        "Over the rope! {batter} uses the pace and flicks it into orbit!",
    ],
    Outcome.FOUR: [
        "FOUR! {batter} drives beautifully through the covers — exquisite timing!",
        "BOUNDARY! {batter} finds the gap at midwicket and races to the fence!",
        "Four! {bowler}'s {delivery} is punished — {batter} picks it up early!",
        "FOUR! Perfectly placed, impossible to cut off. {batter} looks in supreme touch!",
        "BOUNDARY! {batter} leans into the drive — {bowler} shakes their head!",
        "Four! {batter} gets on top of the bounce and puts it away through extra cover!",
    ],
    Outcome.WICKET: [
        "WICKET! {bowler} gets the breakthrough! {batter} departs for {runs}!",
        "OUT! What a delivery from {bowler}! {batter} had no answer for that one!",
        "GONE! {batter} walks back to the pavilion. {bowler} is pumped!",
        "BOWLED HIM! {bowler} hits the top of off stump — {batter} is shattered!",
        "That's OUT! {batter} has to go for {runs}. The partnership is broken!",
        "CAUGHT! {batter} didn't middle it and the fielder takes a sharp chance!",
    ],
    Outcome.DOT: [
        "Dot ball. {bowler} lands it on a nagging good length — {batter} defends watchfully.",
        "Good delivery from {bowler}. {batter} plays it with respect.",
        "Tight from {bowler}. {batter} can't find the gap.",
        "No run. {bowler} keeps it tight — {delivery} hits the seam and skids through.",
        "Excellent line from {bowler}. {batter} gets behind it and defends.",
    ],
    Outcome.ONE: [
        "One run. {batter} pushes into the gap and scurries across for a single.",
        "Tucked away for one. Smart cricket from {batter}.",
        "Single taken. {batter} rotates the strike with a deft push.",
    ],
    Outcome.TWO: [
        "Two runs! {batter} drives into the gap — they come back for two.",
        "Good running! {batter} and the non-striker communicate well — that's two.",
        "Pushed into the outfield, two runs taken comfortably.",
    ],
    Outcome.THREE: [
        "Three! Excellent running between the wickets — {batter} dives in!",
        "Misfield in the deep! They've pinched three runs there.",
    ],
}


# ─────────────────────────────────────────────
# CORE SIMULATOR
# ─────────────────────────────────────────────

class CricketSimulator:
    """
    Core ball-by-ball cricket match simulator.
    """

    def __init__(
        self,
        team_a_players: list[PlayerStats],
        team_b_players: list[PlayerStats],
        total_overs: int = 20,
        pitch: PitchType = PitchType.NEUTRAL,
        time_of_play: TimeOfPlay = TimeOfPlay.AFTERNOON,
        stadium_name: str = "Unknown Stadium",
        bowling_schedules: Optional[dict] = None,
    ):
        self.teams = {"A": team_a_players, "B": team_b_players}
        wpl = total_overs == 20 and all(
            len(xi) == 11 and all(p.roster_league == "WPL" for p in xi)
            for xi in self.teams.values()
        )
        self.weights = WPL if wpl else ODI if total_overs > 20 else LIMITED
        self.total_overs = total_overs
        self.pitch = pitch
        self.time_of_play = time_of_play
        self.stadium_name = stadium_name
        self.schedules = bowling_schedules or {}
        self.chasing = False
        self.pitch_mod = PITCH_MODIFIERS[pitch]
        self.time_mod = TIME_MODIFIERS[time_of_play]
        self.innings_results: list[dict] = []

    # ── PUBLIC: simulate one innings ────────────────────────────────

    def simulate_innings(self, batting_team: str, target=None, over_by_over_callback=None):
        other = "B" if batting_team == "A" else "A"
        bat = [BatterState(p) for p in self.teams[batting_team]]
        bowling = self.teams[other]
        order = self.schedules.get(other)
        pool = [p for p in bowling if p.bowl_avg or p.role in ("Bowler", "All-rounder")]
        if order:
            pool = [p for p in bowling if p.id in order]
        elif len(pool) < 5:
            pool += [p for p in bowling if p not in pool][:5-len(pool)]
        if not bat or not pool:
            raise ValueError("Both teams need players")
        bowl = [BowlerState(p) for p in pool]
        striker, partner = 0, min(1, len(bat)-1)
        next_in = min(2, len(bat))
        runs = wickets = balls = 0
        limit = max(1, len(bat)-1)
        events, falls, totals = [], [], []
        extras = {key: 0 for key in ("WD", "NB", "B", "LB")}
        previous = None
        free_hit = False
        self.chasing = target is not None

        def finished():
            return wickets >= limit or (target is not None and runs >= target)

        for over in range(self.total_overs):
            if finished():
                break
            if order:
                bowler = next(b for b in bowl if b.player.id == order[over])
            else:
                # Round-robin always leaves a legal final over with five or more options.
                candidates = [b for b in bowl if b is not previous] or bowl
                bowler = min(candidates, key=lambda b: b.balls_bowled)
            previous = bowler
            start = runs
            charged = bowler.runs_conceded
            legal = 0
            while legal < 6 and not finished():
                batter = bat[striker]
                label = f"{over}.{legal + 1}"
                event = self._simulate_ball(
                    batter, bat[partner], bowler, self._pressure_index(runs, wickets, balls, target),
                    over, legal + 1, label, free_hit, wickets,
                    needed=target - runs if target is not None else None,
                )
                events.append(event)
                value = event.outcome
                illegal = value in (Outcome.WIDE, Outcome.NO_BALL)
                free_hit = value == Outcome.NO_BALL or (free_hit and illegal)
                if not illegal:
                    legal += 1
                    balls += 1
                    bowler.balls_bowled += 1
                if value != Outcome.WIDE:
                    batter.balls += 1
                if value not in (Outcome.BYE, Outcome.LEG_BYE):
                    bowler.runs_conceded += event.runs
                if value.value in extras:
                    extras[value.value] += event.runs
                else:
                    batter.runs += event.runs
                    batter.fours += int(event.runs == 4)
                    batter.sixes += int(event.runs == 6)
                runs += event.runs
                batter.stamina = max(0, batter.stamina - self._stamina_decay_bat(event))
                bowler.stamina = max(0, bowler.stamina - 0.5)
                if event.is_wicket:
                    wickets += 1
                    batter.out = True
                    bowler.wickets += int(event.wicket_type != "Run out")
                    falls.append(dict(wicket=wickets, score=runs, over=label, batter=batter.player.name))
                    if next_in < len(bat) and not finished() and balls < self.total_overs * 6:
                        striker = next_in
                        next_in += 1
                elif not illegal and event.runs % 2:
                    striker, partner = partner, striker
                if over_by_over_callback:
                    over_by_over_callback(event, runs, wickets, label)
            totals.append(runs-start)
            if legal == 6:
                striker, partner = partner, striker
                bowler.maidens += int(bowler.runs_conceded == charged)
            bowler.overs_bowled = bowler.balls_bowled // 6

        def overs(n):
            return f"{n//6}.{n%6}"

        batting = [dict(player_id=b.player.id, name=b.player.name, runs=b.runs,
                        balls=b.balls, fours=b.fours, sixes=b.sixes, out=b.out,
                        sr=round(100*b.runs/max(1, b.balls), 1)) for b in bat[:next_in]]
        figures = [dict(player_id=b.player.id, name=b.player.name, overs=overs(b.balls_bowled),
                        runs=b.runs_conceded, wickets=b.wickets, maidens=b.maidens,
                        economy=round(b.runs_conceded*6/b.balls_bowled, 2) if b.balls_bowled else 0)
                   for b in bowl if b.balls_bowled or b.runs_conceded]
        result = dict(batting_team=batting_team, bowling_team=other, total=runs, wickets=wickets,
                      overs=overs(balls), balls=balls, extras=extras, over_runs=totals,
                      target=runs + 1 if target is None else None, fall_of_wickets=falls,
                      batting_scorecard=batting, bowling_figures=figures, ball_events=events,
                      top_scorer=max(batting, key=lambda b: b["runs"], default=None),
                      best_bowler=max(figures, key=lambda b: (b["wickets"], -b["runs"]), default=None))
        self.innings_results.append(result)
        return result

    def _simulate_ball(self, batter, non_striker, bowler, pressure, over, ball_in_over,
                       label, free_hit=False, wickets=0, needed=None):
        a, b = batter.player, bowler.player
        bowl_type = b.bowl_type or "Medium"
        spin = bowl_type == "Spin"
        base = self.weights
        odi = self.total_overs > 20
        phase = over / self.total_overs
        end = phase >= (0.8 if odi else 0.75)
        power = phase < (0.2 if odi else 0.3)
        affinity = a.bat_vs_spin if spin else a.bat_vs_pace
        def clamp(x, lo, hi):
            return max(lo, min(x, hi))

        venue = {"Wankhede Stadium": 1.05, "Melbourne Cricket Ground": 0.95,
                 "Lord's": 0.96, "Eden Gardens": 1.02}.get(self.stadium_name, 1)
        swing = 1 if spin else self.time_mod["swing"] ** (0.7 if power else 0.25)
        turn = 1.1 if spin and self.pitch in (PitchType.SPIN, PitchType.DUSTY) else 1
        dew = 1.06 if self.chasing and self.time_of_play in (TimeOfPlay.EVENING, TimeOfPlay.NIGHT) else 1
        skill = clamp((a.bat_avg-30)/100 + (a.form-80)/350 + (affinity-1)*0.5, -0.23, 0.2)
        threat = clamp((28-(b.bowl_avg or 40))/65, -0.23, 0.22)
        attack = clamp((a.bat_sr-130)/115, -0.48, 0.38)
        attack += {"aggressive": 0.05, "defensive": -0.04}.get(a.bat_style, 0)
        attack += 0.15 if pressure > 0.7 else 0
        attack += 0.04 if batter.dots_in_row >= 4 else 0
        pace = clamp(1+attack+skill*0.5+((b.bowl_economy or 8)-7.5)/20, 0.5, 1.48)
        pace *= venue * dew * self.time_mod["batting"] ** 0.55
        pace *= 1.6 if free_hit else 1
        risk = base.wicket * (1+threat-skill+attack*0.2)
        # Lower order protects the last wickets, especially after a collapse.
        if wickets >= 6 and pressure < .7:
            risk *= .80
        risk *= self.pitch_mod["wicket"] ** 0.6 * turn * swing / dew
        risk *= (1.55 if end else 1.02 if power else 0.87)
        risk *= 1 + (100-batter.stamina)/500 - (100-bowler.stamina)/600
        p6 = base.six * pace * self.pitch_mod["six"] * (1.43 if end else 0.96 if power else 0.81)
        p4 = base.four * pace * self.pitch_mod["four"] * (1.18 if power else 1.08 if end else 0.94)
        probabilities = [
            (Outcome.WIDE, base.wide), (Outcome.NO_BALL, base.no_ball),
            (Outcome.BYE, .004), (Outcome.LEG_BYE, .011),
            (Outcome.WICKET, 0 if free_hit else risk),
            (Outcome.SIX, p6), (Outcome.FOUR, p4), (Outcome.THREE, .0025),
            (Outcome.TWO, base.two), (Outcome.ONE, base.single),
        ]
        draw = random.random()
        outcome = Outcome.DOT
        for key, weight in probabilities:
            draw -= weight
            if draw < 0:
                outcome = key
                break
        # Stop on the winning run before generating commentary, animation
        # and figures. A boundary still earns its full allowance.
        if needed in (1, 2) and outcome in (Outcome.TWO, Outcome.THREE):
            outcome = Outcome.ONE if needed == 1 else Outcome.TWO
        runs = int(outcome.value) if outcome.value.isdigit() else int(outcome != Outcome.WICKET)
        batter.dots_in_row = batter.dots_in_row + 1 if outcome == Outcome.DOT else 0
        delivery = random.choice(DELIVERY_TYPES_SPIN if spin else
                                 DELIVERY_TYPES_FAST if bowl_type == "Fast" else DELIVERY_TYPES_MEDIUM)
        wicket = None
        anim = self._get_animation(outcome, batter)
        if outcome == Outcome.WICKET:
            wicket = random.choices(["Caught", "Bowled", "LBW", "Run out", "Stumped"],
                                    weights=[55, 22, 12, 7, 7 if spin else 0])[0]
            anim = wicket.lower().replace(" ", "_") + "_wicket"
            commentary = f"{wicket}! {a.name} departs for {batter.runs} off {batter.balls + 1}."
        elif outcome in (Outcome.WIDE, Outcome.NO_BALL, Outcome.BYE, Outcome.LEG_BYE):
            commentary = {Outcome.WIDE: "Wide down the leg side. One extra.",
                          Outcome.NO_BALL: "Overstepped! One extra and a free hit.",
                          Outcome.BYE: "Past the keeper. One bye.",
                          Outcome.LEG_BYE: "Off the pad for a leg bye."}[outcome]
            if outcome == Outcome.NO_BALL and needed == 1:
                commentary = "Overstepped! The no-ball wins the match."
        else:
            commentary = self._get_commentary(outcome, a.name, b.name, delivery, batter.runs)
        x, z = self._get_landing(outcome)
        return BallEvent(over, ball_in_over, label, a.name, non_striker.player.name, b.name,
                         outcome, runs, wicket is not None, wicket, self._get_speed(bowl_type, outcome),
                         delivery, commentary, anim, x, z, round(pressure, 3),
                         batter.stamina, bowler.stamina, free_hit)

    def _pressure_index(
        self,
        runs: int,
        wickets: int,
        balls: int,
        target: Optional[int],
    ) -> float:
        """
        0.0 = no pressure (batting first, comfortable)
        1.0 = extreme pressure (need 20 off 1 ball, 9 down)
        """
        if target is None:
            wkt_p = wickets / 10.0
            rr_p  = (runs / max(balls / 6, 1)) / 12.0
            return min(1.0, wkt_p * 0.4 + rr_p * 0.2)
        else:
            needed    = target - runs
            remaining = self.total_overs * 6 - balls
            if remaining <= 0:
                return 1.0
            rrr = needed / (remaining / 6)
            rrr_p = min(1.0, rrr / 18.0)
            wkt_p = wickets / 10.0
            return min(1.0, rrr_p * 0.6 + wkt_p * 0.4)

    def _stamina_decay_bat(self, event: BallEvent) -> float:
        base = 0.3
        if event.runs == 6:
            return base + 0.4
        elif event.runs == 4:
            return base + 0.2
        elif event.is_wicket:
            return 0.0
        return base

    def _get_speed(self, bowl_type: str, outcome: Outcome) -> int:
        if bowl_type == "Fast":
            return random.randint(135, 155)
        elif bowl_type == "Medium":
            return random.randint(118, 135)
        else:  # Spin
            return random.randint(78, 96)

    def _get_animation(self, outcome: Outcome, batter: BatterState) -> str:
        if outcome == Outcome.SIX:
            return random.choice(["pull_shot_six","lofted_drive_six","slog_sweep_six","scoop_six"])
        elif outcome == Outcome.FOUR:
            return random.choice(["cover_drive_four","cut_shot_four","flick_four","sweep_four"])
        elif outcome == Outcome.WICKET:
            return random.choice(["bowled_wicket","caught_wicket","lbw_appeal","stumped_wicket"])
        elif outcome in [Outcome.ONE, Outcome.TWO, Outcome.THREE]:
            return "push_single"
        else:
            return random.choice(["defensive_block","leave_outside_off"])

    def _get_landing(self, outcome: Outcome) -> tuple[float, float]:
        if outcome == Outcome.SIX:
            ang = random.uniform(-1.2, 1.2)
            dist = random.uniform(30, 38)
            return (math.sin(ang) * dist, math.cos(ang) * dist * 0.6 + 12)
        elif outcome == Outcome.FOUR:
            ang = random.uniform(-1.0, 1.0)
            dist = random.uniform(26, 33)
            return (math.sin(ang) * dist, dist * 0.55 + 6)
        else:
            return (random.uniform(-3, 3), random.uniform(6, 16))

    def _get_commentary(
        self, outcome: Outcome, batter: str, bowler: str, delivery: str, runs: int
    ) -> str:
        templates = COMMENTARY.get(outcome, COMMENTARY[Outcome.DOT])
        tmpl = random.choice(templates)
        return tmpl.format(batter=batter, bowler=bowler, delivery=delivery, runs=runs)

    # ── RESULT ──────────────────────────────────────────────────────

    def get_result(self) -> dict:
        if len(self.innings_results) < 2:
            return {"status": "incomplete"}

        inn1 = self.innings_results[0]
        inn2 = self.innings_results[1]
        s1, s2 = inn1["total"], inn2["total"]
        w1, w2 = inn1["wickets"], inn2["wickets"]
        target = s1 + 1

        if s2 >= target:
            # Dynamic calculation to handle teams with < 11 players
            max_wickets = max(1, len(self.teams[inn2["batting_team"]]) - 1)
            wkts_remaining = max_wickets - w2
            winner = inn2["batting_team"]
            margin = f"{wkts_remaining} wicket{'s' if wkts_remaining != 1 else ''}"
        elif s2 < target - 1:
            diff = target - 1 - s2
            winner = inn1["batting_team"]
            margin = f"{diff} run{'s' if diff != 1 else ''}"
        else:
            winner = "tie"
            margin = "tie"

        # Man of the match — highest score or most wickets
        all_batters = inn1["batting_scorecard"] + inn2["batting_scorecard"]
        all_bowlers = inn1["bowling_figures"] + inn2["bowling_figures"]
        top_bat = max(all_batters, key=lambda x: x["runs"]) if all_batters else None
        top_bowl = max(all_bowlers, key=lambda x: x["wickets"]) if all_bowlers else None

        motm = None
        if top_bat and top_bowl:
            motm = top_bat if top_bat["runs"] >= top_bowl["wickets"] * 20 else top_bowl

        a, b = (inn1, inn2) if inn1["batting_team"] == "A" else (inn2, inn1)
        return {
            "winner": winner,
            "margin": margin,
            "team_a_score": "{total}/{wickets}".format(**a),
            "team_b_score": "{total}/{wickets}".format(**b),
            "team_a_overs": a["overs"],
            "team_b_overs": b["overs"],
            "man_of_match": motm,
            "top_scorer": top_bat,
            "best_bowler": top_bowl,
        }


# ─────────────────────────────────────────────
# QUICK TEST (11v11 Match)
# ─────────────────────────────────────────────

if __name__ == "__main__":
    # --- TEAM A: INDIA ---
    ind_1 = PlayerStats(id="i1", name="Rohit Sharma", country="India", role="Batter",
        bat_avg=31.3, bat_sr=139.9, bat_style="aggressive", bat_vs_spin=1.05, bat_vs_pace=0.95)
    ind_2 = PlayerStats(id="i2", name="Yashasvi Jaiswal", country="India", role="Batter",
        bat_avg=33.4, bat_sr=161.9, bat_style="aggressive", bat_vs_spin=1.1, bat_vs_pace=1.1)
    ind_3 = PlayerStats(id="i3", name="Virat Kohli", country="India", role="Batter",
        bat_avg=48.7, bat_sr=137.0, bat_style="balanced", bat_vs_spin=1.0, bat_vs_pace=1.1)
    ind_4 = PlayerStats(id="i4", name="Suryakumar Yadav", country="India", role="Batter",
        bat_avg=42.6, bat_sr=167.7, bat_style="aggressive", bat_vs_spin=1.2, bat_vs_pace=1.15)
    ind_5 = PlayerStats(id="i5", name="Rishabh Pant", country="India", role="WK-Batter",
        bat_avg=23.2, bat_sr=127.5, bat_style="aggressive", bat_vs_spin=1.1, bat_vs_pace=1.0)
    ind_6 = PlayerStats(id="i6", name="Hardik Pandya", country="India", role="All-rounder",
        bat_avg=26.4, bat_sr=140.5, bat_style="aggressive", bowl_avg=25.8, bowl_economy=8.1, bowl_type="Medium")
    ind_7 = PlayerStats(id="i7", name="Ravindra Jadeja", country="India", role="All-rounder",
        bat_avg=21.4, bat_sr=127.1, bat_style="balanced", bowl_avg=29.8, bowl_economy=7.1, bowl_type="Spin")
    ind_8 = PlayerStats(id="i8", name="Axar Patel", country="India", role="All-rounder",
        bat_avg=19.5, bat_sr=140.2, bat_style="aggressive", bowl_avg=23.6, bowl_economy=7.3, bowl_type="Spin")
    ind_9 = PlayerStats(id="i9", name="Kuldeep Yadav", country="India", role="Bowler",
        bat_avg=10.0, bat_sr=80.0, bat_style="defensive", bowl_avg=14.0, bowl_economy=6.7, bowl_type="Spin")
    ind_10 = PlayerStats(id="i10", name="Jasprit Bumrah", country="India", role="Bowler",
        bat_avg=8.0, bat_sr=85.0, bat_style="defensive", bowl_avg=17.7, bowl_economy=6.2, bowl_type="Fast")
    ind_11 = PlayerStats(id="i11", name="Arshdeep Singh", country="India", role="Bowler",
        bat_avg=5.0, bat_sr=70.0, bat_style="defensive", bowl_avg=18.5, bowl_economy=8.3, bowl_type="Fast")

    team_a = [ind_1, ind_2, ind_3, ind_4, ind_5, ind_6, ind_7, ind_8, ind_9, ind_10, ind_11]

    # --- TEAM B: AUSTRALIA ---
    aus_1 = PlayerStats(id="a1", name="David Warner", country="Australia", role="Batter",
        bat_avg=33.9, bat_sr=142.6, bat_style="aggressive", bat_vs_spin=0.95, bat_vs_pace=1.1)
    aus_2 = PlayerStats(id="a2", name="Travis Head", country="Australia", role="Batter",
        bat_avg=32.1, bat_sr=158.4, bat_style="aggressive", bat_vs_spin=1.1, bat_vs_pace=1.15)
    aus_3 = PlayerStats(id="a3", name="Mitchell Marsh", country="Australia", role="All-rounder",
        bat_avg=33.4, bat_sr=135.3, bat_style="aggressive", bowl_avg=22.7, bowl_economy=7.7, bowl_type="Medium")
    aus_4 = PlayerStats(id="a4", name="Glenn Maxwell", country="Australia", role="All-rounder",
        bat_avg=30.0, bat_sr=155.5, bat_style="aggressive", bowl_avg=27.7, bowl_economy=7.7, bowl_type="Spin")
    aus_5 = PlayerStats(id="a5", name="Marcus Stoinis", country="Australia", role="All-rounder",
        bat_avg=30.4, bat_sr=147.1, bat_style="aggressive", bowl_avg=21.6, bowl_economy=8.4, bowl_type="Medium")
    aus_6 = PlayerStats(id="a6", name="Tim David", country="Australia", role="Batter",
        bat_avg=36.0, bat_sr=163.5, bat_style="aggressive", bat_vs_spin=1.1, bat_vs_pace=1.2)
    aus_7 = PlayerStats(id="a7", name="Matthew Wade", country="Australia", role="WK-Batter",
        bat_avg=25.5, bat_sr=134.1, bat_style="aggressive", bat_vs_spin=1.0, bat_vs_pace=1.1)
    aus_8 = PlayerStats(id="a8", name="Pat Cummins", country="Australia", role="Bowler",
        bat_avg=14.5, bat_sr=128.0, bat_style="aggressive", bowl_avg=24.5, bowl_economy=7.4, bowl_type="Fast")
    aus_9 = PlayerStats(id="a9", name="Mitchell Starc", country="Australia", role="Bowler",
        bat_avg=12.2, bat_sr=115.0, bat_style="defensive", bowl_avg=23.6, bowl_economy=7.7, bowl_type="Fast")
    aus_10 = PlayerStats(id="a10", name="Adam Zampa", country="Australia", role="Bowler",
        bat_avg=7.5, bat_sr=85.0, bat_style="defensive", bowl_avg=20.5, bowl_economy=7.1, bowl_type="Spin")
    aus_11 = PlayerStats(id="a11", name="Josh Hazlewood", country="Australia", role="Bowler",
        bat_avg=6.0, bat_sr=75.0, bat_style="defensive", bowl_avg=21.1, bowl_economy=7.6, bowl_type="Fast")

    team_b = [aus_1, aus_2, aus_3, aus_4, aus_5, aus_6, aus_7, aus_8, aus_9, aus_10, aus_11]

    # --- START SIMULATION ---
    sim = CricketSimulator(
        team_a_players=team_a,
        team_b_players=team_b,
        total_overs=20,
        pitch=PitchType.FLAT,
        time_of_play=TimeOfPlay.EVENING,
    )

    print("=== INNINGS 1: INDIA BATTING ===")
    inn1 = sim.simulate_innings("A")
    print(f"Score: {inn1['total']}/{inn1['wickets']} in {inn1['overs']} overs")
    if inn1["top_scorer"]:
        print(f"Top scorer: {inn1['top_scorer']['name']} — {inn1['top_scorer']['runs']}({inn1['top_scorer']['balls']})")
    if inn1["best_bowler"]:
         print(f"Best bowler: {inn1['best_bowler']['name']} — {inn1['best_bowler']['wickets']}/{inn1['best_bowler']['runs']}")

    print("\n=== INNINGS 2: AUSTRALIA CHASES ===")
    inn2 = sim.simulate_innings("B", target=inn1["total"]+1)
    print(f"Score: {inn2['total']}/{inn2['wickets']} in {inn2['overs']} overs")
    if inn2["top_scorer"]:
        print(f"Top scorer: {inn2['top_scorer']['name']} — {inn2['top_scorer']['runs']}({inn2['top_scorer']['balls']})")
    if inn2["best_bowler"]:
         print(f"Best bowler: {inn2['best_bowler']['name']} — {inn2['best_bowler']['wickets']}/{inn2['best_bowler']['runs']}")

    print("\n=== FINAL RESULT ===")
    result = sim.get_result()
    print(f"Winner: Team {result['winner']} by {result['margin']}")
    
    if result.get("man_of_match"):
        name = result["man_of_match"]["name"]
        reason = f"{result['man_of_match'].get('runs', '')} runs" if "runs" in result["man_of_match"] else f"{result['man_of_match'].get('wickets', '')} wickets"
        print(f"Man of the Match: {name} ({reason})")

    print(f"\n--- Sample Commentary (First 5 balls of the match) ---")
    for event in inn1["ball_events"][:5]:
        print(f"[{event.label}] {event.bowler_name} to {event.batter_name}: {event.outcome.value} — {event.commentary}")
