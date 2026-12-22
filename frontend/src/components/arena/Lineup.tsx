import { useState } from 'react'
import { batting, current, nameOf, type Game, type Side } from '@/game/engine'
import { teamRoles } from '@/game/roles'
import { matchKits } from '@/game/kits'
import type { PitchType } from '@/types'

export const pitchReport:Record<PitchType,string>={
  flat:'True bounce favours the batters.',
  bouncy:'Expect extra lift off a length.',
  seam:'Look for movement off the seam.',
  spin:'The surface offers grip for spin.',
  dusty:'A dry surface with plenty of turn.',
  damp:'Moisture gives the seamers an edge.',
  neutral:'An even contest between bat and ball.',
}

export function Lineup({game}:{game:Game}) {
  const m=game.setup
  const [side,setSide]=useState<Side>(current(game).side)
  const {captain,viceCaptain,keeper}=teamRoles(m,side)
  const kits=matchKits(m)
  return <div className="qc-xi">
    <h3>Playing XI</h3>
    <div className="qc-options" role="group" aria-label="Team sheet">
      {(['A','B'] as const).map(s=><button key={s} aria-pressed={side===s} onClick={()=>setSide(s)}>
        <i style={{background:kits[s]}}/>{nameOf(m,s)}
      </button>)}
    </div>
    <ol>{batting(m,side).map((p,i)=><li key={p.id}>
      <span>{i+1}</span><b>{p.name}
        {captain.id===p.id&&<abbr title="Captain">C</abbr>}
        {viceCaptain.id===p.id&&<abbr title="Vice-captain">VC</abbr>}
        {keeper.id===p.id&&<abbr title="Wicketkeeper">WK</abbr>}
      </b><small>{p.bowl_type??p.role}</small>
    </li>)}</ol>
    <p>{nameOf(m,m.toss_winner??'A')} won the toss and chose to {m.toss_decision??'bat'}.</p>
    <p>{m.stadium?.name} · {m.pitch} pitch · {m.time_of_play}. {pitchReport[m.pitch]}</p>
  </div>
}
