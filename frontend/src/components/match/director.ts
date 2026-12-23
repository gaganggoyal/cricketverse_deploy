import type { Delivery } from '@/game/engine'
import { actionTimes, contact, finish, keeperBall, lerp, release, unit, type Point } from '@/game/flight'
import type { FieldingPlay } from './fielding'
import { betweenWickets, sprintProgress, strikerZ } from './running'
import { reaction } from './reactions'
import { keeperDepth } from '@/game/keeper'
import { bowlingRun } from './bowling'

export type CameraPosition = boolean | 'opening' | 'aerial' | 'stumps' | 'player'

const smooth=(n:number)=>unit(n)**2*(3-2*unit(n))
const shot=(name:string,eye:Point,focus:Point,fov:number,scale=1)=>({name,eye,focus,fov,scale})

export const ballRadius=.039

// A wide view can otherwise project the ball to less than one pixel on a
// phone. Keep the close lens unchanged and only enlarge the visible mesh.
// The same recorded position still determines contacts, catches and runs.
export function ballScale({eye,focus,fov,scale}:ReturnType<typeof shot>,ball:Point,height:number,minPixels=2.4){
  if(!(height>0))return scale
  const dx=focus[0]-eye[0],dy=focus[1]-eye[1],dz=focus[2]-eye[2]
  const depth=((ball[0]-eye[0])*dx+(ball[1]-eye[1])*dy+(ball[2]-eye[2])*dz)/Math.hypot(dx,dy,dz)
  const minimum=minPixels*depth*Math.tan(fov/2)/(height*ballRadius)
  return Math.max(scale,Math.min(12,minimum))
}

const endOn:Point=[2.25,3.57,-67]
const striker:Point=[-6.7,1.06,-22]

// Project the departing ball onto the vertical plane through the striker.
// Ease the lens out just enough to see both the follow-through and the ball
// above the score strip, even when the ball travels towards the camera.
function holdStroke(player:boolean,[x,y,z]:Point,seconds:number){
  const eye=player?striker:endOn
  const [cx,cy,cz]=player?[-.18,.69,8.64]:[0,.8,8.85]
  const dx=cx-eye[0],dz=cz-eye[2],distance=Math.hypot(dx,dz)
  const projection=distance**2/((x-eye[0])*dx+(z-eye[2])*dz)
  const u=((x-cx)*dz-(z-cz)*dx)*projection/distance
  const v=eye[1]+(y-eye[1])*projection
  const pan=Math.sign(u)*Math.max(0,Math.abs(u)-.6)/2
  const top=Math.max(1.9+.48*smooth(seconds/.2),v+.22)
  const bottom=Math.min(0,v-.16)
  const half=Math.max(distance*Math.tan((player?.084:.049)/2),(top-bottom)/1.5,(Math.abs(u)+1)/3)
  const aim=Math.max(top-.93*half,Math.min(cy,bottom+.57*half))
  return shot(player?'stroke':'bowler',eye,[cx+pan*dz/distance,aim,cz-pan*dx/distance],2*Math.atan(half/distance))
}

// Position, pan and zoom depend on recorded action, so a backwards seek
// gets the same framing as live play.
export function direct(e:Delivery|undefined,t:number,angle:CameraPosition,ball:Point,
  target:Point,crowd:boolean,play?:FieldingPlay) {
  if(angle==='opening'){
    // A short arc within the boundary keeps the far stands behind the wicket.
    const u=smooth(t), bearing=lerp(-.88,-.16,u), radius=lerp(60,38,u)
    return shot('flyover',[radius*Math.sin(bearing),lerp(33,13,u),-radius*Math.cos(bearing)],
      [0,0,lerp(-4,4,u)],lerp(.85,.64,u))
  }
  const [x,y,z]=ball
  const [tx,,tz]=target
  const post=unit((t-contact)/(finish-contact))
  const catching=e?.wicket_type==='Caught'
  const trackAfter=catching || (e?.runs??0)>=4 || play ? .006 : .03
  const side=angle===true
  const reverse=angle==='stumps'
  const live=angle===false
  if((live||angle==='player')&&e&&t>contact&&
      (catching||e.wicket_type==='Run out'||!e.is_wicket&&!['WD','NB','B','LB'].includes(e.outcome))){
    const seconds=post*actionTimes(e).outfield
    // Include frame 30 at 60 Hz even after rounding through the pose clock.
    if(seconds<=.5+1e-9)return holdStroke(!live,ball,seconds)
  }
  const azimuth=Math.atan2(tx,tz)
  const sx=Math.sin(azimuth),sz=Math.cos(azimuth)
  const overRope=e?.outcome==='6' && Math.hypot(x,z)>71
  // Stay on the catch or the landing through the decision. Only then
  // come back to the individual, leaving headroom for the raised blade.
  if((angle==='player'||live&&(!e?.cue||e.wicket_type==='Bowled'))&&t>.9){
    const r=reaction(e,t)
    const close=smooth((t-.9)/.1)
    if(r?.actor==='batter'){
      return shot('acknowledgement',[-4.4,1.21,-3.4],
        [-.14-.11*r.lift,1.42+.14*r.lift,8.76],lerp(.108,r.salute?.102:.076,close))
    }
    if(r?.actor==='bowler'){
      const {x,z}=bowlingRun(e,t)
      return shot('celebration',[9.95,1.18,3.1],[x,1.46,z+.05],lerp(.117,.073,close))
    }
  }
  // Once the ball has left the playing area, the normal tracker would be
  // pointed behind the seats. Hold on the section underneath the shot.
  if(overRope && (!live||(!crowd&&t<=.89)))return shot('landing',
    reverse?[44*sx+19*sz,5,44*sz-19*sx]:[36*sx,12,36*sz],[71*sx,3,71*sz],.36)
  // The showcase has an extended lead-in before the bowler reaches
  // their mark. Hold the striker in frame until the run-up starts.
  if((live||angle==='player')&&(!e||e.cue==='yorker'&&t<.098)){
    return shot('guard',[-6.2,1.05,-3.4],[-.15,1.25,8.77],lerp(.103,.097,smooth(t/.098)))
  }
  // At the start of a new over, introduce the bowler from the front
  // before cutting back behind the arm for the delivery.
  const introduce=live&&e?.ball===1&&!e.cue&&t<.18
  if((angle==='player'||introduce)&&e){
    // Stay with the striker through each change of direction. Cut back
    // to the return in time to see the keeper receive the throw.
    if((e.outcome==='2'||e.outcome==='3') && !e.cue && post>.24 && post<.85){
      const {distance,speed}=betweenWickets(sprintProgress(t),e.runs)
      const runner=strikerZ(distance)
      return shot('running',[-26,2.62,0],[-.48,.68,runner],lerp(.119,.158,speed))
    }
    // Follow the run from in front of the bowler. Zoom out before the
    // leading arm rises so the full delivery arc clears the top edge.
    const flight=unit((t-release)/(contact-release))
    if(flight<.13){
      const open=smooth((t-.135)/.075)
      const {x,z}=bowlingRun(e,t)
      // As the wider run crosses the umpire's line, frame both players
      // before centring the lens on the bowler for the front-foot plant.
      const pan=.85*smooth((t-.16)/.06)*smooth((-z-10.5)/3)
      const distance=Math.hypot(x+4.3,z+1)
      return shot('run-up',[-4.3,lerp(1.04,2.84,open),-1],[x+pan,lerp(1.37,.97,open),z],
        2*Math.atan(lerp(.57,1.58,open)/distance))
    }
    // Long lens just outside the bowler's line. Leave room for the score
    // strip under the bat, then hold the finish of the stroke on dot balls.
    if(post<=trackAfter||e.outcome==='0'&&!e.is_wicket){
      const settle=smooth((flight-.13)/.87)
      const reset=e.outcome==='0'&&!e.is_wicket?smooth((post-.32)/.68):0
      return shot('stroke',[striker[0],lerp(striker[1],3.36,reset),striker[2]],
        [lerp(1.46,-.18,settle),lerp(.69,1.29,reset),8.64],
        lerp(lerp(.168,.084,settle),.041,reset))
    }
  }
  if(live&&e?.cue==='yorker'&&t<.19){
    // Follow the approach from outside the non-striker's line, then cut
    // to the end-on view in time for the gather and front-foot plant.
    const {x,z}=bowlingRun(e,t)
    return shot('approach',[-3.25,2.52,-4.8],[x,.98,z],2.35/Math.hypot(x+3.25,z+4.8))
  }
  if(angle==='aerial'){
    // Start over the run-up, settle over the pitch, then follow the shot
    // from above. Slide with the ball so tall lofts cannot pass the lens.
    const gather=smooth(t/release),move=smooth(post*4)
    const lead=e?Math.min(0,bowlingRun(e,t).z+8):0
    const centre=lerp(lead+1,z,move)
    return shot('aerial',[14+x*move,30+y*move,-12+centre],[x*move,y*move,centre],
      lerp(lerp(.84,.61,gather),.38,smooth(post*1.65)),1.75)
  }
  if(reverse && (!e||post<=trackAfter||e.wicket_type==='LBW')){
    // Look past the striker's outside shoulder, just below bail height.
    return shot('stumps',[1.38,.48,10.65],[-.28,.66,6.25],1.05)
  }
  if(e && t>contact){
    if(crowd && (live && t>.932 && e.runs>=4 || overRope && t<=.89)) {
      return shot('terrace',[42*sx,3.5,42*sz],[72*sx,2.92,72*sz],lerp(.228,.179,smooth((t-.932)/.08)))
    }
    if(live && t>.89 && (['WD','NB','6','4'].includes(e.outcome)||e.wicket_type==='LBW')){
      return shot('signal',[6,2.1,11],[.16,1.18,-11.55],.141)
    }
    if(e.wicket_type==='Bowled' && post>.032){
      // Stay on the broken wicket first. Hold the next shot steady so
      // the drop of the shoulders reads before the bowler's reaction.
      if((live||angle==='player')&&t>=.66){
        return shot('dismissal',[-7.2,.75,-.75],[-.15,1.14,8.75],.133)
      }
      return shot('bails',reverse?[4.8,.66,11.8]:[-18,2.8,14],[0,.72,10.07],reverse?.42:.127)
    }
    if(keeperBall(e) && post>.03){
      if(e.wicket_type==='Stumped')return shot('keeper',[reverse?26:-26,2.1,11],[0,.8,9.65],.124)
      // Follow the ball across the pitch, settling on the gloves at the
      // actual depth. The pace bowler's keeper is well behind the wicket.
      const depth=keeperDepth(e)
      return shot('keeper',[reverse?26:-26,2.1,lerp(11,depth,.5)],[x,.84,Math.min(z+1.25,depth-.15)],.151)
    }
    if(e.outcome==='0'&&post>.05){
      if(live&&t>.89)return shot('reset',[-8,2.1,-8],[-.12,1.02,8.84],.145)
      // Ease away from the crease with the dead ball. Keep the player in
      // frame on the very short defensive shots.
      const distance=Math.hypot(x,z-8.15)
      return shot('defence',[side?-34:1.44,side?3.7:10.7,side?6:-57],
        [x*.7,.63,lerp(8.55,z,.7)],(side?.133:.085)+distance*(side?.013:.006),1.2)
    }
    if(play && (play.kind==='return'||play.kind==='runout')){
      const runout=play.kind==='runout'
      const end=runout?-10.06:10.98
      const time=play.elapsed
      if(time>=play.arrival-.35){
        // Pick up the crease as the throw reaches the keeper or the stumps.
        const pan=smooth((time-play.arrival+.35)/.35)
        return shot('crease',[side?32:-32,3,end],[x*(1-pan),lerp(y,.8,pan),lerp(z,end,pan)],lerp(.28,.13,pan),1.35)
      }
      if(time>play.release){
        const across=reverse?55:-55
        return shot('throw',[sz*across,15,-sx*across],[x,y+.18,z],.23,1.85)
      }
      if(time>play.pickup-.58){
        const close=smooth((time-play.pickup+.58)/.57)
        // The landing point can still be metres beyond the rolling ball.
        // Keep tracking the ball as the fielder enters the shot.
        const across=reverse?43:-43
        return shot('pickup',[across*sz,7,-across*sx],[x,.78,z],lerp(.22,.106,close),1.35)
      }
      if(post>.17)return shot('crossing',reverse?[-36,9,11]:[42,5.6,.15],[0,.54,0],.35)
    }
    if(post>trackAfter && (catching || e.runs>=4 || play)){
      // A long lens across the line of the hit preserves the speed of the
      // ball. Switch flank for the second angle and tighten on the hands.
      const flank=live||reverse?1:-1
      const close=smooth((post-.57)/.415)
      const high=y>3?Math.min(1.2,(y-3)*.25):0
      const end=catching?.067:e.runs===4?.115:.164
      const eye:Point=[-flank*sz*54,live?14:reverse?3.6:6,flank*sx*54]
      const focus:Point=[x,Math.max(.47,y-high+(catching?-.1*close:.12)),z]
      let fov=lerp(.275,end,close)
      if(play?.kind==='catch'&&post>.68){
        // Share the frame between the descending ball and the fielder.
        // Leave the bottom fifth for the score, including the last stride.
        const weight=smooth((post-.68)/.16)
        const {position:p}=play
        focus[0]=lerp(x,p.x,.5*weight)
        focus[2]=lerp(z,p.z,.5*weight)
        focus[1]=lerp(focus[1],Math.max(.93,.37*y+.38),weight)
        const distance=Math.hypot(focus[0]-eye[0],focus[2]-eye[2])
        const half=Math.max((y+1.2)/1.4,(Math.hypot(x-p.x,z-p.z)+2)/3)
        fov=Math.max(fov,2*Math.atan(half*weight/distance))
      }
      return shot(catching&&post>.83?'catch':'track',eye,focus,fov,lerp(1.85,1.25,close))
    }
  }
  const flight=unit((t-release)/(contact-release))
  const gather=smooth((t-.04)/.27)
  if(side){
    // Ease in from the front foot to the striker, retaining the keeper
    // at the far edge even when standing back to a fast bowler.
    const far=e?keeperDepth(e):14
    const near=lerp(e?bowlingRun(e,t).z-1.6:-21,6.7,flight)
    const middle=(near+far)/2
    const half=Math.max(2.1,(far-near+4)/3.35)
    return shot('square',[-34,3.7,middle],[0,.89,middle],
      2*Math.atan(half/34),lerp(1.12,1,smooth(flight)))
  }
  const progress=smooth(flight)
  return shot('bowler',endOn,[0,lerp(.22,.8,progress),lerp(lerp(-6.2,-3.8,gather),8.85,progress)],
    lerp(lerp(.192,.138,gather),.049,progress),lerp(1.42,1,progress))
}
