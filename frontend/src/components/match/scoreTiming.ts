import type { Delivery } from '@/game/engine'
import { actionTimes, hasReturn, playback } from '@/game/flight'
import { fieldingPlan } from './fielding'

const times=new WeakMap<Delivery,number>()

// Live scores, the stadium screen and replay all use the same pose clock.
// Station selection varies by powerplay but the throw's flight does not.
export function scoreTime(e:Delivery) {
  const usual=.89
  if(!hasReturn(e))return usual
  const cached=times.get(e)
  if(cached!==undefined)return cached
  const play=fieldingPlan(e,false)?.(1)
  if(play?.kind!=='return')return usual
  const {hit,total}=actionTimes(e)
  const pose=Math.max(usual,playback(e,(hit+play.arrival+.01)/total))
  times.set(e,pose)
  return pose
}
