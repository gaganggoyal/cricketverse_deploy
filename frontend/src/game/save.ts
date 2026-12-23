import { v4 as uuid } from 'uuid'
import { computePlayerOfMatch, type InningsCard, type SavedMatch } from '@/lib/matchHistory'
import { batting, createGame, current, formats, opposite, team, quickSetup, result, scoreDelivery, startChase, type Frame, type Game, type Mode } from './engine'
import { loadCup } from './cup'
import type { MatchSetup } from '@/types'

const prefix = 'quickcric.tv.'
const index = prefix + 'recent'
let memory: Game | undefined

// A malformed index should not hide every other match on this device.
function recentIds(): string[] {
  const raw = localStorage.getItem(index)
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

function sameStats<T extends object>(expected: T, saved: T) {
  return !!saved && (Object.keys(expected) as (keyof T)[]).every(key => expected[key] === saved[key])
}

function sameRows<T extends object>(expected: T[], saved: T[]) {
  return Array.isArray(saved) && expected.length === saved.length &&
    expected.every((row, i) => sameStats(row, saved[i]))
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
  const players = new Map(team(m, attack).map(p => [p.id, p.name]))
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
      || !Number.isFinite(e.landing?.x) || !Number.isFinite(e.landing?.z)
      || !['0','1','2','3','4','6','W','WD','NB','B','LB'].includes(e.outcome)
      || e.is_wicket !== out || (out && card.freeHit && e.wicket_type !== 'Run out')
      || (out ? !['Caught','Bowled','LBW','Run out','Stumped'].includes(e.wicket_type ?? '') : e.wicket_type != null)) return false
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
function readGame(id: string): Game | null {
  try {
    const g: Game = JSON.parse(localStorage.getItem(prefix + id) || 'null')
    if (g?.version !== 1 || g.id !== id || !g.tactics || !Number.isFinite(g.seed) || !Number.isFinite(g.initialSeed)
      || !['playing','break','complete'].includes(g.state)
      || !Array.isArray(g.innings) || ![1,2].includes(g.innings.length)) return null
    const m = g.setup, limit = m.total_overs
    if (!Object.hasOwn(formats, m.format) || limit !== (g.mode === 'daily' ? 1 : formats[m.format])
      || typeof m.team_a_name !== 'string' || typeof m.team_b_name !== 'string') return null
    for (const side of ['A','B'] as const) {
      const xi = team(m, side), order = batting(m, side)
      if (xi.length !== 11 || order.length !== 11 || new Set(order.map(p => p.id)).size !== 11
        || !xi.every(p => p.id && p.name) || !order.every(p => xi.some(x => x.id === p.id && x.name === p.name))) return null
    }
    // Validate both bowling plans up front. A broken second attack would
    // otherwise load successfully and throw only when starting the chase.
    const opening = createGame(m, id, g.initialSeed, g.mode)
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

export function persisted(id?: string): Game | null {
  // Only prefer memory if saving failed. A second tab may have advanced play.
  if (memory && (id ? memory.id === id : resumable(memory))) return memory
  if (id) return readGame(id)
  try {
    for (const key of recentIds()) {
      const g = readGame(key)
      if (g && resumable(g)) return g
    }
  } catch { /* Private browsing can deny storage. */ }
  return null
}
export function remember(g: Game) {
  memory = g
  try {
    const old = recentIds()
    const keys = [g.id, ...old.filter(id => id !== g.id)]
    // Keep the previous set intact if quota or privacy settings block a write.
    localStorage.setItem(prefix + g.id, JSON.stringify(g))
    const next = JSON.stringify(keys.slice(0, 8))
    if (next !== localStorage.getItem(index)) localStorage.setItem(index, next)
    memory = undefined
    for (const key of keys.slice(8)) localStorage.removeItem(prefix + key)
    return true
  } catch { return false }
}
export function launch(setup: MatchSetup, mode: Mode = 'match', seed = Math.floor(Math.random() * 4294967296)) {
  const g = createGame(setup, uuid(), seed, mode)
  remember(g)
  return '/match/' + g.id
}
export function daily() {
  const day = Math.floor((Date.now() + 19800000) / 86400000)
  const teams = ['MI','CSK','RCB','KKR','DC','RR','LSG','GT','SRH','PBKS']
  return launch(quickSetup(teams[day % 10], teams[(day + 3) % 10], 'T5', day % 6), 'daily', (day * 2654435761) >>> 0)
}
export function snapshot(g: Game): SavedMatch | null {
  const r = result(g), m = g.setup
  if (!r || !g.finishedAt || g.innings.length !== 2) return null
  const innings = g.innings.map(({teamName, score, wickets, overs, batting, bowling, extras}) =>
    ({ teamName, score, wickets, overs, batting, bowling, extras })) as [InningsCard, InningsCard]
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
