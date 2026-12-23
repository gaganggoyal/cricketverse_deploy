import type { Player } from '@/types'

// Batting roles for the seeded squads. A keeper or all-rounder can open or
// finish, so the broad player role alone cannot pick the opening pair.
const openers = new Set([
  'mi1', 'mi3', 'cs2', 'cs3', 'rc1', 'rc3', 'kk2', 'kk7', 'sh2', 'sh3',
  'dc5', 'dc9', 'pb2', 'pb9', 'rr1', 'rr2', 'gt1', 'gt2', 'ls2', 'ls6',
  'mw3', 'mw4', 'dw1', 'dw2', 'uw1', 'uw5', 'gw2', 'gw5', 'bw1', 'bw3',
])
const finishers = new Set([
  'mi6', 'cs1', 'rc8', 'kk3', 'kk4', 'kk10', 'sh4', 'sh11', 'dc3',
  'pb1', 'pb6', 'rr4', 'gt5', 'gt7', 'ls1', 'bw4',
])

// Reward both consistency and scoring pace (expected runs in ten balls).
const battingScore = (p: Player) => p.bat_avg + p.bat_sr / 10

export function suggestedBattingOrder(players: Player[]): Player[] {
  const ranked = players.slice().sort((a, b) => battingScore(b) - battingScore(a))
  const batters = ranked.filter(p => p.role !== 'Bowler')
  const pair = batters.filter(p => openers.has(p.id)).slice(0, 2)
  // Fill any vacant opening slots and the rest of the top five. A finisher
  // can come in early if the alternative averages under 25.
  const top = batters.filter(p => !pair.includes(p) && !finishers.has(p.id) && p.bat_avg >= 25)
    .slice(0, 5 - pair.length)
  const middle = batters.filter(p => !pair.includes(p) && !top.includes(p))
  const tail = ranked.filter(p => p.role === 'Bowler')
  return [...pair, ...top, ...middle, ...tail]
}
