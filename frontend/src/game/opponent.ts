import type { PitchType, Player } from '@/types'
import type { Frame, Game, Tactics, phaseOf } from './engine'

// Decisions use the public scorecard and the delivery just completed. Neither
// the random seed nor the other captain's pending tactics enter this module.
export type Situation = {
  difficulty: NonNullable<Game['captaincy']>['difficulty']
  frame: Frame
  phase: ReturnType<typeof phaseOf>
  ballsLeft: number
  rate?: number
  odi: boolean
}

export function battingIntent({difficulty, frame: f, phase, ballsLeft, rate, odi}: Situation): Tactics['intent'] {
  if (f.freeHit) return 'Attack'
  if (difficulty === 'Easy') return 'Balanced'
  const hard = difficulty === 'Hard'
  const recent = f.events.slice(-4)
  const rebuilding = recent.some(e => e.is_wicket)
  const closing = phase === 'Death overs' || phase === 'Final over'
  // Protect a comfortable chase, but do not block when the target requires
  // boundaries. In particular, a new batter can still have to hit out.
  if (rate !== undefined) {
    if (rate > (odi ? 6 : 9) || (closing && rate > 6)) return 'Attack'
    if (rate <= 4 || (rate <= 6 && f.wickets >= 8)) return 'Anchor'
    if (rate <= 6) return 'Balanced'
  }
  if (closing && (ballsLeft <= 12 || f.wickets < 8)) return 'Attack'
  if (rebuilding && f.wickets >= 3) return 'Anchor'
  if (hard && !rebuilding && f.wickets < 7) {
    const stalled = recent.length === 4 && recent.every(e => e.runs <= 1)
    const wicketsInHand = f.wickets < (odi ? 2 : 4)
    if (stalled || (phase === 'Powerplay' && wicketsInHand)) return 'Attack'
  }
  return 'Balanced'
}

export function bowlingTactics({difficulty, frame: f, phase, rate}: Situation, bowler: Player): Pick<Tactics, 'field' | 'length'> {
  if (difficulty === 'Easy') return {field: 'Balanced', length: 'Auto'}
  const last = f.events.at(-1)
  const spin = bowler.bowl_type === 'Spin'
  const hard = difficulty === 'Hard'
  const closing = phase === 'Death overs' || phase === 'Final over'
  const boundary = last?.outcome === '6' || last?.outcome === '4'
  const attack = f.batting[f.striker]
  const setBatter = attack.balls >= 6 && attack.runs >= 2 * attack.balls
  const paceOff = spin || last?.delivery_type === 'Yorker' || last?.outcome === 'WD'
  if (f.freeHit && last) return {field: last.field, length: paceOff ? 'Change-up' : 'Yorker'}
  // When singles are enough, bring up the field and avoid risky wide yorkers.
  if (rate !== undefined && rate <= 6) return {field: 'Catching', length: spin ? 'Auto' : 'Full'}
  if (closing || boundary || (hard && (setBatter || (rate ?? 0) >= 12))) {
    return {field: 'Boundary', length: paceOff || last?.outcome === '4' ? 'Change-up' : 'Yorker'}
  }
  if (last?.is_wicket || (hard && !attack.balls)) return {field: 'Catching', length: spin ? 'Auto' : 'Full'}
  if (phase === 'Powerplay') return {field: 'Catching', length: 'Auto'}
  return {field: 'Balanced', length: hard && last?.runs === 0 ? 'Change-up' : 'Auto'}
}

// Rank only bowlers whose selection leaves a legal allocation. Save the
// leading finisher's final over when there is another eligible choice.
export function selectBowler({difficulty, frame: f, phase, ballsLeft}: Situation, eligible: Player[],
  scheduled: Player, striker: Player, pitch: PitchType) {
  if (difficulty === 'Easy') return eligible.find(p => p.id === scheduled.id) ?? eligible[0]
  const hard = difficulty === 'Hard'
  const finishCost = (p: Player) => (p.bowl_economy ?? 11) + (p.bowl_avg ?? 45) / 10 - (p.bowl_type === 'Fast' ? 1 : 0)
  const finisher = eligible.reduce((a, b) => finishCost(a) <= finishCost(b) ? a : b)
  if (ballsLeft <= 6 || eligible.length === 1) return finisher
  const remaining = f.schedule.slice(f.balls / 6)
  const reserve = remaining.filter(id => id === finisher.id).length === 1
  function cost(p: Player) {
    const spin = p.bowl_type === 'Spin'
    let value = finishCost(p)
    if (phase === 'Middle overs' && spin) value -= 1.5
    if (hard) {
      if (spin && (pitch === 'dusty' || pitch === 'spin')) value -= 1
      value += ((spin ? striker.bat_vs_spin : striker.bat_vs_pace) - 1) * 5
      const figures = f.bowling.find(row => row.name === p.name)
      if (figures) value += (figures.economy - (p.bowl_economy ?? 8)) / 5 - figures.wickets / 3
    }
    return value
  }
  return eligible.filter(p => !reserve || p !== finisher).reduce((a, b) => cost(a) <= cost(b) ? a : b)
}
