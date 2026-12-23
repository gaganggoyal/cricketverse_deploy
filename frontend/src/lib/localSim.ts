import type { BowlerAllocation, Player } from '@/types'

export const finishCost = (p: Player) =>
  (p.bowl_economy ?? 11) + (p.bowl_avg ?? 45) / 10 - (p.bowl_type === 'Fast' ? 1 : 0)

// Ranks bowlers by economy/average (lower is better) so overs go to the
// better bowlers first, then round-robins so no one gets all their overs
// bunched at the start. Used both as the wizard's smart default and as the
// local-sim's safety fallback when no plan was ever set.
export function autoAssignOvers(team: Player[], maxPerBowler: number, totalOvers: number): BowlerAllocation[] {
  const eligible = team.filter(p => p.role === 'Bowler' || p.role === 'All-rounder')
  const pool = (eligible.length * maxPerBowler >= totalOvers ? eligible : team)
    .slice()
    .sort((a, b) => {
      if (totalOvers > 1) return finishCost(a) - finishCost(b)
      const scoreA = (a.bowl_economy ?? 11) + (a.bowl_avg ?? 45) * 0.1
      const scoreB = (b.bowl_economy ?? 11) + (b.bowl_avg ?? 45) * 0.1
      return scoreA - scoreB
    })
  if (pool.length === 0) return []

  const oversGiven = new Map(pool.map(p => [p.id, 0]))
  let remaining = totalOvers
  let guard = 0
  while (remaining > 0 && guard++ < totalOvers * pool.length + 20) {
    const bowler = pool.find(p => (oversGiven.get(p.id) ?? 0) < maxPerBowler)
    if (!bowler) break // everyone capped out — plan is as full as the format allows
    oversGiven.set(bowler.id, (oversGiven.get(bowler.id) ?? 0) + 1)
    remaining--
    // Rotate this bowler to the back so overs spread out across the pool.
    pool.push(pool.splice(pool.indexOf(bowler), 1)[0])
  }
  const plan = Array.from(oversGiven.entries())
    .map(([player_id, overs]) => ({ player_id, overs }))
    .filter(a => a.overs > 0)
  // The last rotation only contains the bowlers with the largest quota.
  // Give its last two positions to the best finishers. The single-over
  // daily challenge keeps its original opening bowler.
  if (totalOvers > 1 && plan.length > 1) {
    const last = plan.filter(p => p.overs === plan[0].overs)
    const rest = plan.slice(last.length)
    // If only one bowler has an extra over, the preceding rotation
    // contains the penultimate delivery spell.
    if (last.length === 1) rest.push(rest.shift()!)
    const finishers = last.splice(0, Math.min(2, last.length - 1)).reverse()
    return [...last, ...finishers, ...rest]
  }
  return plan
}

// Used only when a match is reached without the full setup wizard's
// batting/bowling order data (e.g. bowling_plan wasn't set).
export function fallbackBowlingPlan(team: Player[], totalOvers: number): BowlerAllocation[] {
  return autoAssignOvers(team, Math.max(1, Math.ceil(totalOvers / 5)), totalOvers)
}
