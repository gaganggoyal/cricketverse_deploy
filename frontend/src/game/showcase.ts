import lines from '@/data/showcase.json'
import type { Outcome } from '@/types'
import type { Game } from './engine'

export type Ending = 'win'|'catch'|'saved'
export type Cue = Ending|'yorker'|'drive'|'single'|'bowled'|'square'|'pressure'|'start'|'last'|'high'
export const script=(id:Cue)=>lines.find(line=>line.id===id)!

type Shot = {
  outcome:Outcome; cue:Cue; type:string; speed:number; sector:string
  x:number; z:number; wicket?:'Bowled'|'Caught'
}
const over:Shot[]=[
  {outcome:'0',cue:'yorker',type:'Yorker',speed:144,sector:'pitch',x:.45,z:-6.2},
  {outcome:'4',cue:'drive',type:'Full',speed:141,sector:'extra cover',x:59,z:33},
  {outcome:'1',cue:'single',type:'Change-up',speed:121,sector:'mid on',x:-13,z:18},
  {outcome:'W',cue:'bowled',type:'Seam up',speed:146,sector:'stumps',x:0,z:-10.06,wicket:'Bowled'},
  {outcome:'1',cue:'square',type:'Short',speed:139,sector:'square leg',x:-25,z:-8},
]
const endings:Record<Ending,Shot>={
  win:{outcome:'6',cue:'win',type:'Full',speed:143,sector:'long on',x:-35,z:73},
  // Leave a visible strip of grass behind the planted outside shoe.
  catch:{outcome:'W',cue:'catch',type:'Full',speed:143,sector:'long on',x:-26.5,z:58,wicket:'Caught'},
  saved:{outcome:'2',cue:'saved',type:'Full',speed:143,sector:'long on',x:-24,z:53},
}
export const take=(game:Game,ball:number)=>game.showcase?(over[ball]??endings[game.showcase]):undefined
export const takes:Ending[]=['win','catch','saved']
