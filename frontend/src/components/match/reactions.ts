import type { Delivery } from '@/game/engine'
import { finish, unit } from '@/game/flight'

const ease=(n:number)=>unit(n)**2*(3-2*unit(n))
export const reactionPoint=.96

export function reactionActor(e?:Delivery){
  if(!e)return
  if(e.is_wicket)return e.wicket_type==='Run out'?undefined:'bowler'
  if(e.outcome==='4'||e.outcome==='6')return 'batter'
}

// Work in the dead-ball portion of the replay clock. The same pose is
// recovered on a backward seek, regardless of playback speed or camera.
export function reaction(e:Delivery|undefined,t:number){
  if(!e||t<=finish)return
  const actor=reactionActor(e)
  if(!actor)return
  const phase=unit((t-finish)/(1-finish))
  if(actor==='bowler'){
    // The bowler has already appealed or raised both arms. Drop the
    // leading arm first and draw the bowling fist towards the ribs.
    const turn=ease((phase-.25)/.61)
    const pull=ease((phase-.39)/.28)
    return {actor:'bowler' as const,turn,pull,settle:ease((phase-.72)/.28)}
  }
  const salute=e.winningBoundary||e.cue==='win'||e.call==='hundred'||e.call==='fifty'
  // Free the top glove before rotating the bat away from the pads.
  // A routine boundary gets a glance and a nod to the other batter.
  const open=ease((phase-.06)/.37)
  const nod=Math.sin(Math.PI*ease((phase-.54)/.37))
  const lift=salute?ease((phase-.25)/.39):0
  const pump=salute?Math.sin(Math.PI*ease((phase-.41)/.49)):0
  return {actor:'batter' as const,salute,open,nod,lift,pump,settle:ease((phase-.72)/.28)}
}
