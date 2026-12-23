import type { Point } from './flight'

// All distances are metres. Use the visible ball and stump faces for
// contact, so a freeze-frame never embeds the ball in the wood.
export const wicketZ=10.06
export const stumpWidth=.035
const radius=.039, gravity=9.81
export const impactZ=wicketZ-stumpWidth/2-radius
const pace=(kmh:number)=>Math.max(0,Math.min(1,(kmh-70)/90))
const phase=(seconds:number,duration:number)=>Math.max(0,Math.min(1,seconds/duration))
const arc=(duration:number,u:number)=>.5*gravity*duration**2*u*(1-u)

// Solve each hop from the elapsed time since impact. There is no velocity
// accumulator to reset when the replay jumps backwards or changes speed.
export function ricochet(kmh:number,seconds:number):Point {
  const fast=pace(kmh)
  const lift=1.25+.94*fast
  const down=Math.sqrt(lift**2+2*gravity*(.48-radius))
  const flight=(lift+down)/gravity
  const air=phase(seconds,flight)
  let y=.48+(radius-.48)*air+arc(flight,air)
  let after=seconds-flight
  for(let speed=down*.43;after>0&&speed>.16;speed*=.43){
    const hop=2*speed/gravity
    y=radius+arc(hop,phase(after,hop))
    after-=hop
  }
  // The rebound clears the standing off stump on the batting side.
  // Lose horizontal speed at first bounce, then roll to rest on grass.
  const coast=.91+.52*fast
  const u=phase(seconds-flight,coast)
  const travel=flight*air+.74*coast*u*(1-u/2)
  return [(4.15+1.83*fast)*travel,y,impactZ-(2.08+1.46*fast)*travel]
}

export function brokenWicket(kmh:number,seconds:number){
  const fast=pace(kmh)
  // A slower ball tips the stump about its foot. A hard hit pulls it
  // free, turning end over end before landing flat behind the crease.
  const loose=kmh>=120
  const duration=loose?.63-.09*fast:.34-.16*fast
  const turn=phase(seconds,duration)
  const angle=(loose?1.5:.5)*Math.PI*turn
  const y=loose?.37+(.0375-.37)*turn+arc(duration,turn):
    .015+.355*Math.cos(angle)+.0225*Math.sin(angle)
  const z=loose?(1.15+.34*fast)*turn:.355*Math.sin(angle)
  const knock=phase(seconds-duration,.18)
  const hop=arc(.18,knock)
  const stump={y:y+hop,z:wicketZ+z+.09*knock*(2-knock),angle:angle-2.46*hop}

  // Opposite rotations and different release speeds separate the two
  // bails in the side-on replay. Both finish horizontal after one bounce.
  const bail=(side:number)=>{
    const flight=.66+.093*fast+side*.047
    const air=phase(seconds,flight)
    const bounce=phase(seconds-flight,.13)
    const travel=air+.08*bounce*(2-bounce)
    return {
      x:side*(.055+(.83+.44*fast-side*.2)*travel),
      y:.74+(.034-.74)*air+arc(flight,air)+arc(.13,bounce),
      z:wicketZ+(.8+.7*fast+side*.14)*travel,
      angle:(side<0?-3:4)*Math.PI*air,
    }
  }
  return {stump,bails:[bail(-1),bail(1)]}
}
