// Shared scorecard contract for local saves and the account history API.
export interface ScorecardBatRow {
  name: string
  runs: number
  balls: number
  fours: number
  sixes: number
  out: boolean
}

export interface ScorecardBowlRow {
  name: string
  overs: string
  runs: number
  wickets: number
  economy: number
}

const wicketTypes = ['Caught', 'Bowled', 'LBW', 'Run out', 'Stumped'] as const
export interface ScorecardDismissal {
  batter: string
  type: typeof wicketTypes[number]
  bowler: string
  fielder?: string
  score: number
  label: string
}

export interface InningsCard {
  extras?: { WD: number; NB: number; B: number; LB: number }
  // In delivery order. Legacy summaries only recorded each batter's out flag.
  dismissals?: ScorecardDismissal[]
  teamName: string
  score: number
  wickets: number
  overs: string
  batting: ScorecardBatRow[]
  bowling: ScorecardBowlRow[]
}

export interface SavedMatch {
  id: string
  playedAt: string           // ISO date
  format: string
  stadium: string
  teamAName: string
  teamBName: string
  winnerName: string         // resolved team name, or 'Match tied'
  margin: string
  potm: { name: string; line: string } | null
  innings: [InningsCard, InningsCard]
}

const count = (n: number) => Number.isSafeInteger(n) && n >= 0
const text = (s: string) => typeof s === 'string'

export function isWicketType(type: unknown): type is ScorecardDismissal['type'] {
  return wicketTypes.some(t => t === type)
}

export function validFielder(type: string | undefined, bowler: string, fielder?: string) {
  return fielder === undefined || ((type === 'Caught' || type === 'Run out' || type === 'Stumped')
    && text(fielder) && !!fielder.trim() && fielder !== bowler)
}

function validDismissals(c: InningsCard) {
  const { dismissals } = c
  if (dismissals === undefined) return true
  if (!Array.isArray(dismissals) || dismissals.length !== c.wickets || !/^\d+\.[0-5]$/.test(c.overs)) return false
  const [overs, balls] = c.overs.split('.').map(Number)
  const out = new Set(c.batting.filter(b => b.out).map(b => b.name))
  let previousBall = 0, previousScore = 0
  for (const d of dismissals) {
    if (!d || !out.delete(d.batter) || !isWicketType(d.type) || !validFielder(d.type, d.bowler, d.fielder)
      || !c.bowling.some(b => b.name === d.bowler) || !count(d.score) || d.score < previousScore || d.score > c.score
      || !text(d.label) || !/^\d+\.[1-6]$/.test(d.label)) return false
    // A wicket on 4.6 completes 5.0 overs on the innings card.
    const [over, ball] = d.label.split('.').map(Number)
    const delivery = over * 6 + ball
    if (delivery <= previousBall || delivery > overs * 6 + balls) return false
    previousBall = delivery
    previousScore = d.score
  }
  return !out.size && c.bowling.every(b =>
    b.wickets === dismissals.filter(d => d.bowler === b.name && d.type !== 'Run out').length)
}

// Check each device and account snapshot independently so a broken
// scorecard cannot hide the other nine or crash the full innings table.
function validInnings(c: InningsCard) {
  return c && text(c.teamName) && text(c.overs)
    && count(c.score) && count(c.wickets) && c.wickets <= 10
    && Array.isArray(c.batting) && c.batting.every(b =>
      b && text(b.name) && [b.runs, b.balls, b.fours, b.sixes].every(count) && typeof b.out === 'boolean')
    && Array.isArray(c.bowling) && c.bowling.every(b =>
      b && text(b.name) && text(b.overs) && count(b.runs) && count(b.wickets) && Number.isFinite(b.economy))
    && validDismissals(c)
    && (c.extras == null || ([c.extras.WD, c.extras.NB, c.extras.B, c.extras.LB].every(count)
      && Object.values(c.extras).every(count)))
}

export function validMatch(m: SavedMatch) {
  return m && text(m.id) && /^[A-Za-z0-9_-]+$/.test(m.id)
    && text(m.playedAt) && Number.isFinite(Date.parse(m.playedAt))
    && [m.teamAName, m.teamBName, m.format, m.stadium, m.winnerName, m.margin].every(text)
    && (m.potm == null || (text(m.potm.name) && text(m.potm.line)))
    && Array.isArray(m.innings) && m.innings.length === 2 && m.innings.every(validInnings)
}

export function rowToSaved(row: any): SavedMatch {
  return {
    id: row.id,
    playedAt: row.played_at,
    format: row.format ?? '',
    stadium: row.stadium ?? '',
    teamAName: row.team_a_name ?? 'Team A',
    teamBName: row.team_b_name ?? 'Team B',
    winnerName: row.winner_name ?? '',
    margin: row.margin ?? '',
    potm: row.potm ?? null,
    innings: row.innings,
  }
}

// user_id is no longer sent: the API derives it from the session cookie.
export function savedToRow(m: SavedMatch) {
  return {
    id: m.id,
    played_at: m.playedAt,
    format: m.format,
    stadium: m.stadium,
    team_a_name: m.teamAName,
    team_b_name: m.teamBName,
    winner_name: m.winnerName,
    margin: m.margin,
    potm: m.potm,
    innings: m.innings,
  }
}
