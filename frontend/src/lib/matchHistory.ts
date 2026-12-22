// ─────────────────────────────────────────────────────────────────
// Match history + scorecard snapshots.
// Signed-in users get their history in MySQL (match_history table, see
// database/mysql/001_schema.sql) so it follows the account across
// devices. localStorage remains as the fallback — signed-out sessions
// and any API failure degrade to device-local history instead of losing
// the match.
// ─────────────────────────────────────────────────────────────────
import { ApiError, auth, fetchMatchHistory, lastHistoryOwner, saveMatchHistory, type SessionUser } from '@/lib/api'
import { InningsState } from '@/types'

import { type InningsCard, type SavedMatch, rowToSaved, savedToRow, validMatch } from './scorecard'
export type { ScorecardBatRow, ScorecardBowlRow, InningsCard, SavedMatch } from './scorecard'

const KEY = 'quickcric_matches'
const MAX = 10

function mostRecent<T extends SavedMatch>(matches: T[]) {
  const sorted = matches.filter(validMatch).sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
  const unique = new Map<string, T>()
  for (const match of sorted) {
    if (!unique.has(match.id)) unique.set(match.id, match)
    if (unique.size === MAX) break
  }
  return Array.from(unique.values())
}

// ── localStorage fallback ─────────────────────────────────────────
type Pending = SavedMatch & { pendingAccount?: string }

function localGet(): Pending[] {
  if (typeof window === 'undefined') return []
  try {
    const raw = localStorage.getItem(KEY)
    const list = raw ? JSON.parse(raw) : []
    if (!Array.isArray(list)) return []
    // The ten-card history limit applies to guest results and to the UI.
    // Unacknowledged uploads must survive activity by other accounts.
    const pending = new Map<string, Pending>()
    const guests: Pending[] = []
    for (const m of list) {
      if (!validMatch(m)) continue
      if (m.pendingAccount == null) guests.push(m)
      else if (typeof m.pendingAccount === 'string') {
        const key = JSON.stringify([m.pendingAccount, m.id])
        const prior = pending.get(key)
        if (!prior || Date.parse(prior.playedAt) < Date.parse(m.playedAt)) pending.set(key, m)
      }
    }
    return Array.from(pending.values()).concat(mostRecent(guests))
  } catch {
    return []
  }
}

function localSave(match: Pending) {
  if (typeof window === 'undefined') return
  try {
    const list = localGet().filter(m => m.id !== match.id || m.pendingAccount !== match.pendingAccount)
    const pending = list.filter(m => m.pendingAccount != null)
    const guests = list.filter(m => m.pendingAccount == null)
    localStorage.setItem(KEY, JSON.stringify([match, ...pending, ...guests.slice(0, match.pendingAccount ? MAX : MAX-1)]))
  } catch {
    // Storage full/blocked — history is a nice-to-have, never break the result page.
  }
}

// Guest matches are adopted on first sign-in. After an upload starts, a
// retry belongs only to that account, even if its response was lost.
function visibleTo(account?: string): SavedMatch[] {
  return localGet().filter(m => m.pendingAccount == null || m.pendingAccount === account)
    .map(({ pendingAccount, ...match }) => match)
}

function sameRecord(a: SavedMatch, b: SavedMatch) {
  return a.id === b.id && a.playedAt === b.playedAt
}

function markPending(account: string, matches: SavedMatch[]) {
  try {
    const current = localGet()
    const pending = current.map(m => m.pendingAccount == null && matches.some(u => sameRecord(u, m))
      ? { ...m, pendingAccount: account } : m)
    if (pending.some((m, i) => m !== current[i])) localStorage.setItem(KEY, JSON.stringify(pending))
  } catch { /* Still try the server when local storage is full. */ }
}

// Another tab or a second match can write to the same key during upload.
// Remove only the records the API has acknowledged.
function removeUploaded(account: string, uploaded: SavedMatch[]) {
  try {
    const current = localGet()
    const pending = current.filter(m => (m.pendingAccount != null && m.pendingAccount !== account)
      || !uploaded.some(u => sameRecord(u, m)))
    if (pending.length === current.length) return
    if (pending.length) localStorage.setItem(KEY, JSON.stringify(pending))
    else localStorage.removeItem(KEY)
  } catch { /* The server upsert is safe to retry on the next read. */ }
}

async function upload(account: string, matches: SavedMatch[]): Promise<SavedMatch[]> {
  if (!matches.length) return []
  markPending(account, matches)
  try {
    const rows = matches.map(savedToRow)
    const response = await saveMatchHistory(rows.length === 1 ? rows[0] : rows, account)
    return response.saved === matches.length ? matches : []
  } catch (error) {
    // An oversized legacy record or a conflicting ID must not strand the
    // rest of the queue. Avoid extra requests during connectivity failures.
    if (matches.length > 1 && error instanceof ApiError && [400, 409].includes(error.status)) {
      const saved: SavedMatch[] = []
      for (const match of matches) saved.push(...await upload(account, [match]))
      return saved
    }
    return []
  }
}

export async function getMatchHistory(confirmed?: SessionUser, matchId?: string) {
  const user = confirmed ?? await auth.sessionUser().catch(() => undefined)
  // A bookmarked account result may be older than the ten recent cards.
  const localCards = () => visibleTo(user?.id).filter(m => matchId === undefined || m.id === matchId)
  if (!user) return { matches: localCards(), retry: user === undefined }
  const locals = localCards()
  const uploaded: SavedMatch[] = []
  for (let i = 0; i < locals.length; i += 100) {
    const batch = locals.slice(i, i + 100)
    const saved = await upload(user.id, batch)
    uploaded.push(...saved)
    if (!saved.length) break
  }
  try {
    const rows = await fetchMatchHistory(MAX, user.id, matchId)
    const remote = rows.filter(Boolean).map(rowToSaved)
    if (uploaded.length) removeUploaded(user.id, uploaded)
    return {
      matches: mostRecent([...localCards(), ...locals, ...remote]),
      retry: uploaded.length < locals.length,
    }
  } catch {
    return { matches: mostRecent([...localCards(), ...locals]), retry: true }
  }
}

export async function getSavedMatches(): Promise<SavedMatch[]> {
  return (await getMatchHistory()).matches
}

export async function saveMatch(match: SavedMatch): Promise<void> {
  // Commit before the first await in case of a refresh during the session check.
  const account = lastHistoryOwner()
  localSave({ ...match, pendingAccount: account })
  const user = await auth.sessionUser().catch(() => undefined)
  if (user && (!account || account === user.id)) {
    const uploaded = await upload(user.id, [match])
    if (uploaded.length) removeUploaded(user.id, uploaded)
  }
}

// Snapshot a live InningsState into a compact, serializable scorecard.
// Record insertion order follows first appearance at the crease, so the
// batting rows come out in true batting order.
export function inningsToCard(state: InningsState, teamName: string): InningsCard {
  return {
    teamName,
    score: state.score,
    wickets: state.wickets,
    overs: state.overs,
    batting: Object.values(state.batterStats).map(b => ({
      name: b.player.name,
      runs: b.runs, balls: b.balls, fours: b.fours, sixes: b.sixes, out: b.out,
    })),
    bowling: Object.values(state.bowlerStats).map(b => ({
      name: b.player.name,
      overs: b.overs, runs: b.runs, wickets: b.wickets, economy: b.economy,
    })),
  }
}

// Player of the Match, the way real matches award it: picked from the
// WINNING team, weighing batting and bowling impact together.
// A team's contributions live in two places: the batting rows of its own
// innings and the bowling rows of the opposition's innings.
export function computePlayerOfMatch(
  cards: [InningsCard, InningsCard],
  winnerName: string,
): { name: string; line: string } | null {
  const ownIdx = cards.findIndex(c => c.teamName === winnerName)
  // Tie or unknown winner: consider everyone.
  const battingPool = ownIdx === -1 ? cards.flatMap(c => c.batting) : cards[ownIdx].batting
  const bowlingPool = ownIdx === -1 ? cards.flatMap(c => c.bowling) : cards[1 - ownIdx].bowling

  const points = new Map<string, number>()
  const batPts = new Map<string, number>()
  const bowlPts = new Map<string, number>()
  const batLine = new Map<string, string>()
  const bowlLine = new Map<string, string>()

  for (const b of battingPool) {
    const sr = b.balls > 0 ? (b.runs / b.balls) * 100 : 0
    let pts = b.runs + b.fours + b.sixes * 2
    if (b.balls >= 10 && sr >= 150) pts += 10
    if (b.runs >= 50) pts += 10
    points.set(b.name, (points.get(b.name) ?? 0) + pts)
    batPts.set(b.name, pts)
    if (b.balls > 0) batLine.set(b.name, `${b.runs}${b.out ? '' : '*'} (${b.balls})`)
  }
  for (const b of bowlingPool) {
    const oversFloat = parseFloat(b.overs) || 0
    let pts = b.wickets * 25
    if (oversFloat >= 2 && b.economy > 0 && b.economy < 6) pts += 10
    points.set(b.name, (points.get(b.name) ?? 0) + pts)
    bowlPts.set(b.name, pts)
    if (oversFloat > 0) bowlLine.set(b.name, `${b.wickets}/${b.runs} (${b.overs} ov)`)
  }

  let best: { name: string; pts: number } | null = null
  points.forEach((pts, name) => {
    if (!best || pts > best.pts) best = { name, pts }
  })
  if (!best) return null
  const { name } = best as { name: string; pts: number }

  // Cite what actually won the award: a bowler's 2* (2) with the bat (or a
  // batter's wicketless over) is noise, not a citation. Keep a discipline's
  // figures only if it contributed meaningfully — or if it's all there is.
  const bat = batLine.get(name)
  const bowl = bowlLine.get(name)
  const batMeaningful = (batPts.get(name) ?? 0) >= 15
  const bowlMeaningful = (bowlPts.get(name) ?? 0) > 0
  const parts: string[] = []
  if (bat && (batMeaningful || !bowlMeaningful)) parts.push(bat)
  if (bowl && (bowlMeaningful || !batMeaningful)) parts.push(bowl)
  const line = parts.join(' · ') || bat || bowl || ''
  return { name, line }
}
