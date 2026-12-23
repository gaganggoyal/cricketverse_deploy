import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import type { Delivery } from '@/game/engine'
import { actionTimes, contact, deliveryPhysics, finish, lerp, release, unit } from '@/game/flight'
import { ballRadius } from './director'

const ease=(n:number)=>unit(n)**2*(3-2*unit(n))

// Shuffle out to the spinner, then reverse the steps after the bails
// have fallen. Keep the same guard before the charge and on returning.
export function charge(t:number){
  const progress=unit((t-release)/.155)-unit((t-.675)/.21)
  return {x:.19*progress,z:1.05*progress,progress}
}

export function chargeStep(t:number,side:number,width:number){
  const {x,z,progress}=charge(t)
  const step=ease((progress-(side>0?0:.42))/.58)
  const lift=Math.sin(Math.PI*step)
  // Subtract the movement of the pelvis to pin each planted foot in
  // world space. Swing the pads outwards as the trailing leg passes.
  return new V(side*(.132+.093*lift)+x-.19*step,.118+.122*lift,
    -side*width+1.05*step-z)
}

// The stance follows the player across innings and changes of strike.
// Vary the width, shoulder angle and pickup independently of the face.
export function battingPose(e:Delivery|undefined,t:number,shirt:number,carry:number){
  const width=.18+.009*(shirt%5)
  const guard=.87+.035*(shirt%7)
  const tap=e?Math.sin(Math.PI*unit((t-.017)/.115))**2:0
  const check=e&&shirt%3===0?Math.sin(Math.PI*unit((t-.133)/.083))**2:0
  const mark=tap+check
  const physics=e&&deliveryPhysics(e)
  const height=physics?.height??.44
  const leave=!e||['WD','NB','B','LB'].includes(e.outcome)
  const beaten=e?.wicket_type==='Bowled'||e?.wicket_type==='LBW'||e?.wicket_type==='Stumped'
  const defend=e?.outcome==='0'
  const loft=e?.outcome==='6'||e?.wicket_type==='Caught'
  const drive=e?.outcome==='4'
  const pickup=(defend?.67:loft?1.56:drive?1.31:1.14)+.083*(shirt%4)
  const back=e?.delivery_type==='Short'&&height>.84
  const low=height<.325
  // Measure the shot from the impact point in the striker's coordinates.
  // A straight drive follows the line of the ball. The wider the target,
  // the further the shoulders and wrists come through towards that side.
  const bearing=e&&!leave&&!beaten&&!defend?
    Math.atan2(-e.landing.x-.22,Math.max(0,e.landing.z+8.15)):0
  const side=Math.sin(bearing)
  // A short ball sits up on a lively pitch, but can stay very low on a
  // damp one. Choose the foot and head height from the simulated bounce.
  const recover=ease((t-.55)/.19)
  // Once the stumps have gone, let the shoulders fold and the blade
  // hang. Hold through the dead-ball interval, including reverse seeks.
  const bowled=e?.wicket_type==='Bowled'?ease((t-.655)/.22):0
  const set=(1-recover)*(1-carry)
  const load=ease((t-.288)/.126)*set*(leave?.28:1)
  // Hold the crease on a leave. A partial step would hold the shoe
  // above the strip for the whole delivery.
  const step=leave?0:ease((t-.307)/.113)*set
  const front=back?0:step
  const rear=back?step:0
  const trigger=ease((t-.19)/.093)*(1-ease((t-.29)/.075))
  // Fold over the front pad for a block. Step through the line of a
  // drive, but brace on a shorter base to hit up and over the infield.
  const dip=load*(back?.035:low?.139:defend?.117:loft?.061:drive?.105:.085)+.016*trigger+.031*bowled
  const hipX=(.055+.031*side)*load+.022*trigger
  const hipZ=(back?-.075:loft?.071:drive?.194:low?.148:.12)*load-.029*trigger
  // The replay clock changes rate at contact. Use physical seconds on
  // both sides, so running three doesn't slow the swing to a crawl.
  const seconds=!e||!physics?-1:(t-contact)*(t<contact?
    physics.time/(contact-release):actionTimes(e).outfield/(finish-contact))
  const open=ease((seconds+(loft?.218:defend?.117:.16))/.34)*(1-recover)*(leave?.14:1)
  const turn=lerp(lerp(guard,defend?.43:.04+side*.22,open),.54,bowled)
  const look=.035+load*(back?.077:low?.50:.377)+.167*mark+.25*bowled*bowled
  const extension=beaten?.46:defend?.16:loft?1:.77
  const swing=leave?0:unit(1+seconds/(back?.196:loft?.19:defend?.128:.151))
  const through=leave?0:unit(seconds/(defend?.114:loft?.253:.208))
  const follow=through*(2-through)*extension*set
  // The bat face bisects the incoming and outgoing lines on a drive.
  // Roll it further on a horizontal-bat cut or pull, then unwind.
  const cross=ease((height-.52)/.57)
  const face=.5*bearing+.68*side*cross
  const wrist=face*ease((seconds+.15)/.15)
    *(1-ease((seconds-.019)/.23))*set
  // A batter reaching down for a yorker rises with the shot. Keep the
  // helmet behind the path of the handle as the wrists turn over.
  const lean=.255+.087*mark+load*(back?-.105:low?.36-.22*follow:loft?-.025:drive?.212:defend?.266:.164)+.28*bowled

  function bat(waist:number){
    const gripHeight=Math.max(.808,waist+.024+load*(back?.27+.17*cross*Math.abs(side):low?-.007:.108))
    // Place the ball centre one radius beyond the 24–25 mm striking
    // face. The bat leans through a loft and stays upright on a block.
    const gap=ballRadius+.025
    const depth=gap*Math.cos(face)
    const extraReach=defend?.008:loft?(low?.071:.122):drive?.034:low?.031:.018
    const reach=Math.min(.746,Math.max(.49,gripHeight-height+extraReach))
    const impact=Math.acos(Math.max(-1,Math.min(1,(gripHeight-height)/Math.hypot(reach,depth))))-Math.atan2(depth,reach)
    // Check the bat on a defensive stroke. Roll the wrists across the
    // body for a pull or cut, and finish above the shoulder on a loft.
    const end=beaten?2.23:defend?impact+.29:loft?3.38:back?Math.max(impact+.18,2.04):2.55
    const start=leave?-.44:lerp(-.39,-pickup,load)
    const stroke=lerp(start,impact,swing*swing)+(end-impact)*through*(2-through)
    const waggle=(1-carry)*(1-load)*(1-bowled)*Math.sin(t*31+.33*(shirt%11))
    const lift=lerp(lerp(stroke,-.34,recover)-.093*waggle,-.074,mark)+.53*bowled
    const outside=1-swing
    const dir=new V(side*follow*(back?1.55:.58)+.26*outside*(1-mark),-Math.cos(lift),Math.sin(lift)).normalize()
    const hands=new V(.27+side*follow*(back?.095:.132)+.047*outside-.03*bowled,
      gripHeight+(back?.14:.42)*follow+.028*waggle-.102*bowled,
      .18+.024*waggle+load*.238+(back?.045:.298)*follow+.09*bowled)
    if(!leave&&!beaten){
      // Solve the grip backwards from the ball in striker coordinates,
      // keeping both gloves and the blade on the same rigid handle.
      const strike=new V(.22-gap*Math.sin(face),
        height+reach*Math.cos(impact)-depth*Math.sin(impact),
        .79-reach*Math.sin(impact)-depth*Math.cos(impact))
      hands.copyFrom(V.Lerp(hands,strike,ease(1-Math.abs(seconds)/.139)))
    }
    // The corners of the 96 mm toe descend below its centre when the
    // face opens. Clear the raised strip even through a rolled yorker.
    const floor=.02+Math.max(.004,.052*Math.hypot(dir.x,dir.z))-dir.y*.78
    hands.y=Math.max(floor,lerp(hands.y,floor,mark))
    return {hands,dir}
  }
  const advance=(drive?.351:loft?.164:defend?.254:low?.31:.216)+.034*side
  return {width,load,front,rear,advance,dip,lean,hipX,hipZ,turn,look,follow,wrist,bat}
}
