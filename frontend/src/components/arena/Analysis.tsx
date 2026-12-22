import { useState } from 'react'
import { type Delivery, type Frame, type Game } from '@/game/engine'
import { short } from './Telecast'
import { Tracking } from './Tracking'

export function Analysis({game,locked,watch}:{game:Game;locked:boolean;watch:(entries:{e:Delivery;frame:Frame}[])=>void}) {
  const [side,setSide]=useState(game.innings.at(-1)!.side)
  const [player,setPlayer]=useState('')
  const [over,setOver]=useState<number>()
  const frame=game.innings.find(f=>f.side===side)!
  const shots=frame.events.filter(e=>(!player||player===e.batter)&&(over===undefined||e.over===over))
  const runs=shots.filter(e=>Number(e.outcome)>0)
  const deliveries=shots.filter(e=>e.outcome!=='WD')
  const balls=Array.from({length:game.setup.total_overs},(_,i)=>frame.events.filter(e=>e.over===i))
  const totals=balls.map(list=>list.reduce((n,e)=>n+e.runs,0))
  const max=Math.max(8,...totals)
  const sum=runs.reduce((n,e)=>n+e.runs,0)
  return <div className="qc-cards qc-analysis">
    <div className="qc-options">{game.innings.map(f=><button key={f.side} aria-pressed={side===f.side}
      onClick={()=>{setPlayer('');setSide(f.side);setOver(undefined)}}>{short(f.teamName)} {f.score}/{f.wickets}</button>)}</div>
    <h3>Runs per over</h3>
    <div className="qc-bars">{balls.map((list,i)=><button key={i} disabled={!list.length} aria-pressed={over===i}
      title={`Over ${i+1} · ${totals[i]} runs`} aria-label={`Over ${i+1}, ${totals[i]} runs`}
      onClick={()=>setOver(over===i?undefined:i)}>
      <span style={{height:totals[i]*82/max+'%'}} className={list.some(e=>e.is_wicket)?'fall':''}/>
    </button>)}</div>
    <div className="qc-legend"><span>1</span><span>Red marks a wicket</span><span>{balls.length}</span></div>
    <select aria-label="Batter shot filter" value={player} onChange={e=>setPlayer(e.target.value)}>
      <option value="">All batters</option>
      {frame.batting.map(b=><option key={b.name}>{b.name}</option>)}
    </select>
    <div className="qc-stat"><b>{over===undefined?'Wagon wheel':'Over '+(over+1)}</b><span>{sum} runs off the bat · {deliveries.length} balls</span></div>
    <svg viewBox="-85 -85 170 170" aria-label="Shot placement from the striker’s end" role="img">
      <circle r="69" fill="#103e34" stroke="#698988" strokeWidth=".8"/>
      <circle r="47" fill="#17483c"/><circle r="27" fill="none" stroke="#abd5ad" strokeWidth=".4" strokeDasharray="1 2"/>
      {[0,45,90,135].map(a=><path key={a} transform={`rotate(${a})`} d="M0 -69V69" stroke="#9bc3ac" strokeWidth=".3" opacity=".6"/>)}
      <path d="M-2 -10 H2 V10 H-2Z" fill="#b79459"/>
      {runs.map((e,i)=>{
        const {x,z}=e.landing
        const k=Math.min(1,76/Math.hypot(x,z))
        return <path key={i} d={`M0 8 L${x*k} ${z*k}`} stroke={e.runs===6?'#c1fc49':e.runs===4?'#76caff':'#fff'}
          strokeWidth={e.runs>=4?1.45:.65} strokeLinecap="round" opacity={e.runs>=4?.92:.63}/>
      })}
      <circle cy="8" r="2" fill="white"/>
    </svg>
    <div className="qc-legend"><span>1–3 runs</span><span style={{color:'#76caff'}}>{runs.filter(e=>e.runs===4).length} fours</span><span style={{color:'var(--lime)'}}>{runs.filter(e=>e.runs===6).length} sixes</span></div>
    <button disabled={locked||!shots.length} className="qc-ghost" onClick={()=>watch(shots.map(e=>({e,frame})))}>Replay selection · {shots.length} deliveries</button>
    <Tracking key={[side,player,over].join('-')} shots={shots} locked={locked} watch={e=>watch([{frame,e}])}/>
  </div>
}
