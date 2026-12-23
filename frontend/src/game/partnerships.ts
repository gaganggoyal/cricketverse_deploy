import { legal, overs, type Delivery, type Frame } from './engine'

type Contribution = { name: string; runs: number; balls: number }
export type Partnership = {
  pair: [Contribution, Contribution]
  runs: number
  balls: number
  extras: number
  events: Delivery[]
  end: string
}

// Keep delivery order and identity for replays. Wides and no-balls share
// a label with the next delivery, so labels cannot delimit a partnership.
export function partnerships(frame: Frame) {
  const stands: Partnership[] = []
  let stand: Partnership | undefined
  let balls = 0
  for (const e of frame.events) {
    if (!stand) {
      stand = {
        pair: [{ name: e.batter, runs: 0, balls: 0 }, { name: e.non_striker, runs: 0, balls: 0 }],
        runs: 0, balls: 0, extras: 0, events: [], end: '',
      }
      stands.push(stand)
    }
    const bat = stand.pair[e.batter === stand.pair[0].name ? 0 : 1]
    if (e.outcome !== 'WD') bat.balls++
    if (legal(e.outcome)) stand.balls++
    if (e.outcome in frame.extras) stand.extras += e.runs
    else bat.runs += e.runs
    stand.runs += e.runs
    stand.events.push(e)
    if (e.is_wicket || e === frame.events.at(-1)) {
      balls += stand.balls
      stand.end = `${e.score}/${e.wickets} · ${overs(balls)} ov`
      stand = undefined
    }
  }
  return stands
}
