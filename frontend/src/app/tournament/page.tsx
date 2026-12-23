'use client'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Trophy } from 'lucide-react'
import { Brand } from '@/components/arena/Brand'
import { finishFixture, gameFor, loadCup, newCup, standings, storeCup, type Cup, type Fixture } from '@/game/cup'
import { formats } from '@/game/engine'
import { persisted, saveGame } from '@/game/save'
import { FRANCHISES, FRANCHISE_BY_ID } from '@/data/teams'
import type { Format } from '@/types'

export default function Tournament() {
  const router=useRouter()
  const [cup,setCup]=useState<Cup|null>(null)
  const [name,setName]=useState('QuickCric Cup')
  const [format,setFormat]=useState<Format>('T5')
  const [mode,setMode]=useState('League')
  const [women,setWomen]=useState(false)
  const [warning,setWarning]=useState('')
  const [teams,setTeams]=useState<string[]>([])
  const saved=useRef<Cup|null>(null)
  useEffect(()=>{saved.current=loadCup();setCup(saved.current)},[])
  const league=FRANCHISES.filter(t=>t.league===(women?'WPL':'IPL'))
  const n=mode==='League'||women?4:8
  const selected=teams.length===n?teams:league.slice(0,n).map(t=>t.id)
  function currentBracket() {
    const latest=loadCup()
    // Compare against the last durable bracket, not the in-memory one.
    // Simulation still works if storage is blocked for this tab.
    if(JSON.stringify(latest)===JSON.stringify(saved.current))return true
    if(saved.current&&!latest){
      setWarning('Could not read the saved cup. Check device storage and try again.')
      return false
    }
    saved.current=latest
    setCup(latest)
    setWarning('The cup changed in another tab. Check the latest fixtures before continuing.')
    return false
  }
  function update(c:Cup) {
    if(!currentBracket())return
    setCup(c)
    if(storeCup(c)){
      saved.current=c
      setWarning('')
    } else setWarning('Device storage unavailable. Use Simulate to play on this page.')
  }
  function play(f:Fixture) {
    if(!cup||!currentBracket())return
    if(cup!==saved.current&&!storeCup(cup)){
      setWarning('Device storage unavailable. Use Simulate to play on this page.')
      return
    }
    saved.current=cup
    const game=persisted(f.id)??gameFor(cup,f)
    const status=saveGame(game)
    if(status==='saved')router.push('/match/'+f.id)
    else setWarning(status==='conflict'?'This fixture changed in another tab. Select Play to load the latest score.':
      'Could not save this fixture. Check device storage and try again.')
  }
  function simulate(fixtures:Fixture[]) {
    if(!cup||!currentBracket())return
    let next=cup
    const unstarted:string[]=[]
    const changed='A match changed in another tab. Check its saved score before simulating again.'
    for(const f of fixtures){
      const resumed=persisted(f.id)
      // Finish a paused match in place without evicting other games for CPU fixtures.
      if(!resumed){
        unstarted.push(f.id)
        next=finishFixture(next,gameFor(next,f))
        continue
      }
      let failure=''
      next=finishFixture(next,resumed,end=>{
        const status=saveGame(end)
        if(status==='conflict')failure=changed
        if(status==='unavailable')failure='Could not save the match result. Check device storage and simulate again to update the cup.'
      })
      if(failure){
        setWarning(failure)
        return
      }
    }
    // Another tab can start a fixture without changing the bracket.
    if(unstarted.some(id=>persisted(id))){
      setWarning(changed)
      return
    }
    update(next)
  }
  const champion=cup?.fixtures.at(-1)
  return <div className="qc pb-12">
    <header className="qc-header"><div className="qc-wrap"><Brand/></div></header>
    <main className="mx-auto w-[94%] max-w-2xl">
      <div className="qc-kicker"><Trophy size={18} color="var(--lime)"/>Tournament</div>
      <h1 className="text-5xl my-5">{cup?.name??'Create a cup'}</h1>
      {warning&&<div role="alert">{warning}</div>}
      {!cup?<div className="qc-side p-5" style={{maxHeight:'none'}}>
        <label>Competition name<input maxLength={40} value={name} onChange={e=>setName(e.target.value)}/></label>
        <div className="qc-options">{['IPL','WPL'].map((l,i)=><button key={l} aria-pressed={women===!!i} onClick={()=>{setWomen(!!i);setTeams([]);setMode('League')}}>{l}</button>)}</div>
        <div className="qc-options">{['League','Knockout',...women?[]:['Groups']].map(x=><button key={x} aria-pressed={mode===x} onClick={()=>{setMode(x);setTeams([])}}>{x}</button>)}</div>
        <p className="text-sm text-slate-300">{mode==='League'?'Round robin, then a final for the top two.':mode==='Groups'?'Two groups of four, semi-finals and a final.':'Single elimination. Tied matches are replayed.'}</p>
        <div className="qc-options">{(Object.keys(formats) as Format[]).map(x=><button key={x} aria-pressed={format===x} onClick={()=>setFormat(x)}>{x}</button>)}</div>
        <div className="grid gap-x-3 sm:grid-cols-2 mb-5">{selected.map((id,i)=><label key={i}>Team {i+1}
          <select value={id} onChange={e=>setTeams(selected.map((t,j)=>j===i?e.target.value:t===e.target.value?id:t))}>
            {league.map(t=><option value={t.id} key={t.id}>{t.name}</option>)}
          </select></label>)}</div>
        <button className="qc-action" onClick={()=>update(newCup(name.trim()||'QuickCric Cup',format,mode,selected))}>Create fixtures</button>
      </div>:<>
        {champion?.stage==='Final'&&champion.winner&&<div className="qc-result text-3xl my-6 text-[var(--lime)]">{FRANCHISE_BY_ID[champion.winner].name} win the cup</div>}
        {(['League','Group A','Group B'] as const).map(s=>{
          const rows=standings(cup,s)
          return rows.length?<div className="qc-side p-4 mb-4" key={s}>
            <table className="text-left text-sm leading-8"><thead><tr><th>{s}</th><th>Played</th><th>Points</th><th>NRR</th></tr></thead>
              <tbody>{rows.map(row=><tr key={row.id}><td>{row.id}</td><td>{row.played}</td><td>{row.points}</td><td>{row.rate.toFixed(3)}</td></tr>)}</tbody></table>
          </div>:null
        })}
        <div className="qc-subhead"><h2>{cup.format} fixtures</h2>
          <button className="qc-ghost" disabled={cup.fixtures.every(f=>f.score)} onClick={()=>simulate(cup.fixtures.filter(f=>!f.score))}>Simulate round</button></div>
        {cup.fixtures.map(f=><div className="qc-side p-4 mb-3" key={f.id}>
          <div className="flex flex-wrap gap-3 items-center">
            <div className="mr-auto"><small className="text-slate-400">{f.stage}</small>
              <h3 className="font-semibold">{f.a} v {f.b}</h3></div>
            {f.score?<div className="text-sm">{f.score.map(s=>s.runs+'/'+s.wickets).join(' · ')} <b className="text-[var(--lime)] ml-2">{f.winner?f.winner+' won':'Tied'}</b></div>:<>
              <button className="qc-ghost" onClick={()=>simulate([f])}>Simulate</button>
              <button className="qc-action" onClick={()=>play(f)}>Play</button></>}
          </div></div>)}
        <button className="qc-ghost mt-6" onClick={()=>setCup(null)}>Set up another cup</button>
      </>}
    </main>
  </div>
}
