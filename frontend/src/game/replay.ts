import type { Delivery } from './engine'
import { contact, decisionTime, finish, lerp, playback, release, secondsAt, unit } from './flight'

// [elapsed replay fraction, pose]. Give the delivery and contact time to
// breathe even for a 145 km/h ball, then dwell on the decisive action.
type Mark = [number,number]
function marks(e:Delivery):Mark[] {
  // Keep the running legs at a uniform replay speed. The showcase save
  // has a separate cue for the outfielder reaching the ball.
  if(!e.cue && (e.outcome==='2'||e.outcome==='3')){
    return [[0,0],[.17,release],[.34,contact-.035],[.45,contact],[.535,contact+.017],[.91,finish],[1,1]]
  }
  const wicket=e.wicket_type==='Bowled'
  const late=e.wicket_type==='Caught'||e.wicket_type==='Run out'||e.cue==='saved'
  const edge=e.runs>=4 ? decisionTime(e) : finish
  return [
    [0,0],[.17,release],[.34,contact-.035],[.45,contact],
    ...(wicket?[[.57,decisionTime(e)],[.75,.58]] as Mark[]:
      [[.56,contact+.03],[late?.71:.76,edge-.06],[late?.88:.83,edge]] as Mark[]),
    [1,1],
  ]
}

function map(m:Mark[],value:number,from:0|1) {
  const to=from===0?1:0
  const x=unit(value)
  for(let i=1;i<m.length;i++){
    const a=m[i-1],b=m[i]
    if(x<=b[from])return lerp(a[to],b[to],(x-a[from])/(b[from]-a[from]))
  }
  return 1
}

export function replayPose(e:Delivery,elapsed:number) {return map(marks(e),elapsed,0)}
export function replayFraction(e:Delivery,pose:number) {return map(marks(e),pose,1)}
export function frameStep(e:Delivery,pose:number,direction:number) {
  return playback(e,unit((secondsAt(e,pose)+direction/60)/(secondsAt(e,1))))
}
export function reviewPoint(e:Delivery):MarkLabel {
  if(e.wicket_type==='Caught')return ['Catch',finish]
  if(e.wicket_type==='Run out'||e.wicket_type==='Bowled'||e.wicket_type==='Stumped')return ['Wicket',decisionTime(e)]
  if(e.runs>=4)return ['Rope',decisionTime(e)]
  if(e.cue==='saved')return ['Save',finish]
  return ['Finish',finish]
}
type MarkLabel=[string,number]
