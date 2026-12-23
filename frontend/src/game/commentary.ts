import type { MatchSetup } from '@/types'
import type { Delivery, Frame } from './engine'

const deliveries: Record<string, string> = {
  'Seam up': 'seam-up delivery', Outswing: 'outswinger', Yorker: 'yorker',
  Short: 'short ball', Full: 'full ball', 'Change-up': 'slower ball',
  'Arm ball': 'arm ball', 'Leg break': 'leg break', Flighted: 'flighted delivery', Slider: 'slider',
}

const strokes: Record<string, string> = {
  'long off': 'drives', 'extra cover': 'drives', point: 'steers', third: 'guides',
  'fine leg': 'glances', 'square leg': 'clips', midwicket: 'works', 'long on': 'pushes',
}

function calls(e: Delivery): string[] {
  const { batter, bowler, fielder, sector, speed_kmh } = e
  const ball = deliveries[e.delivery_type] ?? 'delivery'
  const short = e.delivery_type === 'Short'
  const stroke = short ? (sector === 'point' ? 'cuts' : 'pulls') : strokes[sector] ?? 'plays'
  switch (e.outcome) {
    case '0': return [
      `${batter} blocks the ${ball}. No run.`,
      `${bowler} keeps ${batter} quiet. A dot.`,
      `Defended towards ${sector}. No single there.`,
      `No run off that ${ball} from ${bowler}.`,
      short ? `${batter} rides the bounce at ${speed_kmh} km/h. No run.` :
        `${speed_kmh} km/h. ${batter} gets the bat down in time. No run.`,
      `No way through for ${batter}. A dot ball.`,
      `${batter} plays the ${ball} with soft hands. No run.`,
      `A dot for ${bowler}. The ball stays inside the ring.`,
      `Kept out by ${batter}. No chance of a single.`,
      `${bowler} sends down the ${ball} at ${speed_kmh} km/h. No run.`,
      `${batter} can't find a gap on the ${ball}. No run.`,
      `No run. ${batter} drops it short of ${sector}.`,
      `${bowler} gives little away. ${batter} has to defend.`,
    ]
    case '1': return [
      `${batter} ${stroke} it towards ${sector} for one.`,
      `Out to ${sector} for a single off ${bowler}.`,
      `One to ${batter}, neatly placed towards ${sector}.`,
      `Into the gap at ${sector}. They take a single.`,
      `${batter} eases the ${ball} to ${sector} for one.`,
      `Just one off the ${ball}, out to ${sector}.`,
      `Played to ${sector}. ${batter} and ${e.non_striker} take a quick single.`,
      `Tapped towards ${sector}. ${batter} gets a single.`,
      `${batter} finds room at ${sector}. One run.`,
      `One off ${bowler}, played along the ground to ${sector}.`,
      `${batter} ${stroke} the ${ball} into space at ${sector}. A single.`,
      `They pick up one as ${batter} ${stroke} it wide of ${sector}.`,
    ]
    case '2': return [
      `${batter} finds space towards ${sector}. Back for two.`,
      `Good running! Two for ${batter} out towards ${sector}.`,
      `Into the deep at ${sector}. They come back for a second.`,
      `${batter} ${stroke} the ${ball} towards ${sector} for two.`,
      `Two off ${bowler}. Well placed towards ${sector}.`,
    ]
    case '3': return [
      `${batter} sends it deep towards ${sector}. They run three!`,
      `All the way back for a third! Well placed towards ${sector}.`,
    ]
    case '4': return [
      `Four! ${batter} ${stroke} it through ${sector}.`,
      `${batter} finds the gap at ${sector}. Away for four!`,
      `Through ${sector} and into the rope! Four off ${bowler}.`,
      `Four through ${sector}! ${batter} picks the ${ball} early.`,
      `${batter} sends the ${ball} racing through ${sector} for four.`,
      `No stopping that one! Four to ${batter} through ${sector}.`,
      `Past the field at ${sector}. Four runs to ${batter}.`,
      `Four off the ${ball}, right along the ground through ${sector}.`,
    ]
    case '6': return [
      `Six! ${batter} clears ${sector}.`,
      `High over ${sector}! Six off ${bowler}.`,
      `${batter} launches the ${ball} over ${sector} for six!`,
      `Over the rope at ${sector}. Six to ${batter}!`,
      `Six runs! ${batter} goes up and over ${sector}.`,
      `Clean strike from ${batter}! Six over ${sector}.`,
      `Over ${sector} on the full! Six off the ${ball}.`,
      `${batter} gets under that one. Six over ${sector}!`,
      short ? `Short from ${bowler}, and ${batter} ${stroke} it over ${sector} for six!` :
        `${batter} picks the ${ball} and sends it over ${sector} for six!`,
    ]
    case 'WD': return [
      `Wide from ${bowler}. One extra.`,
      `Out of reach for ${batter}. Wide signalled.`,
      `Wide! ${bowler} misses the line.`,
      `Too wide for ${batter}. An extra run.`,
    ]
    case 'NB': return [
      `No ball! ${bowler} oversteps.`,
      `Front foot over the line. No ball from ${bowler}.`,
      `No ball from ${bowler}. One extra.`,
    ]
    case 'B': return [
      `Past the keeper towards ${sector}. One bye.`,
      `A bye as it runs away towards ${sector}.`,
      `The ${ball} beats bat and keeper. They run a bye.`,
    ]
    case 'LB': return [
      `Off the pad towards ${sector}. One leg bye.`,
      `A leg bye as it deflects towards ${sector}.`,
      `${batter} takes it on the pad. They run a leg bye.`,
      `The ${ball} clips the pad and they sneak a leg bye.`,
    ]
    case 'W':
      switch (e.wicket_type) {
        case 'Caught': return [`Caught at ${sector}! ${fielder ?? 'The fielder'} holds on to dismiss ${batter}.`]
        case 'Run out': return [`Run out! ${fielder ?? 'The fielder'} hits the stumps with ${batter} short.`]
        case 'Stumped': return [`Stumped! ${fielder ?? 'The keeper'} has the bails off with ${batter} out of the crease.`]
        case 'LBW': return [`LBW! ${bowler} traps ${batter} in front.`]
        case 'Bowled': return [`Bowled! ${bowler} beats ${batter} with the ${ball}.`]
        default: return [`Out! ${batter} has to go.`]
      }
  }
}

function highlight(e: Delivery, f: Frame) {
  switch (e.call) {
    case 'first': return 'An early breakthrough!'
    case 'hat': return `A hat-trick for ${e.bowler}!`
    case 'hundred':
    case 'fifty': {
      const bat = f.batting.find(p => p.name === e.batter)!
      return `${e.call === 'fifty' ? 'Fifty' : 'A hundred'} for ${bat.name} off ${bat.balls} balls!`
    }
    case 'maiden': return `A maiden for ${e.bowler}.`
    case 'expensive': {
      const runs = f.events.reduce((n, prev) => prev.over === e.over ? n + prev.runs : n, e.runs)
      return `An expensive over, ${runs} off it.`
    }
    case 'partnership': return 'Fifty for the partnership.'
  }
}

// The frame has already been scored. Only a legal delivery can finish an
// over, but a wide or no-ball can finish the match.
function situation(e: Delivery, f: Frame, setup: MatchSetup) {
  const left = setup.total_overs * 6 - f.balls
  const done = left === 0 || f.wickets === 10
  const over = e.ball === 6 && e.outcome !== 'WD' && e.outcome !== 'NB'
  if (f.target !== undefined) {
    const need = f.target - f.score
    if (need <= 0) return left === 0 ? 'Won off the last ball!' : 'Target reached!'
    if (done) {
      const winner = f.side === 'A' ? setup.team_b_name : setup.team_a_name
      return need === 1 ? 'Match tied!' : `${winner} won by ${need - 1} ${need === 2 ? 'run' : 'runs'}.`
    }
    if (left === 1) return `${need} to win off the last ball.`
    if (need === 1) return 'Scores level. One to win.'
    if (left <= 6 || over || e.is_wicket) return `${need} needed from ${left} balls.`
  }
  if (done) return `They finish on ${f.score}/${f.wickets}.`
  if (over) return `${f.score}/${f.wickets} after ${e.over + 1} ${e.over === 0 ? 'over' : 'overs'}.`
  if (e.is_wicket) return `${f.teamName} ${f.score}/${f.wickets}.`
}

// Captions can use the scorebook without changing the recorded voice cue,
// consuming a random draw or keeping any state outside the saved innings.
export function describeDelivery(event: Delivery, frame: Frame, setup: MatchSetup): string {
  if (event.cue) return event.commentary
  const options = calls(event)
  const first = (event.variant + event.over) % options.length
  const recent = frame.events.slice(-18)
  let play = options[first]
  for (let i = 0; i < options.length; i++) {
    const line = options[(first + i) % options.length]
    if (!recent.some(p => p.commentary.includes(line))) {
      play = line
      break
    }
  }
  const nextFreeHit = frame.freeHit && (!frame.target || frame.score < frame.target)
  return [event.free_hit && !nextFreeHit ? 'Free hit.' : undefined, play,
    nextFreeHit ? (event.free_hit ? 'Still a free hit.' : 'Free hit next.') : undefined,
    highlight(event, frame), situation(event, frame, setup)]
    .filter(Boolean).join(' ')
}
