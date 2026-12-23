// Run from frontend with node --import tsx tests/replay-targets.ts < fixtures.json
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pitchNames, timeNames } from '../src/components/setup/plan'
import { FRANCHISE_BY_ID } from '../src/data/teams'
import { advance, createGame, current, quickSetup, startChase } from '../src/game/engine'
import type { League, PitchType, Stadium, TimeOfPlay } from '../src/types'

type Fixture = {
  league: League
  defending: string
  chasing: string
  target: number
  pitch: PitchType
  time: TimeOfPlay
  seed: number
  format?: 'T20'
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
  // Only the side and score from the interval are needed. Leave the random
  // stream untouched so the supplied seed starts the chase itself.
  const game = createGame(setup, id, seed)
  const opening = { ...current(game), score: target - 1 }
  const chase = startChase({ ...game, state: 'break', innings: [opening] })
  assert(current(chase).side === 'B' && current(chase).target === target, `${id}: invalid chase`)
  const { score, wickets, balls } = current(advance(chase, 'innings'))
  assert(score >= target || wickets === 10 || balls === 120, `${id}: incomplete chase`)
  return { runs: score, wickets, balls }
}

const fixtures: unknown = JSON.parse(readFileSync(0, 'utf8'))
assert(Array.isArray(fixtures), 'Expected an array of T20 fixtures')
console.log(JSON.stringify(fixtures.map(replay)))
