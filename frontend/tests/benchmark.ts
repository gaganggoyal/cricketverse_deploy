import { advance, createGame, current, quickSetup, startChase } from '../src/game/engine'
import { FRANCHISES } from '../src/data/teams'

let seed = 20261222
const full = process.argv.includes('--matches')
for (const league of ['IPL', 'WPL']) {
  const teams = FRANCHISES.filter(t => t.league === league)
  let runs = 0, wickets = 0, outs = 0, count = 0, balls = 0, illegal = 0
  for (const a of teams) for (const b of teams) {
    if (a === b) continue
    for (const pitch of ['flat','spin','seam','dusty','damp','bouncy'] as const)
      for (const time_of_play of ['morning','afternoon','evening','night','overcast','drizzle'] as const) {
        const m = { ...quickSetup(a.id,b.id,'T20'), pitch, time_of_play, stadium: null }
        seed = (seed + 0x9e3779b9) >>> 0
        const opening = advance(createGame(m, String(seed), seed), 'innings')
        const f = current(opening)
        if (full) {
          const chase = current(advance(startChase(opening), 'innings'))
          console.log(JSON.stringify([league, f.score, f.wickets, f.events.map(e => e.runs),
            f.events.length - f.balls, chase.score, chase.wickets, chase.balls]))
          continue
        }
        runs += f.score
        wickets += f.wickets
        outs += Number(f.wickets === 10)
        balls += f.balls
        illegal += f.events.length - f.balls
        count++
      }
  }
  if (!full) console.log(league, { count, runs: runs/count, wickets: wickets/count, outs, allOutPercent: 100*outs/count, illegal, balls })
}
