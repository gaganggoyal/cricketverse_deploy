import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import { contact, finish, lerp, unit } from '@/game/flight'

const ease=(x:number)=>unit(x)**2*(3-2*unit(x))

// Use the same crease positions and time base for the players and camera.
export const strikerLeg = 18.18
export const partnerLeg = 18.26
export const sprintProgress = (t:number,runOut=false) =>
  unit(((t-contact)/(finish-contact)-.095)*(runOut?1.023:1.12))
export const crossed = (distance:number) => 1-Math.abs(1-distance%2)
export const strikerZ = (distance:number) => lerp(8.94,-9.24,crossed(distance))

// The simulation fixes how long each completed run takes. Integrate a
// trapezoidal speed curve within each leg so the runner brakes to rest
// before reversing. Keep the separate direct-hit and single timings intact.
export function betweenWickets(sprint:number,runs:number){
  const clock=sprint*runs
  if(runs<2)return {distance:clock,turn:0,speed:1,pivot:undefined}
  const leg=Math.min(runs-1,Math.floor(clock)),t=clock-leg
  const ramp=.128
  const travel=t<ramp?t*t/(2*ramp):t>1-ramp?1-ramp-(1-t)**2/(2*ramp):t-ramp/2
  const distance=leg+travel/(1-ramp)
  const speed=Math.min(1,t/ramp,(1-t)/ramp)
  // Both batters turn over their left shoulders. At the midpoint this
  // leaves the bat on the wicket side of the body at either end.
  const change=Math.min(runs-1,Math.max(1,Math.round(clock)))
  const offset=clock-change
  const turn=change-1+ease(.5+offset/(2*ramp))
  const pivot=Math.abs(offset)<.072?{
    angle:(change-.5-turn)*Math.PI,
    remaining:Math.abs(distance-change),
    plant:ease((.053-Math.abs(offset))/.023),
    crouch:ease(1-Math.abs(offset)/.072),
  }:undefined
  return {distance,turn,speed,pivot}
}

export type Pivot=NonNullable<ReturnType<typeof betweenWickets>['pivot']>

// Convert the fixed position of the planted shoe back into the rotating
// runner's coordinates. Allow it to swivel under the laces as the hips
// come through. The shoe mesh is 67 mm forward of the ankle.
export function pivotAnkle(pivot:Pivot,metres:number,shoeYaw:number){
  const across=.17+pivot.remaining*metres
  const c=Math.cos(pivot.angle),s=Math.sin(pivot.angle)
  return new V(across*c+.065*s-.067*Math.sin(shoeYaw),.118,
    across*s-.065*c-.067*Math.cos(shoeYaw))
}
