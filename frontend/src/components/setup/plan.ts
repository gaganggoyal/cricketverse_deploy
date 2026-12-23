import type { BowlerAllocation, MatchSetup, Player } from '@/types'
import { MAX_OVERS_PER_BOWLER } from '@/types'
import { autoAssignOvers } from '@/lib/localSim'
import { suggestedBattingOrder } from '@/game/battingOrder'
import { formats } from '@/game/engine'
import { teamRoles, type TeamRoles } from '@/game/roles'

export const stages = [
  ['Match', '/setup'],
  ['Teams', '/setup/teams'],
  ['Roles', '/setup/captain'],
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

// A substitution only invalidates the departing player's assignments. Keep
// the other batters in order and place new players at the end for review.
export function editXI(s: Draft, side: 'a' | 'b', players: Player[], name: string): Draft {
  const selected = (p?: Player | null) => players.find(x => x.id === p?.id) ?? null
  const batting = (s[`batting_order_${side}`] ?? []).filter(selected)
  if (batting.length) batting.push(...players.filter(p => !batting.some(b => b.id === p.id)))
  return {
    ...s,
    [`team_${side}`]: players,
    [`team_${side}_name`]: name,
    [`captain_${side}`]: selected(s[`captain_${side}`]),
    [`vice_captain_${side}`]: selected(s[`vice_captain_${side}`]),
    [`keeper_${side}`]: selected(s[`keeper_${side}`]),
    [`batting_order_${side}`]: batting,
    [`bowling_order_${side}`]: s[`bowling_order_${side}`]?.filter(selected),
    [`bowling_plan_${side}`]: s[`bowling_plan_${side}`]?.filter(x => players.some(p => p.id === x.player_id)),
    toss_winner: null, toss_decision: null,
  }
}

// The roles and overs screens both read the saved allocations. Discard only
// rows the controls cannot edit and keep partial, legal assignments intact.
export function recoverAllocations(s: Draft): Draft {
  const cap = s.format && MAX_OVERS_PER_BOWLER[s.format]
  const total = s.total_overs
  if (!cap || !total) return s
  const recover = (plan: BowlerAllocation[] | undefined, team: Player[] = []) => {
    if (plan === undefined) return plan
    if (!Array.isArray(plan) || !Array.isArray(team)) return []
    if (!plan.length) return plan
    let remaining = total
    const unused = new Set(team.map(p => p.id))
    const kept = plan.filter(row => {
      if (!row || !Number.isInteger(row.overs) || row.overs <= 0 || row.overs > cap ||
        row.overs > remaining || !unused.has(row.player_id)) return false
      unused.delete(row.player_id)
      remaining -= row.overs
      return true
    })
    return kept.length === plan.length ? plan : kept
  }
  const a = recover(s.bowling_plan_a, s.team_a), b = recover(s.bowling_plan_b, s.team_b)
  return a === s.bowling_plan_a && b === s.bowling_plan_b ? s : {...s, bowling_plan_a: a, bowling_plan_b: b}
}

function completePlan(plan: BowlerAllocation[] = [], keeper: Player, overs: number) {
  return !plan.some(x => x.player_id === keeper.id) && plan.reduce((total, x) => total + x.overs, 0) === overs
}

function validRoles(roles: TeamRoles, captain?: Player | null, vice?: Player | null, keeper?: Player | null) {
  // Drafts saved before these two roles were added still have valid defaults.
  return captain?.id === roles.captain.id && (!vice || vice.id === roles.viceCaptain.id) &&
    (!keeper || keeper.id === roles.keeper.id)
}

// Preserve a partial allocation (for example, after moving a bowler to keeper).
// The automatic plan totals the full innings, so its spare slots always suffice.
function fillOvers(plan: BowlerAllocation[] = [], bowlers: Player[], overs: number, cap: number) {
  const kept = plan.filter(x => bowlers.some(p => x.player_id === p.id))
  let left = overs - kept.reduce((sum, x) => sum + x.overs, 0)
  const defaults = autoAssignOvers(bowlers, cap, overs)
  const totals = new Map(kept.map(x => [x.player_id, x.overs]))
  for (const x of defaults) {
    if (!left) break
    const given = totals.get(x.player_id) ?? 0
    const add = Math.min(left, Math.max(0, x.overs - given))
    totals.set(x.player_id, given + add)
    left -= add
  }
  return Array.from(totals, ([player_id, overs]) => ({ player_id, overs }))
}

// The earliest incomplete screen is safe to visit, but later screens
// would read a stale or partial lineup from an edited draft.
export function availableStage(s: Draft) {
  if (!s.format || !s.total_overs || formats[s.format] !== s.total_overs || !s.stadium?.name ||
      !s.pitch || !pitchNames[s.pitch] || !s.time_of_play || !timeNames[s.time_of_play]) return 0
  if (squadIssue(s)) return 1
  const a = s.team_a!, b = s.team_b!
  const draft = recoverAllocations(s)
  const rolesA = teamRoles(draft, 'A'), rolesB = teamRoles(draft, 'B')
  if (!validRoles(rolesA, s.captain_a, s.vice_captain_a, s.keeper_a) ||
      !validRoles(rolesB, s.captain_b, s.vice_captain_b, s.keeper_b)) return 2
  if (!sameXI(s.batting_order_a, a.map(p => p.id)) || !sameXI(s.batting_order_b, b.map(p => p.id))) return 3
  if (draft !== s || !completePlan(s.bowling_plan_a, rolesA.keeper, s.total_overs) ||
      !completePlan(s.bowling_plan_b, rolesB.keeper, s.total_overs)) return 4
  if (!sameXI(s.bowling_order_a, s.bowling_plan_a!.map(x => x.player_id)) ||
      !sameXI(s.bowling_order_b, s.bowling_plan_b!.map(x => x.player_id))) return 5
  return 7
}

export function fillLineups(input: Draft): MatchSetup {
  const s = recoverAllocations(input)
  if (availableStage(s) < 2) throw Error('Complete match conditions and teams first.')
  const overs = s.total_overs!, cap = MAX_OVERS_PER_BOWLER[s.format!]
  function fill(side: 'A' | 'B', team: Player[], batting?: Player[], plan?: BowlerAllocation[], order?: Player[]) {
    // Keep every valid manual choice, including order when only quotas changed.
    const roles = teamRoles(s, side)
    const bowlers = team.filter(p => p.id !== roles.keeper.id)
    const allocations = fillOvers(plan, bowlers, overs, cap)
    const ids = allocations.map(x => x.player_id)
    const retained = (order ?? []).filter(p => ids.includes(p.id))
    const rotation = Array.from(new Set([...retained.map(p => p.id), ...ids]))
    return {
      ...roles,
      batting: batting && sameXI(batting, team.map(p => p.id)) ? batting : suggestedBattingOrder(team),
      allocations,
      bowling: rotation.map(id => team.find(p => p.id === id)!),
    }
  }
  const a = fill('A', s.team_a!, s.batting_order_a, s.bowling_plan_a, s.bowling_order_a)
  const b = fill('B', s.team_b!, s.batting_order_b, s.bowling_plan_b, s.bowling_order_b)
  return {
    ...s, format: s.format!, total_overs: overs, stadium: s.stadium!, pitch: s.pitch!, time_of_play: s.time_of_play!,
    team_a: s.team_a!, team_b: s.team_b!, team_a_name: s.team_a_name!.trim(), team_b_name: s.team_b_name!.trim(),
    captain_a: a.captain, captain_b: b.captain, vice_captain_a: a.viceCaptain, vice_captain_b: b.viceCaptain,
    keeper_a: a.keeper, keeper_b: b.keeper, batting_order_a: a.batting, batting_order_b: b.batting,
    bowling_plan_a: a.allocations, bowling_plan_b: b.allocations, bowling_order_a: a.bowling, bowling_order_b: b.bowling,
    toss_winner: s.toss_winner ?? null, toss_decision: s.toss_decision ?? null,
  }
}
