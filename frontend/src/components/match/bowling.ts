import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import type { Delivery } from '@/game/engine'
import { actionTimes, lerp, secondsAt, unit } from '@/game/flight'
import type { runningPose } from './athlete'
import { reaction } from './reactions'
import { shirtNumber } from './uniform'

const smooth=(n:number)=>unit(n)**2*(3-2*unit(n))

// Integral of smoothstep. Work backwards from the release mark so a
// longer showcase lead-in adds strides without slowing the last bound.
function runDistance(seconds:number,duration:number){
  const q=unit(seconds/duration)
  return duration*q**3*(1-.5*q)+Math.max(0,seconds-duration)
}

export function bowlingRun(e:Delivery|undefined,t:number) {
  if(!e)return {x:-.89,z:-19,yaw:0,metres:0,running:0}
  const {approach}=actionTimes(e)
  const seconds=secondsAt(e,t)-approach
  const spin=e.spin??e.speed_kmh<105
  const plant=spin?2.75:6
  const peak=spin?3.55:7.5
  const entry=spin?1.87:4.35
  const length=spin?3.6:5.1
  const before=-seconds
  // Accelerate into the gather, then brake to plant speed for the last
  // 120 ms. Follow through with constant deceleration to a standing stop.
  const distance=seconds<0?
    -(plant*before+(peak-plant)*runDistance(before-.12,.28)
        -(peak-entry)*runDistance(before-.67,approach-.67)):
    length*(1-(1-unit(seconds*plant/(2*length)))**2)
  // Start wide of the umpire. Run straight during the brace, then veer
  // off the strip on the recovery strides. Restore yaw on every seek.
  const exit=unit((distance-.65)/(length-.65))
  const width=spin?1.12:1.62
  const x=-.89-.86*smooth((-distance-.76)/3.4)-width*smooth(exit)
  const yaw=exit>0&&exit<1?-Math.atan(6*exit*(1-exit)*width/(length-.65)):0
  const running=smooth((length-distance)/.94)
  // Keep the same leg at the crease regardless of the length of approach.
  return {x,z:-8.4+distance,yaw,metres:10.6+distance,running}
}

const upper=.34, forearm=.36 // metres to the centre of the grip
const deliveryAngle=-Math.PI-.25
const elevation=.28

// Arm angles start at the hip. Positive swings towards the batter. Keep
// the bowling arm angle unwrapped through the full overarm revolution.
function direction(angle:number,out:number,side:number){
  const lift=Math.cos(out)
  return new V(side*Math.sin(out),-lift*Math.cos(angle),lift*Math.sin(angle))
}
const releasePoint=new V(.25,2.18,.30)
const deliveryDirection=direction(deliveryAngle,elevation,1)

// Keep the same gather to disguise the variation. Roll over a leg break,
// slide underneath the ball for a slider and show an angled seam on an
// outswinger. Only the hand rotates about the forearm at release.
function releaseRoll(e:Delivery|undefined,seconds:number){
  const seam=1.34*smooth((seconds+.22)/.2)*smooth((.22-seconds)/.2)
  if(!e||seconds<=-.17||seconds>=.20)return seam
  const type=e.delivery_type
  const angle=e.spin?(type==='Leg break'?.67:type==='Slider'?-.47:0):
    type==='Outswing'?-.31:type==='Change-up'?.51:0
  const load=type==='Outswing'?smooth((seconds+.17)/.135):smooth((seconds+.05)/.082)
  return seam+angle*load*smooth((.20-seconds)/.12)
}

// Blend into the front-foot brace by distance, so the shorter approach
// keeps the same planting point. Delay the no-ball plant for the extra
// reach. As the heel rises after release, pivot about the front spikes.
export function deliveryStride(z:number,overstep:boolean){
  const anchor=overstep?-8.62:-8.81
  // Even the quickest change-up approach needs a firm last 90 ms.
  const brace=smooth((z-anchor+.59)/(overstep?.245:.29))*smooth((-7.96-z)/.24)
  const roll=1.13*unit((z+8.4)/.34)
  const ankle=anchor-z+.192*(1-Math.cos(roll))+.098*Math.sin(roll)
  const settle=smooth((z+9.54)/.42)*smooth((-7.89-z)/.32)
  return {brace,roll,ankle,settle}
}

// Local seconds around release, spine pitch/yaw/roll, then swing and
// outward tilt for each upper arm and forearm. Raise the leading arm
// first, pull the elbow to the ribs and carry the right hand across the
// front hip. The delivery elbow is straight through the high arc.
const frames=[
  //                             bowling arm                       leading arm
  [-.43, .09, .24,-.05,      .83, .18, 2.38,-.55,                .68, .25, 2.30,-.46],
  [-.31, .01, .48,-.14,      .14, .26, 1.63,-.17,               1.26, .23, 2.39,-.28],
  [-.20,-.12, .72,-.25,     -.65, .23,  .18, .09,               2.36, .24, 2.87,-.14],
  [-.13,-.10, .68,-.22,    -1.12, .22,-1.04, .20,               2.39, .23, 2.82,-.20],
  [-.07, .02, .34,-.05,    -1.88, .22,-1.88, .22,               1.45, .24, 2.51,-.37],
  [-.04, .09, .03, .07,    -2.43, .23,-2.43, .23,                .61, .27, 2.07,-.26],
  [   0, .18,-.48, .225, deliveryAngle,elevation,deliveryAngle,elevation, -.23, .27, 1.35,-.07],
  [ .04, .34,-.77, .34,    -4.26, .21,-4.26, .21,               -.62, .19,  .92,-.01],
  [ .07, .46,-.9,  .37,    -4.92, .06,-4.92, .06,               -.78, .14,  .61, .06],
  [ .14, .54,-.96, .22,    -5.89,-.38,-5.38,-.64,               -.98, .12, -.18, .14],
  [ .23, .50,-.74, .11,    -6.15,-.49,-5.30,-.76,               -.84, .16, -.22, .22],
  [ .39, .33,-.28, .04,    -6.27,-.12,-5.21,-.42,               -.42, .22,  .61, .07],
  [ .57, .17,-.05, .01,    -6.43, .08,-5.14,-.16,               -.15, .21,  .79,-.05],
]

// Monotone Hermite curves ease direction changes without overshooting a
// straight elbow. Precompute slopes once, with the actual key spacing.
const slopes=frames.map((row,i)=>row.map((value,k)=>{
  if(!i||i===frames.length-1)return 0
  const a=frames[i-1],b=frames[i+1]
  const before=(value-a[k])/(row[0]-a[0]),after=(b[k]-value)/(b[0]-row[0])
  return before*after>0?2*before*after/(before+after):0
}))
// Equal arm angles also need equal angular velocity at both ends of the
// straight section, or interpolation introduces a small backwards bend.
frames.forEach((row,i)=>{
  if(row[4]===row[6]&&row[5]===row[7]){
    slopes[i][6]=slopes[i][4]
    slopes[i][7]=slopes[i][5]
  }
})

export function bowlingPose(e:Delivery|undefined,t:number,gait:ReturnType<typeof runningPose>,running:number,celebrate:number){
  // Using the normalized replay clock directly slows the wind-up on the
  // featured opening ball and speeds it up abruptly when the ball leaves.
  const seconds=e?(secondsAt(e,t)-actionTimes(e).approach)/(e.spin?1.26:1):-1
  const action=smooth((seconds+.72)/.29)*smooth((.57-seconds)/.24)
  let i=0
  while(i<frames.length-2&&seconds>frames[i+1][0])i++
  const a=frames[i],b=frames[i+1],dt=b[0]-a[0],u=unit((seconds-a[0])/dt)
  const angle=(k:number)=>lerp(a[k],b[k],smooth(u))+dt*u*(1-u)*((1-u)*slopes[i][k]-u*slopes[i+1][k])
  const rise=smooth(celebrate)
  const response=reaction(e,t)
  const wicket=response?.actor==='bowler'?response:undefined
  const turn=wicket?.turn??0,pull=wicket?.pull??0,settle=wicket?.settle??0
  const jog=running*(1-rise)
  const across=gait(1,4).subtract(gait(0,4))

  // Individual gathers range from chest-on with a wide backswing to
  // side-on with a high leading arm. A spinner coils a little further
  // and stays more upright on the way through. Preserve the same straight
  // arm and release solution from the final load to the start of the pull.
  const number=e?shirtNumber(e.bowler):0
  const spin=e?.spin?1:0
  const coil=(number%5-2)*.09+.09*spin
  const sweep=(Math.floor(number/5)%5-2)*.055
  const gather=smooth((seconds+.50)/.235)*smooth((-.075-seconds)/.107)
  const follow=smooth((seconds-.07)/.14)*smooth((.46-seconds)/.20)
  const lean=lerp(.06+(spin?.095:.174)*jog,angle(1),action)+.095*(pull-settle)
    +gather*(sweep*.38+.046*spin)-follow*(.123*spin+coil*.26)
  const yaw=lerp(-Math.atan2(across.z,across.x)*jog,angle(2),action)+.53*turn
    +coil*gather-follow*(coil*.56+.06*spin)
  const roll=lerp(Math.atan2(across.y,across.x)*jog,angle(3),action)-.1*(pull-settle)
    -.36*coil*gather+follow*.39*sweep

  function arm(j:number,shoulder:V){
    const side=j*2-1,k=j?4:8
    const swing=j?gather*(sweep+.14*spin)-.55*sweep*follow:coil*.59*gather
    const flare=j?gather*(.79*sweep-.25*coil)+follow*.53*coil:-.34*sweep*gather
    const segment=(joint:number,key:number,rest:V)=>{
      const run=gait(j,joint).subtract(gait(j,joint-1)).normalize()
      const base=V.Lerp(rest,run,jog).normalize()
      return V.Lerp(base,direction(angle(key)+swing,angle(key+1)+flare,side),action).normalize()
    }
    const lower=j?pull:turn
    const elbow=segment(5,k,direction(.04+rise*2.19-lower*(j?2.6:2.17),.22+rise*.41-.35*lower,side))
    const hand=segment(6,k+2,direction(.30+rise*2.48-(j?.26*pull+.73*settle:2.04*turn),
      .06+rise*.36-(j?.66*pull:.36*turn),side))
    if(j&&Math.abs(seconds)<.11){
      // Elevate the shoulder along the line of reach. Correct only the
      // arc's aim so the hand passes through the fixed release point
      // without losing its forward momentum or stretching either bone.
      const weight=1-smooth(Math.abs(seconds)/.11)
      const line=releasePoint.subtract(shoulder)
      const lift=line.length()-upper-forearm
      line.normalize()
      shoulder.addInPlace(line.scale(lift*weight))
      const offset=line.subtract(deliveryDirection).scale(weight)
      elbow.addInPlace(offset).normalize()
      hand.addInPlace(offset).normalize()
    }
    const bend=shoulder.add(elbow.scale(upper))
    // A forward reference flips the hand whenever the forearm points
    // down the pitch. Start palm-in, then roll the fingers behind the
    // seam on the way up and smoothly unwind across the chest.
    const across=V.Cross(hand,V.Left()).normalize()
    const wristRoll=j?releaseRoll(e,seconds):0
    const axis=across.scale(Math.cos(wristRoll)).add(V.Cross(hand,across).scale(Math.sin(wristRoll)))
    return {bend,grip:bend.add(hand.scale(forearm)),axis}
  }
  return {lean,yaw,roll,arm}
}
