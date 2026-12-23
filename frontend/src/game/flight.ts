import type { Delivery } from './engine'
import { impactZ, ricochet } from './bowled'
import { keeperDepth, keeperRead, keeperStart, keeperTake } from './keeper'

export { keeperStart, keeperDepth }

export const release = .295
export const contact = .46
export const finish = .88
// Leave the score visible after the wicketkeeper has taken the return.
export const returnHold = .66
export const hasReturn=(e:Delivery)=>!e.is_wicket&&e.runs>0&&e.runs<4&&e.outcome!=='WD'&&e.outcome!=='NB'
export const unit = (v: number) => Math.max(0, Math.min(1, v))
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u
export type Point = [number,number,number]

// Times in seconds. Coordinates use metres with the striker facing negative Z.
const gravity=9.81, radius=.036, travel=16.25
export function deliveryPhysics(e:Delivery) {
  const type=e.delivery_type
  const spin=e.spin??e.speed_kmh<105
  const early=type==='Short', toe=type==='Yorker'
  const length=toe?.94:early?.48:type==='Full'?.83:spin?.76:.68
  const speed=Math.max(12,e.speed_kmh/3.6)
  const surface=e.surface
  const retention=surface==='damp'?.73:surface==='bouncy'?.86:.81
  const approach=travel*length/(speed*.958)
  const rise=travel*(1-length)/(speed*.93*retention)
  const fallSpeed=(2.18-radius)/approach+.5*gravity*approach
  const rebound=fallSpeed*(surface==='bouncy'?.67:surface==='damp'?.46:.57)
  const time=approach+rise
  const height=Math.max(.072,Math.min(1.48,radius+rebound*rise-.5*gravity*rise*rise))
  const turn=spin?(type==='Slider'?.02:type==='Arm ball'?-.085:.29)*(surface==='spin'||surface==='dusty'?1.35:1):
    type==='Outswing'?-.09:type==='Seam up'?.075:0
  return {length,time,approach,rise,height,turn,landAt:lerp(release,contact,approach/time)}
}

export const distanceOf=(e:Delivery)=>Math.hypot(e.landing.x,e.landing.z+8.15)
export function actionTimes(e:Delivery) {
  const phys=deliveryPhysics(e)
  const speed=e.speed_kmh
  const approach=(speed<105?1.7:1.93)+(e.cue==='win'||e.cue==='catch'||e.cue==='saved'||e.cue==='yorker'?1.14:0)
  const hit=approach+phys.time
  const aerial=e.outcome==='6'||e.wicket_type==='Caught'
  const outfield=aerial?Math.max(2.1,Math.sqrt(8*distanceOf(e)*(e.outcome==='6'?.197:.145)/gravity)):
    e.outcome==='4'?distanceOf(e)/24:e.outcome==='3'?8.3:e.outcome==='2'?5.42:['1','B','LB'].includes(e.outcome)||e.wicket_type==='Run out'?2.85:1.47
  const hold=e.cue?2.95:e.is_wicket||e.runs>=4||['fifty','hundred','maiden','expensive','partnership'].includes(e.call)?1.7:
    hasReturn(e)?.74+returnHold:.82
  return {approach,hit,outfield,total:hit+outfield+hold}
}
export const timing=(e:Delivery)=>Math.round(1000*actionTimes(e).total)

// Gameplay, sound, replay, and camera share a normalized pose clock. Only
// the elapsed real time between the landmarks changes with the delivery.
export function playback(e:Delivery, fraction:number) {
  if(fraction>=1)return 1
  const {approach,hit,outfield,total}=actionTimes(e)
  const elapsed=total*unit(fraction)
  if(elapsed<approach)return release*elapsed/approach
  if(elapsed<hit)return lerp(release,contact,(elapsed-approach)/(hit-approach))
  if(elapsed<hit+outfield)return lerp(contact,finish,(elapsed-hit)/outfield)
  return lerp(finish,1,(elapsed-hit-outfield)/(total-hit-outfield))
}
export const keeperBall=(e:Delivery)=>['WD','NB'].includes(e.outcome)||e.wicket_type==='Stumped'
export function keeperStation(e:Delivery|undefined,t:number):Point {
  if(e?.wicket_type==='Stumped'){
    const {keeperX,keeperZ}=stumping(t)
    return [keeperX,0,keeperZ]
  }
  if(!e)return [keeperStart,0,14]
  const {x,z}=keeperRead(e,secondsAt(e,t)-actionTimes(e).hit)
  return [x,0,z]
}
// Stand up to the spinner. The ball passes outside off stump, is taken in
// both gloves, then swept back across the bails at the striker's end.
const stumpingFraction=.44
export const stumpingTime=lerp(contact,finish,stumpingFraction)
export function stumping(t:number) {
  const smooth=(n:number)=>unit(n)**2*(3-2*unit(n))
  const s=unit((t-contact)/(finish-contact))
  const reach=smooth((s-.17)/(stumpingFraction-.17))-smooth((s-.49)/.32)
  return {take:unit(s/.107),keeperX:-.21,keeperZ:11.14-.36*reach,
    ball:[-.35+.35*reach,.65+.074*reach,10.68-.62*reach] as Point}
}
export function decisionTime(e:Delivery) {
  if(e.wicket_type==='Caught'||e.wicket_type==='Run out'||e.cue==='saved')return finish
  if(e.wicket_type==='Bowled')return lerp(contact,finish,.057)
  if(e.wicket_type==='Stumped')return stumpingTime
  if(e.is_wicket)return contact+.18
  if(e.outcome!=='6'&&e.outcome!=='4')return contact+.1
  // Intersect the shot from the striker's bat with the circular rope, then
  // invert the ground shot's deceleration to get the instant it crosses.
  const dx=e.landing.x+.22,dz=-e.landing.z-8.15
  const a=dx*dx+dz*dz,b=-.22*dx+8.15*dz,c=.22**2+8.15**2-66**2
  const d=unit((Math.sqrt(b*b-a*c)-b)/Math.max(.001,a))
  return lerp(contact,finish,e.outcome==='6'?d:1-(1-d)**(1/1.55))
}

export function callTime(e:Delivery) {
  return e.is_wicket||e.runs>=4||e.cue==='saved'?decisionTime(e):.68
}
export const loftCall=.49

// Inverse of playback for offline mixing and production cue sheets.
export function secondsAt(e:Delivery,pose:number){
  const {approach,hit,outfield,total}=actionTimes(e)
  if(pose<release)return approach*unit(pose/release)
  if(pose<contact)return lerp(approach,hit,(pose-release)/(contact-release))
  if(pose<finish)return hit+outfield*(pose-contact)/(finish-contact)
  return lerp(hit+outfield,total,unit((pose-finish)/(1-finish)))
}

export function deliveryTrace(e:Delivery,end=contact):Point[] {
  const { landAt }=deliveryPhysics(e)
  if(end<release)return []
  const times=[release]
  const stops=e.wicket_type==='Bowled'?[landAt,contact,decisionTime(e),finish,1]:[landAt,contact,finish]
  for(const stop of stops){
    const start=times[times.length-1],to=Math.min(stop,end)
    for(let i=1;i<=12;i++)times.push(lerp(start,to,i/12))
    if(end<=stop)break
  }
  return times.map(t=>trajectory(e,t))
}

// Powerplay is also supplied by the camera for older saved events that
// predate per-delivery field limits.
export function outsideLimit(e?: Pick<Delivery, 'outsideLimit'>, powerplay = false) {
  return powerplay ? 2 : e?.outsideLimit ?? 5
}

export function field(e?: Pick<Delivery, 'field' | 'outsideLimit' | 'deep'>, powerplay = false): Point[] {
  const spread = e?.field === 'Catching' ? .7 : e?.field === 'Boundary' ? 1.22 : 1
  const stations = [[keeperStart,14],[-9,16],[22,10],[-19,0],[18,-8],[-12,-21],[9,-23],[32,24],[-26,-57],[38,-47]]
  const firstDeep = stations.length - outsideLimit(e, powerplay)
  return stations.map(([x,z],i) => {
    if (i === 0) return [x,0,z]
    const d = Math.hypot(x,z)
    const radius = i < firstDeep ? Math.min(26,d*spread) :
      Math.min(62, Math.max(e?.deep ? 42 : 0,d*spread))
    return [x*radius/d,0,z*radius/d]
  })
}

// The scorebook and the 3D field use the same station. A distant
// sweeper may move before delivery, within the restrictions for this over.
export function approachStation(e: Delivery, power: boolean, stop: Point, pickup: number, collect: boolean) {
  const stations = field(e, power)
  const firstDeep = stations.length - outsideLimit(e, power)
  const reaching = e.wicket_type === 'Caught' && e.cue === 'catch'
  const window = pickup - .19 - (reaching ? .45 : 0)
  const reach = Math.max(1, (window - .42) * 7.1)
  let index = -1, distance = Infinity
  for (let i = 1; i < stations.length; i++) {
    if (reaching && i < firstDeep) continue
    const [x,y,z] = stations[i]
    const d = Math.hypot(x-stop[0],y-stop[1],z-stop[2])
    // Test the interpolated start. An oblique sprint can otherwise move
    // an extra fielder outside the circle.
    if (collect && i < firstDeep && d > reach &&
        Math.hypot(lerp(stop[0],x,reach/d),lerp(stop[1],y,reach/d),lerp(stop[2],z,reach/d)) > 26) continue
    if (d < distance) { index = i; distance = d }
  }
  return { index, distance, reach, window, start: stations[index] }
}

// Work back from the gloves to the roots of the catch or direct-hit pose.
// A run-out is picked up at cover before the throw shown in the trajectory.
export function wicketStation(e: Delivery) {
  const direct = e.wicket_type === 'Run out'
  const x = direct ? 13 : e.landing.x, z = direct ? -1 : -e.landing.z
  const yaw = Math.atan2(-x,8.15-z)
  const side = e.cue === 'catch' ? .86 : 0
  const front = direct ? .775 : side ? .39 : .43
  const stop: Point = [x-front*Math.sin(yaw)-side*Math.cos(yaw),0,z-front*Math.cos(yaw)+side*Math.sin(yaw)]
  return approachStation(e,false,stop,actionTimes(e).outfield,true).index
}

export function trajectory(e: Delivery, t: number): Point {
  const {length,time,approach,rise,height,turn}=deliveryPhysics(e)
  const type=e.delivery_type
  const wide=e.outcome==='WD'
  const x=wide?-1.15:e.outcome==='B'?-.52:e.wicket_type==='Bowled'||e.wicket_type==='LBW'?0:-.22
  const curve=type==='Outswing'?.24:type==='Leg break'?-.15:type==='Seam up'?.07:.025
  if(t<=contact){
    const elapsed=unit((t-release)/(contact-release))*time
    const bouncing=elapsed>=approach
    const k=unit(bouncing?(elapsed-approach)/rise:elapsed/approach)
    const d=bouncing?lerp(length,1,k):length*k
    const y=(bouncing?lerp(radius,height,k):lerp(2.18,radius,k))+
      .5*gravity*(bouncing?rise:approach)**2*k*(1-k)
    return [lerp(-.64,x-turn,d)+curve*4*d*(1-d)+(bouncing?turn*k:0),y,lerp(-8.1,8.15,d)]
  }
  const s=unit((t-contact)/(finish-contact))
  if(e.wicket_type==='Bowled'){
    const impact=decisionTime(e)
    if(t>=impact)return ricochet(e.speed_kmh,secondsAt(e,t)-secondsAt(e,impact))
    const k=(t-contact)/(impact-contact)
    return [0,lerp(height,.48,k),lerp(8.15,impactZ,k)]
  }
  if(e.wicket_type==='LBW'){
    const k=unit(s/.057)
    return [0,lerp(height,.35,k),8.15+k*.55]
  }
  if(e.wicket_type==='Stumped'){
    const {take,ball}=stumping(t)
    return [lerp(x,ball[0],take),lerp(height,ball[1],take),lerp(8.15,ball[2],take)]
  }
  if(keeperBall(e)){
    const elapsed=secondsAt(e,t)-actionTimes(e).hit
    const take=keeperTake(e,elapsed,height)
    const k=unit(elapsed/take.travel)
    return [lerp(x,take.x,k),lerp(height,take.y,k)+.5*gravity*take.travel**2*k*(1-k),lerp(8.15,take.z,k)]
  }
  if(e.wicket_type==='Run out')return [6*Math.sin(s*Math.PI),lerp(height,.38,s),lerp(8.15,-10.06,s)]
  const aerial=e.outcome==='6'||e.wicket_type==='Caught'
  const d=aerial?s:1-(1-s)**1.55
  const y=aerial?lerp(height,e.is_wicket?1.36:3,s)+.5*gravity*actionTimes(e).outfield**2*s*(1-s):
    radius+Math.abs(Math.cos(s*13))*(height-radius)*(1-s)**2
  return [lerp(x,e.landing.x,d),y,lerp(8.15,-e.landing.z,d)]
}
