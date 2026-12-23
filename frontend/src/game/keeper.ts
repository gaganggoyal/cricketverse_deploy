import type { Delivery } from './engine'

const clamp=(k:number)=>Math.max(0,Math.min(1,k))
const ease=(k:number)=>clamp(k)**2*(3-2*clamp(k))

export const keeperStart=-.83

// The striker's stumps are at z=10.06. Stay inside the ring even at the
// highest pace. An older delivery may have no explicit spin classification.
export function keeperDepth(e:Delivery){
  if(e.wicket_type==='Stumped')return 11.14
  if(e.spin??e.speed_kmh<105)return 11.42
  return 15.6+10.2*clamp((e.speed_kmh-103)/40)
}

// Read the line and step across, leading with the nearer foot. Times here
// are real seconds relative to the ball passing the striker, even in replay.
export function keeperRead(e:Delivery,elapsed:number){
  const z=keeperDepth(e)
  const wide=e.outcome==='WD',collect=wide||e.outcome==='NB'
  const shift=wide?-.5:collect?.49:e.outcome==='B'?-.15:.18
  const clock=(elapsed+(collect?.22:.09))/(collect?.38:.33)
  const across=shift*ease(clock)
  const foot=(side:number)=>{
    // Facing the bowler, local +X is world -X. Cancel the pelvis motion
    // in the support foot's frame until that boot starts its own step.
    const stride=clamp((clock-(side*shift<0?0:.43))/.57)
    return {offset:across-shift*ease(stride),lift:Math.abs(shift)*.15*Math.sin(Math.PI*stride)}
  }
  return {x:keeperStart+across,z,foot}
}

// Give with the ball, draw both gloves towards the chest, then rise. The
// glove centre drives the ball too, so a reverse seek cannot lose the take.
export function secureTake(delta:number){
  const give=ease(delta/.18)
  const lift=ease((delta-.12)/.5)
  // On longer holds, lower the ball towards the throwing side.
  const settle=ease((delta-.55)/1.07)
  return {lift,settle,reach:.47-.135*give+.038*lift+.042*settle}
}

export function keeperTake(e:Delivery,elapsed:number,height:number,station=keeperRead(e,elapsed)){
  const {x,z}=station
  const travel=(z-.47-8.15)/Math.max(12,e.speed_kmh*.74/3.6)
  const delta=elapsed-travel
  const {lift,reach,settle}=secureTake(delta)
  const bounce=clamp((height-.16)/1.04)
  const y=.54+.57*bounce+lift*(.45-.33*bounce)-.155*settle
  const hands=ease((delta+.34)/.34)
  const across=.123*settle
  return {x:x-across,y,z:z-reach,across,reach,hands,lift,travel}
}
