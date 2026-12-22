import { v4 as uuid } from 'uuid'
import { computePlayerOfMatch, type InningsCard, type SavedMatch } from '@/lib/matchHistory'
import { batting, createGame, current, formats, legal, opposite, overs, team, quickSetup, result, type Frame, type Game, type Mode } from './engine'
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

// Check the journal without simulating again. Old games retain their decisions
// even when the current engine would produce a different shot from the seed.
function consistentFrame(f: Frame, limit: number) {
  if (!Array.isArray(f.events) || !Array.isArray(f.batting)
    || f.striker === f.partner || typeof f.teamName !== 'string'
    || !f.batting[f.striker] || !f.batting[f.partner]
    || !f.batting.every(row => typeof row.name === 'string' && Number.isInteger(row.runs) && Number.isInteger(row.balls))
    || !f.extras || !Array.isArray(f.bowling)
    || f.bowling.some(b => !b.name || typeof b.overs !== 'string' || !Number.isFinite(b.economy))) return false
  let balls = 0, score = 0, wickets = 0
  for (const e of f.events) {
    if (e.over !== Math.floor(balls / 6) || e.ball !== balls % 6 + 1 || balls >= limit * 6
      || wickets >= 10 || (f.target && score >= f.target) || !e.batter || !e.bowler
      || !Number.isFinite(e.landing?.x) || !Number.isFinite(e.landing?.z)
      || !['0','1','2','3','4','6','W','WD','NB','B','LB'].includes(e.outcome)
      || !Number.isSafeInteger(e.runs) || e.runs < 0) return false
    balls += Number(legal(e.outcome))
    score += e.runs
    wickets += Number(e.outcome === 'W')
    if (e.score !== score || e.wickets !== wickets) return false
  }
  return f.score === score && f.wickets === wickets && f.balls === balls && f.overs === overs(balls)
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
      if (xi.length !== 11 || order.length !== 11 || !xi.every(p => p.id && p.name)
        || !order.every(p => xi.some(x => x.id === p.id))) return null
    }
    for (const f of g.innings) {
      if (!['A','B'].includes(f.side) || !consistentFrame(f, limit)
        || !Array.isArray(f.schedule) || f.schedule.length !== limit
        || !f.schedule.every(id => team(m, opposite(f.side)).some(p => p.id === id))) return null
    }
    const f = current(g)
    const first = g.innings[0]
    if (g.mode === 'daily') {
      if (g.innings.length !== 1 || f.target !== 12) return null
    } else if (first.target || (f !== first && (f.side === first.side || f.target !== first.score + 1
      || (first.balls < limit * 6 && first.wickets < 10)))) return null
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
