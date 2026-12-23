import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import type { Delivery } from '@/game/engine'
import { keeperDepth, secureTake } from '@/game/keeper'
import { actionTimes, contact, decisionTime, field, finish, keeperStart, lerp, outsideLimit, playback, returnHold, secondsAt, trajectory, unit, type Point } from '@/game/flight'

const ease=(x:number)=>unit(x)**2*(3-2*unit(x))
const turn=(a:number,b:number,t:number)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*ease(t)
const bearing=(a:V,b:V)=>Math.atan2(b.x-a.x,b.z-a.z)
const along=(root:V,yaw:number,local:V)=>new V(
  root.x+local.z*Math.sin(yaw)+local.x*Math.cos(yaw),
  root.y+local.y,
  root.z+local.z*Math.cos(yaw)-local.x*Math.sin(yaw)
)
const pivot=new V(0,0,8.15)
const scoop=new V(0,.036,.775)
const catchPoint=new V(0,1.36,.43)
const wideCatch=new V(.86,1.36,.39)
const throwingHand=new V(.215,1.88,.395)
const gloves=new V(0,.91,.47)

type ThrowTurn={phase:number,angle:number,rotation:number}

// The right foot sets first. Step the left towards the target and brace
// before release. Subtract the body's rotation from each ankle and boot
// so a planted heel and toe both stay in the same place on the grass.
export function throwStep(turn:ThrowTurn,side:number,gather:number,foot:V){
  const step=ease((turn.phase-(side>0?.07:.42))/.33)
  const angle=turn.angle*step-turn.rotation
  const c=Math.cos(angle),s=Math.sin(angle)
  const x=side*lerp(.123+.23*gather,.215,step)
  const z=lerp(foot.z-side*.13*gather,-side*.30,step)
  const y=foot.y-.02*gather+.09*Math.sin(Math.PI*step)
  foot.set(x*c+z*s,y,z*c-x*s)
  return angle+(side>0?.46*step:0)
}

export type FieldingPose = {
  gather:number
  crouch:number
  windup:number
  follow:number
  look:number
  left:V
  right:V
  lunge?:{
    brace:number
    reach:number
    sink:number
    trail:number
    lead:number
  }
}

// Times are seconds either side of the actual catch. Plant the outside
// shoe first, then open the stance. The knees flex after the ball reaches
// both hands, before the fielder stands and shows the ball to the umpire.
function boundaryCatch(delta:number,look:number):FieldingPose {
  const brace=ease((delta+.78)/.35)
  const trail=ease((delta+.77)/.32)-ease((delta-.35)/.31)
  const lead=ease((delta+.43)/.35)-ease((delta-.58)/.3)
  const reach=ease((delta+.45)/.45)-ease((delta-.02)/.6)
  const sink=ease(delta/.22)-ease((delta-.24)/.56)
  const gather=ease((delta+.49)/.48)
  const tuck=ease(delta/.32)
  const lift=ease((delta-.84)/.49)
  const centre=V.Lerp(wideCatch,new V(.4*sink,1.16-.2*sink,.345),tuck)
  return {
    gather,crouch:0,windup:0,follow:0,look,
    lunge:{brace,reach,sink,trail,lead},
    left:V.Lerp(centre.add(new V(-.051,0,0)),new V(-.52,1.57,.13),lift),
    right:V.Lerp(centre.add(new V(.051,0,0)),new V(.38,1.92,.13),lift),
  }
}

// At the intercept, the centre of the ball is between the palms. The right
// hand then keeps possession up to the overarm release. Off-hand points
// towards the keeper during the transfer, then tucks across the body.
function fieldingPose(delta:number,high:boolean,duration:number,look:number):FieldingPose {
  const preparation=high?.67:.45
  const gather=ease(1+delta/preparation)
  const up=ease(delta/(duration*.49))
  const windup=ease((delta/duration-.45)/.33)
  const fire=ease((delta/duration-.78)/.22)
  const follow=ease((delta-duration)/.34)
  // Lower the hand target with the shoulders as the sprint ends. A fixed
  // target on the turf pulls the arms straight before the knees have bent.
  const height=delta<0&&!high?unit(-delta/preparation):up
  const secure=V.Lerp(high?catchPoint:scoop,new V(0,1.16,.305),height)
  const right=secure.add(new V(.051,.034*(1-up)*Number(!high),0))
  const left=secure.add(new V(-.051,.034*(1-up)*Number(!high),0))
  if(high){
    // Keep both hands around the ball until it is secure, then raise it.
    const lift=ease((delta-.42)/.49)
    return {gather,crouch:.26*(1-up),windup:0,follow:0,look,
      left:V.Lerp(left,new V(-.52,1.57,.13),lift),
      right:V.Lerp(right,new V(.38,1.92,.13),lift)}
  }
  const cocked=V.Lerp(right,new V(.32,1.66,-.475),windup)
  // Carry the ball out around the shoulder. A straight line through that
  // joint folds the forearm back on itself and flips the elbow mid-throw.
  const sweep=4*windup*(1-windup)
  cocked.x+=.39*sweep
  cocked.z+=.15*sweep
  const arc=V.Lerp(cocked,throwingHand,fire)
  arc.y+=Math.sin(Math.PI*fire)*.195
  return {gather,crouch:gather*(1-up),windup:windup*(1-fire),follow,look,
    left:V.Lerp(V.Lerp(left,new V(-.18,1.42,.63),windup),new V(-.24,1.04,.12),fire),
    right:V.Lerp(arc,new V(-.18,1.07,.54),follow)}
}

// Ease into a sprint and brake before receiving. Integrating a trapezoidal
// speed profile lets the feet advance by distance, including when seeking.
function approach(seconds:number,window:number,brake?:number){
  const ramp=Math.min(.42,window*.32)
  const coast=brake??ramp
  const length=window-(ramp+coast)/2
  const t=unit(seconds/window)*window
  const distance=t<ramp?t*t/(2*ramp):t>window-coast?length-(window-t)**2/(2*coast):t-ramp/2
  return {fraction:distance/length,speed:Math.min(1,t/ramp,(window-t)/coast)}
}

// Aim across the line just inside the rope. Reserve space for outstretched
// arms and let the ball escape past the fingertips before the slide stops.
// A distant sweeper runs on, decelerating only once the shot has beaten them.
function chasePlan(e:Delivery,start:V,stop:V,hit:number,total:number){
  const rope=secondsAt(e,decisionTime(e))-hit
  const attempt=rope-.12
  const target=V.FromArray(trajectory(e,playback(e,(hit+attempt)/total)))
  target.y=0
  const gap=V.Distance(start,target)
  const pace=(gap-1.64)/(attempt-.19-.42/2)
  const line=target.subtract(pivot).normalize()
  const path=target.subtract(start).normalize()
  const dive=e.outcome==='4'&&pace>=3&&pace<=7.1&&Math.abs(V.Dot(line,path))<.55
  const brake=dive?.51:1.02
  const window=(dive?attempt:rope)-.19+brake
  if(dive){
    stop.copyFrom(start.add(path.scale(gap-1.64+pace*brake/2)))
  }else{
    const limit=(window-(.42+brake)/2)*7.1
    const distance=V.Distance(start,stop)
    if(distance>limit)stop.copyFrom(V.Lerp(start,stop,limit/distance))
  }
  const speed=V.Distance(start,stop)/(window-(.42+brake)/2)
  return {window,brake,rope,attempt:dive?attempt:undefined,stride:unit(speed/3)}
}

// Seconds from the first contact with the turf. Load the last stride,
// flatten out during flight, then prop up on the elbows as the skid ends.
function divePose(delta:number){
  if(delta<-.56)return
  const flight=unit((delta+.36)/.36)
  const prop=ease((delta-.28)/.48)
  const lift=Math.sin(Math.PI*flight)
  return {
    weight:ease((delta+.56)/.2),
    lean:.58+.94*ease((delta+.44)/.41)-.39*prop,
    waist:.82-.64*flight**2+.024*prop,
    swing:ease((delta+.41)/.36),
    lift,prop,
  }
}

export function fieldingPlan(e:Delivery,power:boolean) {
  const high=e.wicket_type==='Caught', direct=e.wicket_type==='Run out'
  const reaching=high&&e.cue==='catch'
  if(!high&&!direct&&(!e.runs||['WD','NB'].includes(e.outcome)))return
  const collect=high||direct||e.runs<4
  const kind=high?'catch':direct?'runout':collect?'return':'chase'
  const {hit,total,outfield}=actionTimes(e)
  const end=V.FromArray(trajectory(e,finish))
  // A direct hit needs a proper pickup before the ball reaches the stumps.
  if(direct)end.set(13,.036,-1)
  const face=bearing(end,pivot)
  const offset=reaching?wideCatch:high?catchPoint:scoop
  const stop=along(end,face,offset.scale(-1))
  if(!collect){
    stop.y=0
    stop.scaleInPlace(Math.min(1,64/stop.length()))
  }
  const receiver=new V(end.x<0?-.48:.48,0,10.98)
  const receiveYaw=bearing(receiver,stop)
  const target=direct?new V(0,.38,-10.06):along(receiver,receiveYaw,gloves)
  const throwYaw=bearing(stop,target)
  const angle=turn(face,throwYaw,1)-face
  const origin=along(stop,throwYaw,throwingHand)
  const flight=Math.max(.42,V.Distance(origin,target)/34)
  const transfer=high?.74:e.cue==='saved'?.83:.67
  const deadline=direct?outfield:total-hit-returnHold
  const pickup=high||!collect?outfield:Math.max(.75,Math.min(outfield,deadline-flight-transfer))
  const release=pickup+transfer
  const arrival=release+flight
  const depth=keeperDepth(e)
  const distanceIn=Math.hypot(receiver.x-keeperStart,depth-receiver.z)
  const approachTime=Math.min(arrival-.8,.64+distanceIn/6.2)
  const runYaw=Math.atan2(receiver.x-keeperStart,receiver.z-depth)

  // In the simulation a sector can be farther from the stock field than a
  // human can run. Set the relevant sweeper in that sector BEFORE delivery,
  // preserving the outside limit in each fielding phase.
  const stations=field(e,power).map(p=>V.FromArray(p))
  const firstDeep=stations.length-outsideLimit(e,power)
  const window=pickup-.19-(reaching?.45:0)
  const reach=Math.max(1,(window-.42)*7.1)
  let index=-1, distance=Infinity
  for(let i=1;i<stations.length;i++){
    const start=stations[i]
    if(reaching&&i<firstDeep)continue
    const d=V.Distance(start,stop)
    // Test the actual interpolated station. An oblique sprint towards a
    // catch can still put an extra fielder outside the circle.
    if(collect&&i<firstDeep&&d>reach&&V.Lerp(stop,start,reach/d).length()>26)continue
    if(d<distance){index=i;distance=d}
  }
  const start=stations[index]
  if(reaching){
    // Block the showcase sweeper across long-on. Run along the boundary
    // into the lunge, leaving the original flight and landing point intact.
    start.copyFrom(along(stop,face,new V(-10.3,0,4)))
    distance=V.Distance(start,stop)
  }
  if(collect&&distance>reach)start.copyFrom(V.Lerp(stop,start,reach/distance))
  const chase=collect?undefined:chasePlan(e,start,stop,hit,total)
  const metres=V.Distance(start,stop)
  const path=bearing(start,stop)
  const first=bearing(start,pivot)
  const outgoing=(elapsed:number):Point=>{
    if(direct){
      const k=unit(elapsed/pickup)
      const from=trajectory(e,contact)
      return [lerp(from[0],end.x,k),.036+(from[1]-.036)*Math.abs(Math.cos(k*8))*(1-k)**2,lerp(from[2],end.z,k)]
    }
    return trajectory(e,lerp(contact,finish,unit(elapsed/pickup)))
  }
  const airborne=(elapsed:number):Point=>{
    if(direct&&elapsed>arrival){
      // After striking the wood, the return ricochets down and away instead
      // of hanging halfway up the stumps for the rest of the shot.
      const dt=elapsed-arrival
      const drift=1-Math.exp(-2.5*dt)
      const drop=Math.sqrt(2*(target.y-.036)/9.81)
      const height=dt<drop?target.y-4.905*dt*dt:
        .036+.125*Math.abs(Math.sin((dt-drop)*10))*Math.exp(-4*(dt-drop))
      return [-2.2*drift,height,target.z-1.12*drift]
    }
    const k=unit((elapsed-release)/flight)
    const point=V.Lerp(origin,target,k)
    point.y+=.5*9.81*flight**2*k*(1-k)
    return point.asArray() as Point
  }

  // Everything is a pure sample of the delivery clock. Camera changes,
  // pausing, scrubbing and replay never depend on the preceding frame.
  return (t:number)=>{
    const elapsed=secondsAt(e,t)-hit
    const delta=elapsed-pickup
    const {fraction,speed}=approach(elapsed-.19,chase?.window??window,chase?.brake)
    const position=V.Lerp(start,stop,fraction)
    const run=speed*(chase?.stride??unit(metres/2))
    const dive=chase?.attempt===undefined?undefined:divePose(elapsed-chase.attempt)
    const facingPath=turn(first,path,(elapsed-.08)/.42)
    const yaw=chase?(chase.attempt===undefined?turn(facingPath,bearing(stop,end),(elapsed-chase.rope)/1.02):facingPath):
      turn(facingPath,face,1+(delta+(reaching?.45:0))/.45)
    const throwTurn=high||!collect?undefined:{angle,phase:delta/transfer,rotation:angle*ease(delta/(transfer*.75))}
    const facing=yaw+(throwTurn?.rotation??0)
    const ball=outgoing(elapsed)
    const look=high?-Math.atan2(ball[1]-1.55,Math.max(1,Math.hypot(ball[0]-position.x,ball[2]-position.z))):.16
    const pose=reaching?boundaryCatch(delta,look):collect?fieldingPose(delta,high,transfer,look):undefined
    if(delta>=0&&pose){
      const held=along(position,facing,pose.right)
      // The centre moves from between the hands into the throwing palm.
      const shift=reaching?ease((delta-.58)/.22):high?ease((delta-.21)/.2):ease((delta/transfer-.24)/.2)
      const centre=along(position,facing,V.Center(pose.left,pose.right))
      centre.y-=.034*(1-ease(delta/(transfer*.49)))*Number(!high)
      if(!high&&elapsed>=release) ball.splice(0,3,...airborne(elapsed))
      else V.Lerp(centre,held,shift).toArray(ball)
    }
    // Come up to cover the stumps, braking before turning to take the
    // return. A spin keeper already standing up only needs a short step.
    const keeper=kind==='return'?receive(elapsed):undefined
    if(keeper&&elapsed>=arrival)along(receiver,receiveYaw,keeper.gloves).toArray(ball)
    const trail=(age:number)=>{
      if(elapsed<=pickup)return outgoing(elapsed-age)
      if(!high&&collect&&elapsed>=release+age&&elapsed<arrival)return airborne(elapsed-age)
    }
    return {kind,index,position,facing,run,pose,dive,throwTurn,metres:metres*fraction,ball,end,elapsed,pickup,release,arrival,keeper,trail}
  }

  function receive(elapsed:number){
    const {fraction,speed}=approach(elapsed-.18,approachTime)
    const line=turn(Math.PI,runYaw,(elapsed-.05)/.38)
    const {lift,settle,reach}=secureTake(elapsed-arrival)
    return {
      x:lerp(keeperStart,receiver.x,fraction),z:lerp(depth,receiver.z,fraction),
      yaw:turn(line,receiveYaw,(elapsed-approachTime+.08)/.68),
      metres:distanceIn*fraction,run:speed*unit(distanceIn/2.5),
      hands:ease((elapsed-arrival+.52)/.4),lift,gloves:new V(.123*settle,gloves.y+lift*.15-settle*.155,reach)
    }
  }
}
export type FieldingPlay=ReturnType<NonNullable<ReturnType<typeof fieldingPlan>>>
