import { v4 as uuid } from 'uuid'
import { computePlayerOfMatch, type InningsCard, type SavedMatch } from '@/lib/matchHistory'
import { createGame, current, quickSetup, result, type Game, type Mode } from './engine'
import { loadCup } from './cup'
import type { MatchSetup } from '@/types'

const prefix = 'quickcric.tv.'
const index = prefix + 'recent'
let memory: Game | undefined

export function persisted(id?: string): Game | null {
  if (id && memory?.id === id) return memory
  try {
    const ids: string[] = id ? [id] : JSON.parse(localStorage.getItem(index) || '[]')
    for (const key of ids) {
      const g = JSON.parse(localStorage.getItem(prefix + key) || 'null')
      if (!id && g?.mode === 'tournament' && !loadCup()?.fixtures.some(f=>f.id===key && !f.score)) continue
      if (g?.version === 1 && g.id === key && g.innings?.length && (id || g.state !== 'complete')) return g
    }
  } catch { /* Private browsing can deny storage. */ }
  return null
}
export function remember(g: Game) {
  memory = g
  try {
    const old: string[] = JSON.parse(localStorage.getItem(index) || '[]')
    const keys = [g.id, ...old.filter(id => id !== g.id)]
    for (const key of keys.slice(8)) localStorage.removeItem(prefix + key)
    localStorage.setItem(prefix + g.id, JSON.stringify(g))
    localStorage.setItem(index, JSON.stringify(keys.slice(0, 8)))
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
