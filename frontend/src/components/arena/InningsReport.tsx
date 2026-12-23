import type { ReactNode } from 'react'
import { Play, Trophy } from 'lucide-react'
import { current, nameOf, opposite, result, type Delivery, type Frame, type Game } from '@/game/engine'
import { matchKits } from '@/game/kits'
import { snapshot } from '@/game/save'

type Replay = {
  locked: boolean
  watch: (entries:{frame:Frame;e:Delivery}[])=>void
}

// Keep each reel tied to the actual innings. The same name can appear
// on both team sheets, and a run-out never counts towards a bowler's haul.
function Performers({frame,locked,watch}:{frame:Frame} & Replay) {
  const bat=frame.batting.filter(p=>p.runs>0).sort((a,b)=>b.runs-a.runs||a.balls-b.balls)[0]
  const bowl=frame.bowling.filter(p=>p.wickets>0).sort((a,b)=>b.wickets-a.wickets||a.runs-b.runs)[0]
  function row(role:string,name:string,figures:string,events:Delivery[],label:string) {
    const description=`Replay ${name} · ${label} (${events.length})`
    return <button disabled={locked||!events.length} className="qc-performer"
      title={description} aria-label={`${description}, ${figures}`}
      onClick={()=>watch(events.map(e=>({frame,e})))}>
      <small>{role}</small><span>{name}</span><b>{figures}</b><Play size={13} aria-hidden/>
    </button>
  }
  const boundaries=bat&&(bat.fours+bat.sixes>0)
  return <>
    {bat&&row('Bat',bat.name,`${bat.runs}${bat.out?'':'*'} (${bat.balls})`,
      frame.events.filter(e=>e.batter===bat.name&&Number(e.outcome)>=(boundaries?4:1)),
      boundaries?'boundaries':'scoring shots')}
    {bowl&&row('Bowl',bowl.name,`${bowl.wickets}/${bowl.runs} (${bowl.overs})`,
      frame.events.filter(e=>e.bowler===bowl.name&&e.is_wicket&&e.wicket_type!=='Run out'),'wickets')}
  </>
}

export function InningsReport({game,locked,watch,children}:{game:Game;children:ReactNode} & Replay) {
  const frame=current(game)
  const {setup}=game
  const kits=matchKits(setup)
  const target=frame.score+1
  const award=snapshot(game)?.potm
  const final=result(game)
  return <section className="qc-report" aria-label={final?'Match summary':'Innings summary'}>
    {final?<>
      <h2>{final.text}</h2>
      {award&&<div className="qc-award">
        <Trophy size={20} aria-hidden/>
        <div><small>Player of the match</small><strong>{award.name}</strong></div>
        <b>{award.line}</b>
      </div>}
    </>:<>
      <small>Innings break</small>
      <h2>{nameOf(setup,opposite(frame.side))} need {target} off {setup.total_overs*6}</h2>
      <p>Required rate <b>{(target/setup.total_overs).toFixed(2)}</b> runs per over</p>
    </>}
    {game.innings.map(f=><div key={f.side} className="qc-report-innings">
      <div className="qc-report-score" style={{borderLeftColor:kits[f.side]}}>
        <strong>{f.teamName}</strong>
        <b>{f.score}/{f.wickets}</b>
        <span>{f.overs} ov<br/>RR {f.balls?(6*f.score/f.balls).toFixed(2):'–'}</span>
      </div>
      <Performers frame={f} locked={locked} watch={watch}/>
    </div>)}
    {children}
  </section>
}
