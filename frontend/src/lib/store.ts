import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import type { TeamRoles } from '@/game/roles'
import { MatchSetup, InningsState, MatchResult, BallEvent, BatterLive, BowlerLive, Player, Stadium, Outcome, BowlerAllocation } from '@/types'

// ─────────────────────────────────────────────
// MATCH SETUP STORE
// ─────────────────────────────────────────────
interface SetupStore {
  step: number
  setup: Partial<MatchSetup>
  setStep: (s: number) => void
  setFormat: (format: string, overs: number) => void
  setStadium: (s: Stadium) => void
  setPitch: (p: string) => void
  setTimeOfPlay: (t: string) => void
  setTeamA: (players: Player[], name?: string) => void
  setTeamB: (players: Player[], name?: string) => void
  setKit: (side: 'a' | 'b', name?: string) => void
  setRoles: (side: 'A' | 'B', roles: TeamRoles) => void
  setBattingOrderA: (players: Player[]) => void
  setBattingOrderB: (players: Player[]) => void
  setBowlingPlanA: (plan: BowlerAllocation[]) => void
  setBowlingPlanB: (plan: BowlerAllocation[]) => void
  setBowlingOrderA: (players: Player[]) => void
  setBowlingOrderB: (players: Player[]) => void
  setToss: (winner: 'A' | 'B', decision: 'bat' | 'bowl') => void
  clearToss: () => void
  resetForNewMatch: () => void
  reset: () => void
}

// Keep the warning outside the persisted store so changing it cannot trigger
// another write. Browsers can deny access to sessionStorage itself or reject
// a later write. In either case the wizard should keep working in memory.
export const useSetupUnsaved = create<boolean>(() => false)
const draftStorage = createJSONStorage<SetupStore>(() => ({
  getItem(key) {
    try { return sessionStorage.getItem(key) } catch { return null }
  },
  setItem(key, value) {
    try { sessionStorage.setItem(key, value) } catch {
      useSetupUnsaved.setState(true)
      return
    }
    useSetupUnsaved.setState(false)
  },
  removeItem(key) {
    try { sessionStorage.removeItem(key) } catch { /* Storage is disabled. */ }
  },
}))

// The Match screen saves every field again on Next. A toss decision depends
// on the playing conditions, so clear it only when one actually changes.
const clearedToss = { toss_winner: undefined, toss_decision: undefined }

// Keep drafts in this tab across reloads and sign-in round trips.
export const useSetupStore = create<SetupStore>()(persist((set) => ({
  step: 0,
  setup: {},
  setStep: (step) => set({ step }),
  setFormat: (format, total_overs) =>
    set((s) => ({ setup: { ...s.setup, format: format as MatchSetup['format'], total_overs,
      ...(format === s.setup.format && total_overs === s.setup.total_overs ? {} : clearedToss),
      ...(total_overs === s.setup.total_overs ? {} : {bowling_plan_a:[],bowling_plan_b:[],bowling_order_a:[],bowling_order_b:[]}) } })),
  setStadium: (stadium) =>
    set(({ setup }) => ({ setup: { ...setup, stadium,
      ...(stadium.id === setup.stadium?.id && stadium.dew_factor === setup.stadium?.dew_factor ? {} : clearedToss) } })),
  setPitch: (pitch) =>
    set(({ setup }) => ({ setup: { ...setup, pitch: pitch as MatchSetup['pitch'],
      ...(pitch === setup.pitch ? {} : clearedToss) } })),
  setTimeOfPlay: (time_of_play) =>
    set(({ setup }) => ({ setup: { ...setup, time_of_play: time_of_play as MatchSetup['time_of_play'],
      ...(time_of_play === setup.time_of_play ? {} : clearedToss) } })),
  setTeamA: (team_a, team_a_name) =>
    set((s) => ({ setup: { ...s.setup, team_a, captain_a:null, vice_captain_a:null, keeper_a:null,
      batting_order_a:[], bowling_plan_a:[], bowling_order_a:[], ...(team_a_name !== undefined ? { team_a_name } : {}) } })),
  setTeamB: (team_b, team_b_name) =>
    set((s) => ({ setup: { ...s.setup, team_b, captain_b:null, vice_captain_b:null, keeper_b:null,
      batting_order_b:[], bowling_plan_b:[], bowling_order_b:[], ...(team_b_name !== undefined ? { team_b_name } : {}) } })),
  setKit: (side, name) =>
    set((s) => ({ setup: { ...s.setup, [side==='a'?'kit_a':'kit_b']:name } })),
  setRoles: (side, { captain, viceCaptain, keeper }) => set(({ setup }) => ({
    setup: side === 'A'
      ? { ...setup, captain_a: captain, vice_captain_a: viceCaptain, keeper_a: keeper }
      : { ...setup, captain_b: captain, vice_captain_b: viceCaptain, keeper_b: keeper },
  })),
  setBattingOrderA: (batting_order_a) => set((s) => ({ setup: { ...s.setup, batting_order_a } })),
  setBattingOrderB: (batting_order_b) => set((s) => ({ setup: { ...s.setup, batting_order_b } })),
  // Validation compares the order with the allocated players. Retaining the
  // original order lets fillLineups preserve the relative order of returning bowlers.
  setBowlingPlanA: (bowling_plan_a) => set((s) => ({ setup: { ...s.setup, bowling_plan_a } })),
  setBowlingPlanB: (bowling_plan_b) => set((s) => ({ setup: { ...s.setup, bowling_plan_b } })),
  setBowlingOrderA: (bowling_order_a) => set((s) => ({ setup: { ...s.setup, bowling_order_a } })),
  setBowlingOrderB: (bowling_order_b) => set((s) => ({ setup: { ...s.setup, bowling_order_b } })),
  setToss: (toss_winner, toss_decision) => set((s) => ({ setup: { ...s.setup, toss_winner, toss_decision } })),
  clearToss: () => set((s) => ({ setup: { ...s.setup, ...clearedToss } })),
  // "Build a new match" after a finished game: keep the match conditions
  // (format/stadium/pitch/time) so the user lands straight on team
  // selection, but clear every team-specific choice — stale teams, orders
  // and toss from the previous match must not leak into the new one.
  resetForNewMatch: () => set((s) => ({
    step: 3,
    setup: {
      format: s.setup.format,
      total_overs: s.setup.total_overs,
      stadium: s.setup.stadium,
      pitch: s.setup.pitch,
      time_of_play: s.setup.time_of_play,
    },
  })),
  reset: () => set({ step: 0, setup: {} }),
}), {
  name: 'quickcric-setup',
  storage: draftStorage,
}))

// ─────────────────────────────────────────────
// LIVE MATCH STORE
// ─────────────────────────────────────────────
interface LiveMatchStore {
  maxBalls: number
  matchId: string | null
  innings: number
  innings1: InningsState | null
  innings2: InningsState | null
  result: MatchResult | null
  status: 'idle' | 'live' | 'innings_break' | 'complete'
  autoMode: boolean
  viewInnings: number
  playersByName: Record<string, Player>

  initMatch: (matchId: string, setup: MatchSetup, battingFirst: string) => void
  applyBallEvent: (ev: BallEvent) => void
  setInningsBreak: (target: number, batting: string) => void
  setResult: (r: MatchResult) => void
  setAutoMode: (v: boolean) => void
  setViewInnings: (n: number) => void
  reset: () => void
}

function emptyInnings(batting: string, bowling: string, target?: number): InningsState {
  return {
    batting_team: batting as 'A' | 'B',
    bowling_team: bowling as 'A' | 'B',
    score: 0, wickets: 0, balls: 0, overs: '0.0',
    run_rate: 0, required_rate: target ? undefined : undefined,
    target, partnership: 0,
    batter1: null, batter2: null, bowler: null,
    batterStats: {}, bowlerStats: {},
    last_ball: undefined,
    over_balls: [], all_overs: [], commentary: [],
  }
}

function fallbackPlayer(name: string): Player {
  return {
    id: name, name, country: '', country_code: '', flag_emoji: '🏏', formats: [],
    role: 'Batter', bat_avg: 0, bat_sr: 0, bat_style: 'balanced',
    bat_preferred_shots: [], bat_weakness: [], bat_vs_spin: 1, bat_vs_pace: 1,
    bowl_variations: [], stamina: 100, form: 75, pressure_handling: 75, fitness: 85,
    home_flat: 1, home_spin: 1, home_seam: 1, home_bouncy: 1,
  }
}

export const useLiveMatch = create<LiveMatchStore>((set, get) => ({
  matchId: null,
  maxBalls:120,
  innings: 1,
  innings1: null,
  innings2: null,
  result: null,
  status: 'idle',
  autoMode: false,
  viewInnings: 1,
  playersByName: {},

  initMatch: (matchId, setup, battingFirst) => {
    const bowling = battingFirst === 'A' ? 'B' : 'A'
    const playersByName: Record<string, Player> = {}
    ;[...(setup.team_a ?? []), ...(setup.team_b ?? [])].forEach(p => { playersByName[p.name] = p })
    set({
      matchId,
      maxBalls: setup.total_overs*6,
      innings: 1,
      innings1: emptyInnings(battingFirst, bowling),
      innings2: null,
      result: null,
      status: 'live',
      viewInnings: 1,
      playersByName,
    })
  },

  applyBallEvent: (ev) => {
    set((state) => {
      const inningsKey = state.innings === 1 ? 'innings1' : 'innings2'
      const current = state[inningsKey]
      if (!current) return state

      // Update over ball tracker
      let overBalls = [...current.over_balls, ev.outcome]
      let allOvers = [...current.all_overs]
      if (overBalls.filter(o=>o!=='WD' && o!=='NB').length === 6) {
        allOvers = [...allOvers, overBalls]
        overBalls = []
      }

      // Run rate
      const valid = Number(ev.outcome !== 'WD' && ev.outcome !== 'NB')
      const totalBalls = current.balls + valid
      const runRate = totalBalls > 0 ? (ev.score / (totalBalls / 6)) : 0
      const reqRate = current.target && ev.score < current.target && totalBalls < state.maxBalls && ev.wickets < 10
        ? ((current.target - ev.score) / ((state.maxBalls - totalBalls) / 6))
        : undefined

      // ── Batter/bowler live stat tracking ──────────────────────
      const lookupPlayer = (name: string) => state.playersByName[name] ?? fallbackPlayer(name)

      const batterStats = { ...current.batterStats }
      const striker = batterStats[ev.batter] ?? {
        player: lookupPlayer(ev.batter), runs: 0, balls: 0, fours: 0, sixes: 0,
        out: false, stamina: ev.batter_stamina, strike_rate: 0,
      }
      const runsScored = ['WD','NB','B','LB'].includes(ev.outcome) ? 0 : ev.runs
      const faced = striker.balls + Number(ev.outcome !== 'WD')
      batterStats[ev.batter] = {
        ...striker,
        runs: striker.runs + runsScored,
        balls: faced,
        fours: striker.fours + (ev.outcome === '4' ? 1 : 0),
        sixes: striker.sixes + (ev.outcome === '6' ? 1 : 0),
        out: striker.out || ev.is_wicket,
        stamina: ev.batter_stamina,
        strike_rate: faced > 0 ? Math.round(((striker.runs + runsScored) / (faced)) * 1000) / 10 : 0,
      }
      if (!batterStats[ev.non_striker]) {
        batterStats[ev.non_striker] = {
          player: lookupPlayer(ev.non_striker), runs: 0, balls: 0, fours: 0, sixes: 0,
          out: false, stamina: 100, strike_rate: 0,
        }
      }

      const bowlerStats = { ...current.bowlerStats }
      const bowlerPrev = bowlerStats[ev.bowler] ?? {
        player: lookupPlayer(ev.bowler), overs: '0.0', runs: 0, wickets: 0, economy: 0,
      }
      const bowlerBalls = Math.round(parseFloat(bowlerPrev.overs.split('.')[0]) * 6 + parseFloat(bowlerPrev.overs.split('.')[1] ?? '0')) + valid
      const bowlerRuns = bowlerPrev.runs + (['B','LB'].includes(ev.outcome) ? 0 : ev.runs)
      // Run outs count against the batting side but are NOT the bowler's
      // wicket — crediting them inflated bowling figures.
      const bowlerWicket = ev.is_wicket && ev.wicket_type !== 'Run out'
      bowlerStats[ev.bowler] = {
        player: bowlerPrev.player,
        overs: `${Math.floor(bowlerBalls / 6)}.${bowlerBalls % 6}`,
        runs: bowlerRuns,
        wickets: bowlerPrev.wickets + (bowlerWicket ? 1 : 0),
        economy: bowlerBalls ? Math.round(bowlerRuns * 600 / bowlerBalls) / 100 : 0,
      }

      const updated: InningsState = {
        ...current,
        score: ev.score,
        wickets: ev.wickets,
        balls: totalBalls,
        overs: `${Math.floor(totalBalls / 6)}.${totalBalls % 6}`,
        run_rate: Math.round(runRate * 100) / 100,
        required_rate: reqRate ? Math.round(reqRate * 100) / 100 : undefined,
        last_ball: ev,
        over_balls: overBalls,
        all_overs: allOvers,
        commentary: [ev, ...current.commentary].slice(0, 50),
        batterStats, bowlerStats,
        batter1: batterStats[ev.batter],
        batter2: batterStats[ev.non_striker],
        bowler: bowlerStats[ev.bowler],
        partnership: ev.is_wicket ? 0 : current.partnership + ev.runs,
      }

      return { [inningsKey]: updated }
    })
  },

  // Called when the user proceeds past the innings-summary page, so the
  // 2nd innings starts on their signal — no auto-resume timer here.
  setInningsBreak: (target, batting) => {
    const bowling = batting === 'A' ? 'B' : 'A'
    set({
      innings: 2,
      innings2: emptyInnings(batting, bowling, target),
      status: 'live',
      viewInnings: 2,
    })
  },

  setResult: (result) => set({ result, status: 'complete' }),
  setAutoMode: (autoMode) => set({ autoMode }),
  setViewInnings: (viewInnings) => set({ viewInnings }),
  reset: () => set({
    matchId: null, innings: 1, innings1: null, innings2: null,
    result: null, status: 'idle', autoMode: false, viewInnings: 1, playersByName: {},
  }),
}))
