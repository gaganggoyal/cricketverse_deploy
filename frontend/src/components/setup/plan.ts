import type { BowlerAllocation, MatchSetup, Player } from '@/types'
import { MAX_OVERS_PER_BOWLER } from '@/types'
import { autoAssignOvers } from '@/lib/localSim'
import { formats } from '@/game/engine'

export const stages = [
  ['Match', '/setup'],
  ['Teams', '/setup/teams'],
  ['Captains', '/setup/captain'],
  ['Batting', '/setup/batting-order'],
  ['Overs', '/setup/bowling-overs'],
  ['Bowling', '/setup/bowling-order'],
  ['Review', '/setup/review'],
  ['Toss', '/setup/toss'],
] as const

export const pitchNames = {
  flat: 'Flat', spin: 'Turning', seam: 'Green seamer', dusty: 'Dusty',
  damp: 'Damp', bouncy: 'Hard & bouncy', neutral: 'Balanced',
}
export const timeNames = {
  morning: 'Morning', afternoon: 'Afternoon', evening: 'Day-night',
  night: 'Floodlit', overcast: 'Overcast', drizzle: 'Drizzle',
}

type Draft = Partial<MatchSetup>
export function squadIssue(s: Draft) {
  const a = s.team_a ?? [], b = s.team_b ?? []
  if (a.length !== 11 || b.length !== 11) return 'Select eleven players on each side.'
  const players = [...a, ...b]
  if (new Set(players.map(p => p.id)).size !== 22 || new Set(players.map(p => p.name)).size !== 22)
    return 'Each player can only appear once in this match.'
  if (!s.team_a_name?.trim() || !s.team_b_name?.trim()) return 'Name both teams.'
  if (s.team_a_name.trim().toLowerCase() === s.team_b_name.trim().toLowerCase())
    return 'Give the teams different names.'
}

function sameXI(order: Player[] = [], ids: string[]) {
  return order.length === ids.length && new Set(order.map(p => p.id)).size === ids.length &&
    order.every(p => ids.includes(p.id))
}

function validPlan(plan: BowlerAllocation[] = [], team: Player[], overs: number, cap: number) {
  return plan.every(x => team.some(p => p.id === x.player_id) && Number.isInteger(x.overs) && x.overs > 0 && x.overs <= cap) &&
    new Set(plan.map(x => x.player_id)).size === plan.length &&
    plan.reduce((total, x) => total + x.overs, 0) === overs
}

// The earliest incomplete screen is safe to visit, but later screens
// would read a stale or partial lineup from an edited draft.
export function availableStage(s: Draft) {
  if (!s.format || !s.total_overs || formats[s.format] !== s.total_overs || !s.stadium?.name ||
      !s.pitch || !pitchNames[s.pitch] || !s.time_of_play || !timeNames[s.time_of_play]) return 0
  if (squadIssue(s)) return 1
  const a = s.team_a!, b = s.team_b!
  if (!a.some(p => p.id === s.captain_a?.id) || !b.some(p => p.id === s.captain_b?.id)) return 2
  if (!sameXI(s.batting_order_a, a.map(p => p.id)) || !sameXI(s.batting_order_b, b.map(p => p.id))) return 3
  const cap = MAX_OVERS_PER_BOWLER[s.format]
  if (!validPlan(s.bowling_plan_a, a, s.total_overs, cap) || !validPlan(s.bowling_plan_b, b, s.total_overs, cap)) return 4
  if (!sameXI(s.bowling_order_a, s.bowling_plan_a!.map(x => x.player_id)) ||
      !sameXI(s.bowling_order_b, s.bowling_plan_b!.map(x => x.player_id))) return 5
  return 7
}

export function fillLineups(s: Draft): MatchSetup {
  if (availableStage(s) < 2) throw Error('Complete match conditions and teams first.')
  const overs = s.total_overs!, cap = MAX_OVERS_PER_BOWLER[s.format!]
  function fill(team: Player[], captain?: Player | null, batting?: Player[], plan?: BowlerAllocation[], order?: Player[]) {
    // Keep every valid manual choice, including order when only quotas changed.
    const allocations = plan && validPlan(plan, team, overs, cap) ? plan : autoAssignOvers(team, cap, overs)
    const ids = allocations.map(x => x.player_id)
    return {
      captain: team.find(p => p.id === captain?.id) ?? team[0],
      batting: batting && sameXI(batting, team.map(p => p.id)) ? batting : team,
      allocations,
      bowling: order && sameXI(order, ids) ? order : ids.map(id => team.find(p => p.id === id)!),
    }
  }
  const a = fill(s.team_a!, s.captain_a, s.batting_order_a, s.bowling_plan_a, s.bowling_order_a)
  const b = fill(s.team_b!, s.captain_b, s.batting_order_b, s.bowling_plan_b, s.bowling_order_b)
  return {
    ...s, format: s.format!, total_overs: overs, stadium: s.stadium!, pitch: s.pitch!, time_of_play: s.time_of_play!,
    team_a: s.team_a!, team_b: s.team_b!, team_a_name: s.team_a_name!.trim(), team_b_name: s.team_b_name!.trim(),
    captain_a: a.captain, captain_b: b.captain, batting_order_a: a.batting, batting_order_b: b.batting,
    bowling_plan_a: a.allocations, bowling_plan_b: b.allocations, bowling_order_a: a.bowling, bowling_order_b: b.bowling,
    toss_winner: null, toss_decision: null,
  }
}
