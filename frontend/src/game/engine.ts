import { suggestedBattingOrder } from './battingOrder'
import { conditionWeights } from './conditions'
import { describeDelivery } from './commentary'
import { wicketStation } from './flight'
import { teamRoles } from './roles'
import { franchiseName } from './kits'
import { FRANCHISE_BY_ID } from '@/data/teams'
import { PLAYER_BY_ID } from '@/data/players'
import { FALLBACK_STADIUMS } from '@/data/stadiums'
import { fallbackBowlingPlan } from '@/lib/localSim'
import type { InningsCard } from '@/lib/matchHistory'
import type { BallEvent, Format, MatchSetup, Outcome, Player } from '@/types'
import lines from '@/data/broadcast.json'
import { script, take, type Cue, type Ending } from './showcase'
import { battingIntent, bowlingTactics, selectBowler, type Situation } from './opponent'

export type Side = 'A' | 'B'
export type Mode = 'match' | 'daily' | 'tournament'
export const tacticChoices = {
  field: ['Catching', 'Balanced', 'Boundary'],
  length: ['Auto', 'Full', 'Short', 'Change-up', 'Yorker'],
  intent: ['Anchor', 'Balanced', 'Attack'],
} as const
export type Tactics = { [K in keyof typeof tacticChoices]: typeof tacticChoices[K][number] }
export const defaults: Tactics = { intent: 'Balanced', length: 'Auto', field: 'Balanced' }
export interface Delivery extends BallEvent {
  call: keyof typeof lines
  variant: number
  field: Tactics['field']
  outsideLimit?: 2 | 4 | 5
  deep?: boolean
  fielder?: string
  sector: string
  surface?: MatchSetup['pitch']
  spin?: boolean
  cue?: Cue
  winningBoundary?: boolean
}
export interface Frame extends InningsCard {
  side: Side
  balls: number
  target?: number
  extras: { WD: number, NB: number, B: number, LB: number }
  striker: number
  partner: number
  freeHit: boolean
  partnership: number
  schedule: string[]
  events: Delivery[]
}
export type Game = {
  version: 1
  id: string
  setup: MatchSetup
  mode: Mode
  seed: number
  initialSeed: number
  /** Absent from saves predating the full T20 venue calibration. */
  venueModel?: 1
  state: 'playing' | 'break' | 'complete'
  innings: Frame[]
  tactics: Tactics
  /** The human captain. Older saves and two-team games omit this. */
  captaincy?: { side: Side; difficulty: 'Easy' | 'Standard' | 'Hard' }
  finishedAt?: string
  showcase?: Ending
}
export const formats = { T5: 5, T10: 10, T20: 20, ODI: 50 }
export const opposite = (s: Side) => s === 'A' ? 'B' : 'A'
export const current = (game: Game) => game.innings[game.innings.length - 1]
export const overs = (balls: number) => `${Math.floor(balls / 6)}.${balls % 6}`
export const team = (m: MatchSetup, side: Side) => side === 'A' ? m.team_a : m.team_b
export const nameOf = (m: MatchSetup, side: Side) => side === 'A' ? m.team_a_name : m.team_b_name
export const batting = (m: MatchSetup, side: Side) => side === 'A' ? m.batting_order_a : m.batting_order_b
export const remaining = (g: Game) => g.setup.total_overs * 6 - current(g).balls
export const legal = (o: Outcome) => o !== 'WD' && o !== 'NB'
export function requiredRate(g: Game) {
  const { target, score } = current(g)
  return target && g.state === 'playing' && remaining(g) > 0 ? (target - score) * 6 / remaining(g) : undefined
}

export function quickSetup(a = 'MI', b = 'CSK', format: Format = 'T5', ground = 4): MatchSetup {
  const home = FRANCHISE_BY_ID[a], away = FRANCHISE_BY_ID[b]
  if (!home || !away || a === b || home.league !== away.league) throw Error('Select two different teams from one league.')
  const xi = (ids: string[]) => ids.slice(0, 11).map(id => PLAYER_BY_ID[id])
  const team_a = xi(home.playerIds), team_b = xi(away.playerIds)
  const stadium = FALLBACK_STADIUMS[ground]
  return {
    format, total_overs: formats[format], stadium, pitch: stadium.pitch_bias, time_of_play: 'night',
    team_a, team_b, team_a_name: franchiseName(home), team_b_name: franchiseName(away),
    captain_a: team_a[0], captain_b: team_b[0],
    batting_order_a: suggestedBattingOrder(team_a), batting_order_b: suggestedBattingOrder(team_b),
    bowling_plan_a: [], bowling_plan_b: [], bowling_order_a: [], bowling_order_b: [],
    toss_winner: 'A', toss_decision: 'bat',
  }
}

// Each candidate must leave enough slots to separate all remaining spells.
// The previous bowler cannot use the first of those slots.
function schedule(pool: string[], previous?: string, first?: string) {
  const ids = Array.from(new Set(pool))
  const count = new Map(ids.map(id => [id, pool.filter(x => x === id).length]))
  const out: string[] = []
  while (out.length < pool.length) {
    const left = pool.length - out.length - 1
    const i = ids.findIndex(id => id !== previous && count.get(id)! > 0 &&
      (out.length || !first || first === id) &&
      ids.every(p => p === id ? count.get(p)! - 1 <= Math.floor(left / 2) : count.get(p)! <= Math.ceil(left / 2)))
    if (i < 0) return null
    const [next] = ids.splice(i, 1)
    ids.push(next)
    count.set(next, count.get(next)! - 1)
    out.push(next)
    previous = next
  }
  return out
}

function buildSchedule(m: MatchSetup, side: Side) {
  const players = team(m, side)
  const order = side === 'A' ? m.bowling_order_a : m.bowling_order_b
  let plan = side === 'A' ? m.bowling_plan_a : m.bowling_plan_b
  const {keeper} = teamRoles(m, side)
  if (!plan?.length) plan = fallbackBowlingPlan(players.filter(p => p.id !== keeper.id), m.total_overs)
  if (plan.some(row => row.player_id === keeper.id && row.overs > 0)) {
    throw Error('Remove the designated wicketkeeper from the bowling plan for ' + nameOf(m, side))
  }
  const ids = Array.from(new Set([...(order ?? []).map(p => p.id), ...plan.map(p => p.player_id)]))
  const list = ids.flatMap(id => {
    const n = plan.find(p => p.player_id === id)?.overs ?? 0
    if (!Number.isInteger(n) || n < 0 || n > Math.ceil(m.total_overs / 5) || !players.some(p => p.id === id)) {
      throw Error('Check the bowling allocations for ' + nameOf(m, side))
    }
    return Array<string>(n).fill(id)
  })
  const result = schedule(list)
  if (!result || result.length !== m.total_overs) throw Error('Allocate all overs before starting.')
  return result
}

function emptyRow(p: Player) {
  return { name: p.name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false }
}

function begin(m: MatchSetup, side: Side, target?: number): Frame {
  return {
    side, target, teamName: nameOf(m, side), balls: 0, score: 0, wickets: 0, overs: '0.0',
    batting: batting(m, side).slice(0, 2).map(emptyRow), bowling: [], extras: { WD: 0, NB: 0, B: 0, LB: 0 },
    freeHit: false, striker: 0, partner: 1, partnership: 0, events: [], schedule: buildSchedule(m, opposite(side)),
  }
}
export function createGame(input: MatchSetup, id: string, seed: number, mode: Mode = 'match'): Game {
  const m = { ...input, total_overs: mode === 'daily' ? 1 : formats[input.format] }
  if (!m.total_overs || !m.team_a?.length || !m.team_b?.length) throw Error('Choose your format and teams first.')
  if (m.team_a_name === m.team_b_name) {
    m.team_a_name += ' A'
    m.team_b_name += ' B'
  }
  for (const side of ['A','B'] as const) {
    const xi = team(m, side)
    if (xi.length !== 11 || new Set(xi.map(p => p.id)).size !== 11) throw Error('Each XI needs eleven different players.')
    const order = batting(m, side) ?? []
    if (new Set(order.map(p => p.id)).size !== 11 || order.length !== 11 || order.some(p => !xi.find(x => x.id === p.id))) {
      if (side === 'A') m.batting_order_a = suggestedBattingOrder(xi)
      else m.batting_order_b = suggestedBattingOrder(xi)
    }
    buildSchedule(m, side)
  }
  const winner = m.toss_winner ?? 'A'
  const first = m.toss_decision === 'bowl' ? opposite(winner) : winner
  const opening = begin(m, first, mode === 'daily' ? 12 : undefined)
  const calibrated = m.format === 'T20' && m.total_overs === 20 && FALLBACK_STADIUMS.some(s => s.id === m.stadium?.id)
  return { version: 1, ...(calibrated ? {venueModel: 1 as const} : {}), setup: m, mode, id, initialSeed: seed, seed, state: 'playing', innings: [opening], tactics: defaults }
}
export function startChase(g: Game): Game {
  if (g.state !== 'break') return g
  const f = current(g)
  return planOpponent({ ...g, state: 'playing', tactics: defaults, innings: [...g.innings, begin(g.setup, opposite(f.side), f.score + 1)] })
}

export function showcase(ending:Ending='win') {
  const setup=quickSetup()
  const names=['Ari Sethi','Joel Reed','Sid Rai','Max Ash','Zain Noor','Dev Rana','Liam West','Sam Dutt','Neil Roy','Ray Jones','Drew Day',
    'Rehan Bose','Ed Vale','Kabir Dev','Oscar Shaw','Ravi Noor','Luca Fox','Kian Shah','Ben Cross','Omar Khan','Ian Hale','Jay Smith']
  const cast=(players:Player[],start:number)=>players.map((p,i)=>({...p,id:'cast'+(i+start),name:names[i+start]}))
  const a=cast(setup.team_a,0), b=cast(setup.team_b,11)
  const m={...setup,team_a:a,team_b:b,batting_order_a:a,batting_order_b:b,captain_a:a[0],captain_b:b[0],
    team_a_name:'Harbour Blues',team_b_name:'Sun Kings'}
  const game=createGame(m,'showcase',7531,'daily')
  return {...setBowler(game,b.find(p=>p.bowl_type==='Fast')!.id),showcase:ending}
}

export function result(g: Game) {
  const f = current(g)
  if (g.state !== 'complete' || !f.target) return null
  const n = f.target - 1 - f.score
  const side = n > 0 ? opposite(f.side) : n === 0 ? null : f.side
  const count = n > 0 ? n : 10 - f.wickets
  const margin = side ? `${count} ${n > 0 ? 'run' : 'wicket'}${count === 1 ? '' : 's'}` : ''
  const winner = side ? nameOf(g.setup, side) : 'Match tied'
  return { side, winner, margin, text: side ? `${winner} won by ${margin}` : winner }
}

function replaceFrame(g: Game, f: Frame): Game {
  return { ...g, innings: [...g.innings.slice(0, -1), f] }
}

export function options(g: Game) {
  const f = current(g), index = Math.floor(f.balls / 6)
  const players = team(g.setup, opposite(f.side))
  if (g.state !== 'playing' || f.events.at(-1)?.over === index) return []
  const {keeper} = teamRoles(g.setup, opposite(f.side))
  return players.filter(p => g.mode === 'daily' ? p.bowl_type && p.id !== keeper.id : schedule(f.schedule.slice(index), f.schedule[index - 1], p.id))
}
export function setBowler(g: Game, id: string): Game {
  if (g.captaincy?.side === current(g).side) return g
  if (!options(g).some(p => p.id === id)) return g
  return scheduleBowler(g, id)
}
function scheduleBowler(g: Game, id: string): Game {
  const f = current(g), i = Math.floor(f.balls / 6)
  const tail = g.mode === 'daily' ? [id] : schedule(f.schedule.slice(i), f.schedule[i - 1], id)!
  return replaceFrame(g, { ...f, schedule: [...f.schedule.slice(0, i), ...tail] })
}
export function nextBowler(g: Game) {
  const f = current(g)
  const id = f.schedule[Math.min(f.schedule.length - 1, Math.floor(f.balls / 6))]
  return team(g.setup, opposite(f.side)).find(p => p.id === id)!
}

export function setCaptaincy(g: Game, captaincy?: Game['captaincy']): Game {
  const f = current(g)
  if (g.showcase || g.state !== 'playing' || g.innings.length !== 1 || f.events.length) return g
  if (g.captaincy?.side === captaincy?.side && g.captaincy?.difficulty === captaincy?.difficulty) return g
  // Changing difficulty or returning the attack to a human starts from the
  // configured order, never the previous computer captain's reordering.
  if (g.captaincy?.side === f.side) {
    g = replaceFrame(g, { ...f, schedule: buildSchedule(g.setup, opposite(f.side)) })
    g.tactics = { ...defaults, intent: g.tactics.intent }
  } else if (g.captaincy) {
    g = { ...g, tactics: { ...g.tactics, intent: defaults.intent } }
  }
  const next = { ...g }
  if (captaincy) next.captaincy = captaincy
  else delete next.captaincy
  return planOpponent(next)
}

// Decide for the next delivery only once, as the previous one settles.
// Forecasts, replays and edits to the human's tactics cannot reroll a plan.
function planOpponent(g: Game): Game {
  if (!g.captaincy || g.state !== 'playing' || g.showcase) return g
  const f = current(g)
  const situation: Situation = {
    difficulty: g.captaincy.difficulty, frame: f, phase: phaseOf(g),
    ballsLeft: remaining(g), rate: requiredRate(g), odi: g.setup.format === 'ODI',
  }
  if (g.captaincy.side !== f.side) {
    return { ...g, tactics: { ...g.tactics, intent: battingIntent(situation) } }
  }
  const eligible = options(g)
  let bowler = nextBowler(g)
  if (eligible.length) {
    const selected = selectBowler(situation, eligible, bowler, batting(g.setup, f.side)[f.striker], g.setup.pitch)
    if (selected.id !== bowler.id) g = scheduleBowler(g, selected.id)
    bowler = selected
  }
  return { ...g, tactics: { ...g.tactics, ...bowlingTactics(situation, bowler) } }
}

// Base weights before player, phase and venue adjustments. Keep these in
// sync with simulator.py and compare complete matches with calibrate.py.
const deliveryWeights = {
  limited: {wicket:.042, six:.073, four:.131, single:.393, two:.064, wide:.032, noBall:.008},
  wpl:     {wicket:.045, six:.045, four:.188, single:.362, two:.048, wide:.026, noBall:.006},
  odi:     {wicket:.023, six:.021, four:.079, single:.358, two:.064, wide:.032, noBall:.008},
}

export { knownConditions } from './conditions'
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))
export function phaseOf(g: Game, over = Math.floor(current(g).balls / 6)) {
  const { total_overs: overs } = g.setup
  const phase = over / overs
  if (g.mode === 'daily') return 'Final over'
  return phase < (overs === 50 ? .2 : .30) ? 'Powerplay' : phase >= (overs === 50 ? .8 : .75) ? 'Death overs' : 'Middle overs'
}

// No-balls in this engine are front-foot faults with no change of striker.
// Retain the actual field through any intervening wides or further no-balls.
// A new preset can still be queued for the next ordinary delivery.
export function fieldFor(g: Game): Pick<Delivery, 'field' | 'outsideLimit' | 'deep'> {
  const f = current(g)
  const phase = phaseOf(g)
  const held = f.freeHit ? f.events.at(-1) : undefined
  const field = held?.field ?? g.tactics.field
  const deep = held ? held.deep : phase === 'Death overs' && field === 'Balanced'
  return {
    field, ...(deep ? {deep} : {}),
    outsideLimit: phase === 'Powerplay' ? 2 : g.setup.format === 'ODI' && phase === 'Middle overs' ? 4 : 5,
  }
}

export function chances(g: Game): [Outcome, number][] {
  const m = g.setup, f = current(g), t = g.tactics
  const a = batting(m, f.side)[f.striker], b = nextBowler(g)
  const spin = b.bowl_type === 'Spin', odi = m.format === 'ODI'
  // The WPL sample has more fours and fewer sixes and running twos.
  // Use the measured mix only for full league T20s with two tagged XIs.
  const wpl = m.format === 'T20' && m.total_overs === 20 &&
    m.team_a.length === 11 && m.team_b.length === 11 &&
    m.team_a.every(p => p.roster_league === 'WPL') && m.team_b.every(p => p.roster_league === 'WPL')
  const base = deliveryWeights[odi ? 'odi' : wpl ? 'wpl' : 'limited']
  const power = phaseOf(g) === 'Powerplay', end = g.mode === 'daily' || phaseOf(g) === 'Death overs'
  const chase = (requiredRate(g) ?? 0) > (odi ? 8 : 10)
  const { six, four, wicket, swing, venue, dew, light } = conditionWeights(m, spin, power, !!f.target, g.venueModel, wpl)
  const affinity = spin ? a.bat_vs_spin : a.bat_vs_pace
  const skill = clamp((a.bat_avg - 30) / 100 + (a.form - 80) / 350 + (affinity - 1) * .5, -.23, .2)
  const threat = clamp((28 - (b.bowl_avg || 40)) / 65, -.23, .22)
  const intent = t.intent === 'Attack' ? 1 : t.intent === 'Anchor' ? -1 : 0
  const preset = fieldFor(g).field
  const field = preset === 'Catching' ? 1 : preset === 'Boundary' ? -1 : 0
  const attack = clamp((a.bat_sr - 130) / 115, -.48, .38) + (a.bat_style === 'aggressive' ? .05 : a.bat_style === 'defensive' ? -.04 : 0) + (chase ? .15 : 0)
  const pace = clamp(1 + attack + skill * .5 + ((b.bowl_economy || 8) - 7.5) / 20, .5, 1.48)
    * venue * dew * light ** .55 * (f.freeHit ? 1.60 : 1) * (1 + .31 * intent)
  const fatigue = f.batting[f.striker].balls / (a.stamina * 6) - f.events.filter(e => e.bowler === b.name).length / (b.stamina * 7)
  let risk = base.wicket * (1 + threat - skill + attack * .2) * (f.wickets >= 6 && !chase ? .8 : 1)
    * wicket * swing
    / dew * (end ? 1.55 : power ? 1.02 : .87) * (1 + fatigue) * (1 + .43 * intent + .18 * field)
  let p6 = base.six * pace * six * (end ? 1.43 : power ? .96 : .81)
  let p4 = base.four * pace * four * (power ? 1.18 : end ? 1.08 : .94) * (1 + .2 * field)
  const len = t.length
  if (len === 'Yorker') { p6 *= .74; risk *= 1.15; p4 *= 1.08 }
  if (len === 'Short') { p6 *= 1.3; risk *= 1.18; p4 *= .9 }
  if (len === 'Full') { p4 *= 1.22; risk *= 1.22 }
  if (len === 'Change-up') { p4 *= .9; risk *= intent === 1 ? 1.2 : .82 }
  const singles = base.single - field * .044 - intent * .036 + (len === 'Change-up' ? .04 : 0)
  // A running chase ends with the winning run. Fold longer runs into that
  // outcome before sampling so forecasts, commentary and replays agree.
  // Boundaries are credited in full.
  const need = f.target ? f.target - f.score : Infinity
  const twos = base.two, threes = .0025
  const weights: [Outcome, number][] = [
    ['WD', len === 'Yorker' ? .072 : base.wide], ['NB', base.noBall], ['B', .004], ['LB', .011],
    ['W', f.freeHit ? .003 : risk], ['6', p6], ['4', p4], ['3', need < 3 ? 0 : threes],
    ['2', need === 1 ? 0 : need === 2 ? twos + threes : twos],
    ['1', need === 1 ? singles + twos + threes : singles],
  ]
  const mass = weights.reduce((sum, [, w]) => sum + w, 0)
  return [...weights.map(([o, w]): [Outcome, number] => [o, w * Math.min(1, .93 / mass)]), ['0', 1 - Math.min(.93, mass)]]
}

// The same scoring rules apply to live play and checking a saved journal.
// This step never draws a new outcome or changes the recorded deliveries.
export function scoreDelivery(m: MatchSetup, prev: Frame, bowler: string, outcome: Outcome, dismissal?: string) {
  const f: Frame = { ...prev, bowling: prev.bowling.slice(), batting: prev.batting.slice(), extras: { ...prev.extras } }
  const bat = { ...f.batting[f.striker] }
  f.batting[f.striker] = bat
  const extra = outcome in f.extras, valid = legal(outcome), out = outcome === 'W'
  const runs = extra ? 1 : out ? 0 : Number(outcome)
  const over = Math.floor(f.balls / 6), ball = f.balls % 6 + 1
  const index = f.bowling.findIndex(p => p.name === bowler)
  const fig = { ...(f.bowling[index] ?? { name: bowler, overs: '0.0', runs: 0, wickets: 0, economy: 0 }) }
  const [ov, rem] = fig.overs.split('.').map(Number)
  const delivered = ov * 6 + rem + Number(valid)
  fig.overs = overs(delivered)
  if (outcome !== 'B' && outcome !== 'LB') fig.runs += runs
  if (out && dismissal !== 'Run out') fig.wickets++
  fig.economy = delivered ? fig.runs * 6 / delivered : 0
  f.bowling[index < 0 ? f.bowling.length : index] = fig
  f.freeHit = outcome === 'NB' || (!valid && prev.freeHit)
  if (extra) f.extras[outcome as keyof Frame['extras']] += runs
  else bat.runs += runs
  if (outcome !== 'WD') bat.balls++
  if (outcome === '4') bat.fours++
  if (outcome === '6') bat.sixes++
  f.score += runs
  f.balls += Number(valid)
  f.wickets += Number(out)
  f.partnership = out ? 0 : f.partnership + runs
  f.overs = overs(f.balls)
  const done = f.wickets >= 10 || f.balls >= m.total_overs * 6 || (!!f.target && f.score >= f.target)
  if (out) {
    bat.out = true
    if (!done) {
      f.striker = f.batting.length
      f.batting.push(emptyRow(batting(m, f.side)[f.striker]))
    }
  }
  if (!done && valid && (runs % 2 === 1) !== (ball === 6)) [f.striker, f.partner] = [f.partner, f.striker]
  return { f, bat, fig, extra, runs, over, ball, delivered, done }
}

// Follow the last take actually played, including any skipped strike-change
// lines and the first innings. A restored match needs no separate audio state.
function nextTake(g: Game, call: Delivery['call'], ball: number, done: boolean) {
  if (call === 'WD' && done) return 1 // No repeat delivery after a winning wide.
  const count = lines[call].length
  let variant = g.initialSeed % count
  search: for (let i = g.innings.length - 1; i >= 0; i--) {
    const events = g.innings[i].events
    for (let j = events.length - 1; j >= 0; j--) {
      if (events[j].call !== call) continue
      variant = (events[j].variant + 1) % count
      break search
    }
  }
  return call === '1' && (done || ball === 6) && variant === 4 ? 5 : variant
}

// Randomness is confined to the delivery. Watching it twice never rolls again.
export function bowl(g: Game, draw?: () => number): Game {
  if (g.state !== 'playing') return g
  let seed = g.seed
  const random = draw ?? (() => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
    return seed / 4294967296
  })
  function pick<T>(items: T[]) { return items[Math.floor(random() * items.length)] }
  const prev = current(g), m = g.setup, b = nextBowler(g)
  let dice = random()
  const shot=take(g,prev.balls)
  const outcome = shot?.outcome ?? chances(g).find(([,weight]) => (dice -= weight) < 0)?.[0] ?? '0'
  const out = outcome === 'W'
  const spin = b.bowl_type === 'Spin'
  const dismissal = !out ? undefined : shot?.wicket ?? (prev.freeHit ? 'Run out' as const :
    pick(['Caught','Caught','Caught','Caught','Caught','Bowled','Bowled','LBW',spin ? 'Stumped' : 'Caught','Run out'] as const satisfies (keyof typeof lines)[]))
  const type = shot?.type ?? (g.tactics.length === 'Auto'
    ? pick(spin ? ['Arm ball','Leg break','Flighted','Slider'] : ['Seam up','Outswing','Yorker','Short','Full','Change-up'])
    : g.tactics.length)
  const speed = shot?.speed ?? Math.floor((spin ? 78 : b.bowl_type === 'Fast' ? 134 : 118) + random() * 13 - (type === 'Change-up' ? (spin ? 8 : 18) : 0))
  const { f, bat, fig, extra, runs, over, ball, delivered, done } = scoreDelivery(m, prev, b.name, outcome, dismissal)

  let call: keyof typeof lines = dismissal ?? (outcome === 'W' ? 'Caught' : outcome)
  if (out && !shot && g.mode !== 'daily' && f.wickets === 1 && over === 0 && ball <= 3) call = 'first'
  if (out && dismissal !== 'Run out' && fig.wickets >= 3 &&
      prev.events.filter(e => e.bowler === b.name).slice(-2).every(e => e.is_wicket && e.wicket_type !== 'Run out')) call = 'hat'
  if (!extra && bat.runs >= 50 && bat.runs - runs < 50) call = 'fifty'
  if (!extra && bat.runs >= 100 && bat.runs - runs < 100) call = 'hundred'
  if (call === '0' && type === 'Yorker') call = 'yorker'
  if (call === '6' && type === 'Short') call = 'shortSix'
  if (call === '4' && type === 'Full') call = 'fullFour'
  if (!out && call === outcome && prev.partnership < 50 && f.partnership >= 50) call = 'partnership'
  if (outcome === '0' && ball === 6) {
    const overRuns = prev.events.filter(e => e.over === over && e.outcome !== 'B' && e.outcome !== 'LB').reduce((n,e) => n+e.runs,0)
    if (overRuns === 0) call = 'maiden'
    else if (overRuns >= 18) call = 'expensive'
  }
  const variant = nextTake(g, call, ball, done)
  const sectors = ['long off','extra cover','point','third','fine leg','square leg','midwicket','long on']
  const sector = pick(type === 'Short' ? [2,5,6] : extra ? [3,4] : [0,1,1,2,3,4,5,6,7])
  const angle = (sector + .25 + random() * .5) * Math.PI / 4
  const distance = runs === 6 ? 76 + random() * 19 : runs === 4 ? 68 : out && dismissal === 'Caught' ? 20 + random() * 38 :
    extra || out ? 4 : runs === 0 ? 5 + random() * 12 : runs === 1 ? 24 : 52
  const info = (runs > 0 && !extra) || dismissal === 'Caught' ? ' towards ' + sectors[sector] : ''
  const event: Delivery = {
    outcome, over, ball, label: `${over}.${ball}`, runs, free_hit: prev.freeHit,
    surface:m.pitch, spin,
    batter: bat.name, non_striker: f.batting[prev.partner].name, bowler: b.name, is_wicket: out, ...(dismissal ? {wicket_type: dismissal} : {}),
    score: f.score, wickets: f.wickets, speed_kmh: speed, delivery_type: type, call, variant, ...fieldFor(g),
    commentary: `${type}${info}. ${dismissal&&call!==dismissal?dismissal+'! ':''}${lines[call][variant]}`,
    sector: sectors[sector], animation_key: dismissal ?? outcome,
    landing: { x: Math.sin(angle) * distance, z: Math.cos(angle) * distance },
    pressure_index: Math.min(1, (requiredRate(g) ?? f.wickets) / 14),
    batter_stamina: Math.max(0, 100 - bat.balls * .6), bowler_stamina: Math.max(0, 100 - delivered * .5),
  }
  // One run physically completed. A bye goes past the keeper, while a leg
  // bye deflects into the short leg side. Neither is a catch in the gloves.
  if(outcome==='B')Object.assign(event,{sector:'fine leg',landing:{x:-5.7,z:-25}})
  if(outcome==='LB')Object.assign(event,{sector:'square leg',landing:{x:-13,z:-5}})
  if(f.target&&f.score>=f.target&&(outcome==='4'||outcome==='6'))event.winningBoundary=true
  if(shot)Object.assign(event,{cue:shot.cue,commentary:script(shot.cue).text,sector:shot.sector,landing:{x:shot.x,z:shot.z}})
  if (dismissal === 'Caught' || dismissal === 'Stumped' || dismissal === 'Run out') {
    const side = opposite(f.side)
    const { keeper } = teamRoles(m, side)
    // Station zero belongs to the keeper. Keep the nine other fielders in
    // XI order, with the active bowler out of the ring. No extra random draw.
    const ring = team(m, side).filter(p => p.id !== keeper.id && p.id !== b.id)
    event.fielder = dismissal === 'Stumped' ? keeper.name : ring[wicketStation(event) - 1].name
  }
  if (!shot) event.commentary = describeDelivery(event, f, m)
  f.events = [...prev.events, event]
  const next = replaceFrame({ ...g, seed }, f)
  if (done) {
    next.state = f.target ? 'complete' : 'break'
    if (f.target) next.finishedAt = new Date().toISOString()
  }
  return planOpponent(next)
}

export function advance(g: Game, unit: 'over' | 'innings') {
  const mark = Math.floor(current(g).balls / 6)
  while (g.state === 'playing' && (unit === 'innings' || Math.floor(current(g).balls / 6) === mark)) g = bowl(g)
  return g
}
