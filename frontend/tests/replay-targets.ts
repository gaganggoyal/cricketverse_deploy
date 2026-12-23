// Run from frontend with node --import tsx tests/replay-targets.ts < fixtures.json
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pitchNames, timeNames } from '../src/components/setup/plan'
import { FRANCHISE_BY_ID } from '../src/data/teams'
import { advance, createGame, current, quickSetup, startChase } from '../src/game/engine'
import { teamRoles } from '../src/game/roles'
import type { League, PitchType, Player, Stadium, TimeOfPlay } from '../src/types'

type Fixture = {
  league: League
  defending: string
  chasing: string
  target: number
  pitch: PitchType
  time: TimeOfPlay
  seed: number
  format?: 'T20'
  fixture?: string
}

type PriorPlayer = Pick<Player, 'id' | 'name' | 'country' | 'roster_league' | 'role' |
  'bat_avg' | 'bat_sr' | 'bat_style' | 'bat_vs_spin' | 'bat_vs_pace' | 'bat_weakness' |
  'bowl_avg' | 'bowl_economy' | 'bowl_type' | 'bowl_variations' | 'stamina' |
  'form' | 'pressure_handling' | 'fitness'>
type Lineup = { defending: PriorPlayer[], chasing: PriorPlayer[], bowlers: string[], auto_plan?: boolean }

function archiveSetup(lineup: Lineup, league: League) {
  const player = (p: PriorPlayer): Player => {
    assert(p.roster_league === league && p.id && p.name, 'Missing or mismatched player')
    assert([p.bat_avg, p.bat_sr, p.form, p.stamina].every(Number.isFinite), 'Missing player rates')
    return { ...p, country_code: '', flag_emoji: '', formats: ['T20'], bat_preferred_shots: [],
      home_flat: 1, home_spin: 1, home_seam: 1, home_bouncy: 1 }
  }
  const team_a = lineup.defending.map(player), team_b = lineup.chasing.map(player)
  assert(team_a.length === 11 && team_b.length === 11, 'Expected two complete XIs')
  assert(new Set([...team_a, ...team_b].map(p => p.id)).size === 22, 'Duplicate historical player')
  assert(lineup.bowlers.length === 5 && new Set(lineup.bowlers).size === 5, 'Expected five bowlers')
  assert(lineup.auto_plan === undefined || typeof lineup.auto_plan === 'boolean', 'Invalid plan flag')
  const bowling_plan_a = lineup.bowlers.map(player_id => {
    const p = team_a.find(p => p.id === player_id)
    assert(p && [p.bowl_avg, p.bowl_economy].every(rate =>
      typeof rate === 'number' && Number.isFinite(rate) && rate > 0), 'Missing defending bowler or rates')
    return { player_id, overs: 4 }
  })
  // Keep the keeper fixed even when every player has previously bowled.
  const keeper_a = teamRoles({team_a, bowling_plan_a}, 'A').keeper
  return { team_a, team_b, batting_order_a: team_a, batting_order_b: team_b, keeper_a,
    captain_a: team_a[0], captain_b: team_b[0], bowling_plan_a: lineup.auto_plan ? [] : bowling_plan_a }
}

function replay(row: Fixture, index: number) {
  const id = `Chase ${index + 1}`
  assert(row && typeof row === 'object' && !Array.isArray(row), `${id}: expected a fixture`)
  const { league, defending, chasing, target, pitch, time, seed, format = 'T20' } = row
  assert(format === 'T20', `${id}: expected T20`)
  assert(league === 'IPL' || league === 'WPL', `${id}: invalid league`)
  assert(defending !== chasing && [defending, chasing].every(team =>
    typeof team === 'string' && FRANCHISE_BY_ID[team]?.league === league), `${id}: invalid teams`)
  assert(typeof pitch === 'string' && Object.hasOwn(pitchNames, pitch), `${id}: invalid pitch`)
  assert(typeof time === 'string' && Object.hasOwn(timeNames, time), `${id}: invalid time`)
  assert(Number.isSafeInteger(target) && target > 0, `${id}: invalid target`)
  assert(Number.isInteger(seed) && seed >= 0 && seed < 2 ** 32, `${id}: invalid seed`)

  // An average of 170 makes the venue multiplier 1. Enable dew to match
  // the Python simulator's 1.06 chase multiplier in the evening and at night.
  const stadium: Stadium = {
    id: 'test', name: 'Unknown Stadium', city: '', country: '', altitude: 0,
    pitch_bias: pitch, avg_first_innings_score: 170, dew_factor: true,
  }
  const setup = { ...quickSetup(defending, chasing, format), pitch, time_of_play: time, stadium }
  if (lineups || row.fixture !== undefined) {
    assert(lineups && row.fixture && Object.hasOwn(lineups, row.fixture), 'Missing historical lineup')
    Object.assign(setup, archiveSetup(lineups[row.fixture], league))
  }
  // Only the side and score from the interval are needed. Leave the random
  // stream untouched so the supplied seed starts the chase itself.
  const game = createGame(setup, id, seed)
  const opening = { ...current(game), score: target - 1 }
  const chase = startChase({ ...game, state: 'break', innings: [opening] })
  assert(current(chase).side === 'B' && current(chase).target === target, `${id}: invalid chase`)
  if (lineups && row.fixture) {
    const { bowlers, auto_plan } = lineups[row.fixture]
    const { schedule } = current(chase)
    if (!auto_plan) assert.deepEqual(schedule, Array(4).fill(bowlers).flat())
    assert(schedule.length === 20 && schedule.every((id, i) => id !== schedule[i - 1] &&
      id !== chase.setup.keeper_a?.id && schedule.filter(b => b === id).length <= 4), 'Invalid rotation')
  }
  const { score, wickets, balls } = current(advance(chase, 'innings'))
  assert(score >= target || wickets === 10 || balls === 120, `${id}: incomplete chase`)
  return { runs: score, wickets, balls }
}

const input: Fixture[] | { fixtures: Fixture[], lineups: Record<string, Lineup> } =
  JSON.parse(readFileSync(0, 'utf8'))
if (!Array.isArray(input)) {
  assert(input?.lineups && typeof input.lineups === 'object' && !Array.isArray(input.lineups),
    'Expected a historical lineup map')
}
const { fixtures, lineups } = Array.isArray(input) ? { fixtures: input, lineups: undefined } : input
assert(Array.isArray(fixtures), 'Expected an array of T20 fixtures')
console.log(JSON.stringify(fixtures.map(replay)))
