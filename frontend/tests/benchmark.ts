import { advance, createGame, current, quickSetup } from '../src/game/engine'
import { FRANCHISES } from '../src/data/teams'

let seed = 20261222
for (const league of ['IPL', 'WPL']) {
  const teams = FRANCHISES.filter(t => t.league === league)
  let runs = 0, wickets = 0, outs = 0, count = 0, balls = 0, illegal = 0
  for (const a of teams) for (const b of teams) {
    if (a === b) continue
    for (const pitch of ['flat','spin','seam','dusty','damp','bouncy'] as const)
      for (const time_of_play of ['morning','afternoon','evening','night','overcast','drizzle'] as const) {
        const m = { ...quickSetup(a.id,b.id,'T20'), pitch, time_of_play, stadium: null }
        seed = (seed + 0x9e3779b9) >>> 0
        const f = current(advance(createGame(m, String(seed), seed), 'innings'))
        runs += f.score
        wickets += f.wickets
        outs += Number(f.wickets === 10)
        balls += f.balls
        illegal += f.events.length - f.balls
        count++
      }
  }
  console.log(league, { count, runs: runs/count, wickets: wickets/count, outs, allOutPercent: 100*outs/count, illegal, balls })
}
