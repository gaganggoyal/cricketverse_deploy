import { v4 as uuid } from 'uuid'
import { computePlayerOfMatch, type InningsCard, type SavedMatch } from '@/lib/matchHistory'
import { isWicketType, validFielder, type ScorecardDismissal } from '@/lib/scorecard'
import { batting, createGame, current, formats, knownConditions, opposite, team, quickSetup, result, scoreDelivery, setCaptaincy, startChase, tacticChoices, type Delivery, type Frame, type Game, type Mode } from './engine'
import { loadCup } from './cup'
import type { MatchSetup, Player } from '@/types'
import lines from '@/data/broadcast.json'
import { script, takes } from './showcase'

const prefix = 'quickcric.tv.'
const index = prefix + 'recent'
let memory: Game | undefined
// A play session keeps the same setup across tactics, deliveries and the
// innings break. Each reload gets a new one, even for the same match ID.
const sessions = new WeakMap<MatchSetup, { game: Game; raw: string | null }>()

// A malformed index should not hide every other match on this device.
function recentIds(raw = localStorage.getItem(index)): string[] {
  if (raw) {
    try {
      const ids = JSON.parse(raw)
      if (Array.isArray(ids) && ids.every(id => typeof id === 'string' && id && id !== 'recent'))
        return Array.from(new Set<string>(ids))
    } catch { /* Recover individual records below. */ }
  }
  const ids: string[] = []
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i)
    if (key?.startsWith(prefix) && key !== index) ids.push(key.slice(prefix.length))
  }
  return ids
}

function promote(id: string) {
  // Read the list after writing the score. Another tab could just have
  // resumed the oldest replay, moving it out of the eviction slot.
  const old = localStorage.getItem(index)
  const keys = [id, ...recentIds(old).filter(key => key !== id)]
  const raw = JSON.stringify(keys.slice(0, 8))
  if (raw !== old) {
    localStorage.setItem(index, raw)
    const saved = localStorage.getItem(index)
    if (saved === old || (saved !== raw && !recentIds(saved).includes(id))) throw Error('Recent match was not indexed')
  }
  return { raw, expired: keys.slice(8) }
}

function sameStats<T extends object>(expected: T, saved: T) {
  return !!saved && (Object.keys(expected) as (keyof T)[]).every(key => expected[key] === saved[key])
}

function sameRows<T extends object>(expected: T[], saved: T[]) {
  return Array.isArray(saved) && expected.length === saved.length &&
    expected.every((row, i) => sameStats(row, saved[i]))
}

// After JSON round-tripping the batting order and XI have separate copies.
// The simulator reads the striker from one and the bowler from the other.
function playable(p: Player) {
  return typeof p.id === 'string' && !!p.id && typeof p.name === 'string' && !!p.name &&
    typeof p.role === 'string' && (p.bowl_type == null || typeof p.bowl_type === 'string') &&
    (p.skill_description == null || typeof p.skill_description === 'string') &&
    [p.bat_avg, p.bat_sr, p.bat_vs_spin, p.bat_vs_pace, p.form, p.stamina].every(Number.isFinite) &&
    p.stamina > 0 && (p.bowl_avg == null || Number.isFinite(p.bowl_avg)) &&
    (p.bowl_economy == null || Number.isFinite(p.bowl_economy))
}

// Check the log, animation time and audio inputs even when the score adds up.
function replayable(e: Delivery) {
  return e.label === `${e.over}.${e.ball}` && typeof e.commentary === 'string' &&
    (e.deep === undefined || typeof e.deep === 'boolean') &&
    typeof e.delivery_type === 'string' && typeof e.sector === 'string' &&
    Number.isFinite(e.speed_kmh) && e.speed_kmh > 0 && Number.isFinite(e.pressure_index) &&
    Number.isFinite(e.landing?.x) && Number.isFinite(e.landing?.z) &&
    typeof e.call === 'string' && Object.hasOwn(lines, e.call) &&
    Number.isInteger(e.variant) && e.variant >= 0 && e.variant < lines[e.call].length &&
    (e.cue === undefined || !!script(e.cue)) && tacticChoices.field.includes(e.field)
}

// Rebuild the card from recorded outcomes. Old games retain their decisions
// even when the current engine would produce a different shot from the seed.
function consistentFrame(m: MatchSetup, opening: Frame, saved: Frame) {
  if (saved.side !== opening.side || saved.teamName !== opening.teamName || saved.target !== opening.target
    || !Array.isArray(saved.events) || !Array.isArray(saved.schedule) || saved.schedule.length !== m.total_overs) return false
  // A captain may reorder the attack. Only an explicitly selected keeper
  // rules out an older schedule that predates the keeper picker.
  const attack = opposite(saved.side)
  const keeper = attack === 'A' ? m.keeper_a : m.keeper_b
  const plan = attack === 'A' ? m.bowling_plan_a : m.bowling_plan_b
  const xi = team(m, attack)
  const players = new Map(xi.map(p => [p.id, p.name]))
  const allocated = new Map<string, number>()
  for (let i = 0; i < saved.schedule.length; i++) {
    const id = saved.schedule[i]
    const count = (allocated.get(id) ?? 0) + 1
    if (!players.has(id) || id === keeper?.id || id === saved.schedule[i - 1] ||
      count > Math.ceil(m.total_overs / 5)) return false
    allocated.set(id, count)
  }
  if (plan?.length && m.total_overs > 1 && plan.some(p => (allocated.get(p.player_id) ?? 0) !== p.overs)) return false

  let card = opening, done = false
  for (const e of saved.events) {
    const out = e.outcome === 'W'
    if (done || e.batter !== card.batting[card.striker].name || e.non_striker !== card.batting[card.partner].name
      || e.bowler !== players.get(saved.schedule[e.over]) || e.free_hit !== card.freeHit
      || !replayable(e)
      || !['0','1','2','3','4','6','W','WD','NB','B','LB'].includes(e.outcome)
      || e.is_wicket !== out || (out && card.freeHit && e.wicket_type !== 'Run out')
      || (out ? !isWicketType(e.wicket_type) : e.wicket_type != null)
      || !validFielder(e.wicket_type, e.bowler, e.fielder)
      || (e.fielder !== undefined && !xi.some(p => p.name === e.fielder))) return false
    const next = scoreDelivery(m, card, e.bowler, e.outcome, e.wicket_type)
    card = next.f
    done = next.done
    if (e.over !== next.over || e.ball !== next.ball || e.runs !== next.runs
      || e.score !== card.score || e.wickets !== card.wickets) return false
  }
  return saved.score === card.score && saved.wickets === card.wickets && saved.balls === card.balls &&
    saved.overs === card.overs && saved.freeHit === card.freeHit && saved.partnership === card.partnership &&
    saved.striker === card.striker && saved.partner === card.partner && sameStats(card.extras, saved.extras) &&
    sameRows(card.batting, saved.batting) && sameRows(card.bowling, saved.bowling)
}

// Only restore games that can supply a valid next bowler, batting pair and
// replay stream. Keep older v1 records that predate optional visual fields.
function decodeGame(id: string, raw: string): Game | null {
  try {
    const g: Game = JSON.parse(raw)
    if (g?.version !== 1 || g.id !== id || !g.tactics || !Number.isFinite(g.seed) || !Number.isFinite(g.initialSeed)
      || !['playing','break','complete'].includes(g.state)
      || !Array.isArray(g.innings) || ![1,2].includes(g.innings.length)) return null
    if (!['match','tournament','daily'].includes(g.mode) || (g.showcase !== undefined && !takes.includes(g.showcase))
      || !tacticChoices.field.includes(g.tactics.field) || !tacticChoices.intent.includes(g.tactics.intent)
      || !tacticChoices.length.includes(g.tactics.length)) return null
    if (g.captaincy !== undefined && (g.showcase || !g.captaincy || !['A','B'].includes(g.captaincy.side)
      || !['Easy','Standard','Hard'].includes(g.captaincy.difficulty))) return null
    const m = g.setup, limit = m.total_overs
    if (typeof m.format !== 'string' || !Object.hasOwn(formats, m.format) || !knownConditions(m)
      || limit !== (g.mode === 'daily' ? 1 : formats[m.format])
      || (m.stadium != null && (typeof m.stadium.name !== 'string' || !Number.isFinite(m.stadium.avg_first_innings_score)))
      || (m.toss_winner != null && !['A','B'].includes(m.toss_winner))
      || (m.toss_decision != null && !['bat','bowl'].includes(m.toss_decision))
      || typeof m.team_a_name !== 'string' || typeof m.team_b_name !== 'string') return null
    for (const side of ['A','B'] as const) {
      const xi = team(m, side), order = batting(m, side)
      if (xi.length !== 11 || order.length !== 11 || new Set(order.map(p => p.id)).size !== 11
        || !xi.every(playable) || !order.every(p => playable(p) && xi.some(x => x.id === p.id && x.name === p.name))) return null
    }
    // Validate both bowling plans up front. A broken second attack would
    // otherwise load successfully and throw only when starting the chase.
    const opening = createGame(m, id, g.initialSeed, g.mode)
    if (g.venueModel !== undefined && (g.venueModel !== 1 || opening.venueModel !== 1)) return null
    const [first, second] = g.innings
    if (!consistentFrame(m, current(opening), first)) return null
    if (second) {
      if (g.mode === 'daily' || (first.balls < limit * 6 && first.wickets < 10)) return null
      const chase = startChase({ ...opening, state: 'break', innings: [first] })
      if (!consistentFrame(m, current(chase), second)) return null
    }
    const f = current(g)
    const done = f.balls === limit * 6 || f.wickets === 10 || (f.target && f.score >= f.target)
    if (g.state !== (done ? f.target ? 'complete' : 'break' : 'playing')) return null
    return g
  } catch { return null }
}

function resumable(g: Game) {
  return g.state !== 'complete' && (g.mode !== 'tournament' || loadCup()?.fixtures.some(f => f.id === g.id && !f.score))
}

function readGame(id: string): Game | null {
  const pending = memory?.id === id ? memory : undefined
  try {
    const raw = localStorage.getItem(prefix + id)
    if (!raw || (pending && sessions.get(pending.setup)?.raw === raw)) return pending ?? null
    const game = decodeGame(id, raw)
    if (!game) return pending ?? null
    // A different, valid saved game supersedes this tab's failed write.
    if (pending) memory = undefined
    sessions.set(game.setup, { game, raw })
    return game
  } catch { return pending ?? null }
}

export function persisted(id?: string): Game | null {
  if (id) return readGame(id)
  if (memory) {
    const game = readGame(memory.id)
    if (game && resumable(game)) return game
  }
  try {
    for (const key of recentIds()) {
      const g = readGame(key)
      if (g && resumable(g)) return g
    }
  } catch { /* Private browsing can deny storage. */ }
  return null
}

// The engine appends immutable events. Even within one session never let an
// older frame replace a delivery (including wides), a chase or a final result.
function continues(previous: Game, next: Game) {
  if (previous.state === 'complete') return previous === next || JSON.stringify(previous) === JSON.stringify(next)
  return previous.innings.length <= next.innings.length && previous.innings.every((frame, i) =>
    frame.events.every((event, j) => event === next.innings[i].events[j]))
}

export function saveGame(g: Game): 'saved' | 'conflict' | 'unavailable' {
  const session = sessions.get(g.setup)
  const previous = session?.game.id === g.id ? session : undefined
  if (previous && !continues(previous.game, g)) return 'conflict'
  const pending = memory
  if (pending?.id === g.id && pending.setup !== g.setup && readGame(g.id) === pending) return 'conflict'
  let baseline = previous?.raw ?? null
  try {
    const key = prefix + g.id
    const value = JSON.stringify(g)
    const raw = localStorage.getItem(key) ?? null
    // Compare against what this session actually loaded or saved. A stale
    // tab can skip a whole innings and still have the wrong delivery history.
    if (raw && raw !== baseline && (previous || raw !== value) && decodeGame(g.id, raw)) return 'conflict'
    if (raw !== value) localStorage.setItem(key, value)
    baseline = value
    let recent
    try {
      recent = promote(g.id)
    } catch (error) {
      // Undo a new, unindexed record without removing an existing score or
      // a replacement from another tab. No older replay has been evicted yet.
      const saved = localStorage.getItem(key)
      if (saved && saved !== value) return 'conflict'
      if (raw === null && saved === value) {
        localStorage.removeItem(key)
        baseline = null
      }
      throw error
    }
    const saved = localStorage.getItem(key)
    if (!saved) throw Error('Match was not saved')
    if (saved !== value) return 'conflict'
    if (recent.expired.length && localStorage.getItem(index) === recent.raw) {
      for (const id of recent.expired) localStorage.removeItem(prefix + id)
    }
    sessions.set(g.setup, { game: g, raw: value })
    memory = undefined
    return 'saved'
  } catch {
    sessions.set(g.setup, { game: g, raw: baseline })
    memory = g
    return 'unavailable'
  }
}
export function remember(g: Game) {
  return saveGame(g) === 'saved'
}
export function launch(setup: MatchSetup, mode: Mode = 'match', seed = Math.floor(Math.random() * 4294967296), captaincy?: Game['captaincy']) {
  const opening = createGame(setup, uuid(), seed, mode)
  const g = captaincy ? setCaptaincy(opening, captaincy) : opening
  remember(g)
  return '/match/' + g.id
}
export function daily() {
  const day = Math.floor((Date.now() + 19800000) / 86400000)
  const teams = ['MI','CSK','RCB','KKR','DC','RR','LSG','GT','SRH','PBKS']
  const setup = quickSetup(teams[day % 10], teams[(day + 3) % 10], 'T5', day % 6)
  // Keep the daily challenge's opening pair stable across changes to Quick Match.
  return launch({ ...setup, batting_order_a: setup.team_a, batting_order_b: setup.team_b }, 'daily', (day * 2654435761) >>> 0,
    {side:'A',difficulty:'Standard'})
}

export function inningsCard({teamName, score, wickets, overs, batting, bowling, extras, events}: Frame): InningsCard {
  const dismissals: ScorecardDismissal[] = []
  for (const e of events) {
    if (e.is_wicket && isWicketType(e.wicket_type)) {
      dismissals.push({
        batter: e.batter, type: e.wicket_type, bowler: e.bowler, score: e.score, label: e.label,
        ...(e.fielder ? { fielder: e.fielder } : {}),
      })
    }
  }
  return { teamName, score, wickets, overs, batting, bowling, extras, dismissals }
}

export function snapshot(g: Game): SavedMatch | null {
  const r = result(g), m = g.setup
  if (!r || !g.finishedAt || g.innings.length !== 2) return null
  const innings: [InningsCard, InningsCard] = [inningsCard(g.innings[0]), inningsCard(g.innings[1])]
  return {
    id: g.id, playedAt: g.finishedAt, format: m.format, stadium: m.stadium?.name ?? '',
    teamAName: m.team_a_name, teamBName: m.team_b_name, winnerName: r.winner,
    margin: r.margin, potm: computePlayerOfMatch(innings, r.winner), innings,
  }
}
export function summary(g: Game) {
  const f = current(g)
  return `${f.teamName} · ${f.score}/${f.wickets} (${f.overs})`
}
