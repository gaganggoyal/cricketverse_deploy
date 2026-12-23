import { useMemo, useState } from 'react'
import { legal, type Delivery, type Frame, type Game } from '@/game/engine'
import { partnerships, type Partnership } from '@/game/partnerships'
import { short } from './Telecast'
import { Tracking } from './Tracking'

function PartnershipChart({stand,live}:{stand:Partnership;live:boolean}) {
  const last=stand.events.at(-1)!
  const label=last.is_wicket?last.wicket_type:live?'Current':'Unbroken'
  return <section className="qc-partnership" aria-label="Partnership breakdown">
    <div><strong>{stand.runs} {stand.runs===1?'run':'runs'}</strong><span>{stand.balls} {stand.balls===1?'ball':'balls'}</span></div>
    <div className="qc-share" aria-hidden>
      {stand.pair.map(b=><i key={b.name} style={{flex:b.runs}}/>)}
      <i style={{flex:stand.extras}}/>
    </div>
    {stand.pair.map(b=><div className="qc-share-row" key={b.name}>
      <span>{b.name}</span><b>{b.runs} ({b.balls})</b>
    </div>)}
    <div className="qc-share-row"><span>Extras</span><b>{stand.extras}</b></div>
    <div><span>{last.is_wicket?`${last.batter} · ${label}`:label}</span><b>{stand.end}</b></div>
  </section>
}

export function Analysis({game,locked,watch}:{game:Game;locked:boolean;watch:(entries:{e:Delivery;frame:Frame}[])=>void}) {
  const [side,setSide]=useState(game.innings.at(-1)!.side)
  const [player,setPlayer]=useState('')
  const [byPair,setByPair]=useState(false)
  const [index,select]=useState<number>()
  const frame=game.innings.find(f=>f.side===side)!
  const stands=useMemo(()=>partnerships(frame),[frame])
  const best=Math.max(0,...stands.map(s=>s.runs))
  const pairIndex=index??stands.length-1
  const stand=byPair?stands[pairIndex]:undefined
  const over=byPair?undefined:index
  const shots=(stand?.events??frame.events).filter(e=>(!player||player===e.batter)&&(over===undefined||e.over===over))
  const runs=shots.filter(e=>Number(e.outcome)>0)
  // No-balls count for the striker's card but never advance the over.
  const count=shots.filter(e=>player?e.outcome!=='WD':legal(e.outcome)).length
  const balls=useMemo(()=>{
    const list=Array.from({length:game.setup.total_overs},():Delivery[]=>[])
    for(const e of frame.events)list[e.over].push(e)
    return list
  },[game.setup.total_overs,frame])
  const totals=balls.map(list=>list.reduce((n,e)=>n+e.runs,0))
  const max=Math.max(8,...totals)
  const sum=runs.reduce((n,e)=>n+e.runs,0)
  function reset(pair:boolean){
    setByPair(pair)
    select(undefined)
    setPlayer('')
  }
  return <div className="qc-cards qc-analysis">
    <div className="qc-options">{game.innings.map(f=><button key={f.side} aria-pressed={side===f.side}
      onClick={()=>{reset(byPair);setSide(f.side)}}>{short(f.teamName)} {f.score}/{f.wickets}</button>)}</div>
    <div role="group" aria-label="Scoring chart" className="qc-chart-switch">
      <button aria-pressed={!byPair} onClick={()=>reset(false)}>Runs per over</button>
      <button aria-pressed={byPair} onClick={()=>reset(true)}>Partnerships</button>
    </div>
    {!frame.events.length?<p>Stats will appear after the first delivery.</p>:<>
    {stand?<><select aria-label="Partnership" value={pairIndex} onChange={e=>{select(Number(e.target.value));setPlayer('')}}>
      {stands.map((s,i)=><option key={i} value={i}>
        {i+1}{['st','nd','rd'][i]??'th'} wicket · {s.runs} ({s.balls}){s.runs>0&&s.runs===best?' · Best':''}
      </option>)}
    </select>
    <PartnershipChart stand={stand} live={game.state==='playing'&&game.innings.at(-1)===frame}/></>:<>
    <div className="qc-bars">{balls.map((list,i)=><button key={i} disabled={!list.length} aria-pressed={over===i}
      title={`Over ${i+1} · ${totals[i]} runs`} aria-label={`Over ${i+1}, ${totals[i]} runs`}
      onClick={()=>select(over===i?undefined:i)}>
      <span style={{height:totals[i]*82/max+'%'}} className={list.some(e=>e.is_wicket)?'fall':''}/>
    </button>)}</div>
    <div className="qc-legend"><span>1</span><span>Red marks a wicket</span><span>{balls.length}</span></div>
    <select className="qc-over-select" aria-label="Over" value={over??''} onChange={e=>select(e.target.value===''?undefined:Number(e.target.value))}>
      <option value="">All overs</option>
      {balls.map((list,i)=>list.length>0&&<option key={i} value={i}>Over {i+1} · {totals[i]} runs</option>)}
    </select></>}
    <select aria-label="Batter shot filter" value={player} onChange={e=>{
      if(stand)select(pairIndex)
      setPlayer(e.target.value)
    }}>
      <option value="">{stand?'Both batters':'All batters'}</option>
      {(stand?.pair??frame.batting).map(b=><option key={b.name}>{b.name}</option>)}
    </select>
    <div className="qc-stat"><b>{over===undefined?'Wagon wheel':'Over '+(over+1)}</b><span>{sum} {sum===1?'run':'runs'} off the bat · {count} {count===1?'ball':'balls'}</span></div>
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
    <button disabled={locked||!shots.length} className="qc-ghost" onClick={()=>watch(shots.map(e=>({e,frame})))}>Replay selection · {shots.length} {shots.length===1?'delivery':'deliveries'}</button>
    <Tracking key={[side,player,byPair,stand?pairIndex:over].join('-')} shots={shots} locked={locked} watch={e=>watch([{frame,e}])}/>
    </>}
  </div>
}
