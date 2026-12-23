'use client'

import Link from 'next/link'
import { useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight, ChevronRight, CircleUserRound, Gamepad2, History, MapPin, Moon, Play, Radio, SlidersHorizontal, Trophy, X } from 'lucide-react'
import { Brand } from '@/components/arena/Brand'
import { Captaincy } from '@/components/arena/Captaincy'
import { InstallAppButton } from '@/components/ui/InstallAppButton'
import { FRANCHISES, FRANCHISE_BY_ID } from '@/data/teams'
import { FALLBACK_STADIUMS } from '@/data/stadiums'
import { formats, quickSetup, type Game } from '@/game/engine'
import { daily, launch, persisted, summary } from '@/game/save'
import type { Format } from '@/types'

export default function Home() {
  const router = useRouter()
  const [recent, setRecent] = useState<Game | null>(null)
  const [config, setConfig] = useState({ a: 'MI', b: 'CSK', format: 'T5' as Format, ground: 4,
    captaincy: {side:'A',difficulty:'Standard'} as Game['captaincy'] })
  const [draft, setDraft] = useState(config)
  const dialog = useRef<HTMLDialogElement>(null)
  const league = FRANCHISE_BY_ID[draft.a].league
  const sameTeam = draft.a === draft.b
  const ground = FALLBACK_STADIUMS[config.ground]
  useEffect(() => { setRecent(persisted()) }, [])
  function play() {
    router.push(launch(quickSetup(config.a, config.b, config.format, config.ground),'match',undefined,config.captaincy))
  }
  return <div className="qc qc-home">
    <header className="qc-header"><div className="qc-wrap">
      <Brand />
      <nav aria-label="Main">
        <Link aria-current="page" href="/"><Gamepad2 size={18}/>Play</Link>
        <Link href="/tournament"><Trophy size={16}/>Tournament</Link>
        <Link href="/matches"><History size={17}/>Match history</Link>
      </nav>
      <Link className="qc-account" href="/dashboard"><CircleUserRound size={20}/>Account</Link>
    </div></header>
    <main className="qc-wrap">
      {recent && <Link className="qc-resume" href={'/match/' + recent.id}><Radio size={18}/><b>Resume</b><span>{summary(recent)}</span><ChevronRight size={17}/></Link>}
      <section className="qc-hero">
        <div className="qc-intro">
          <div className="qc-kicker"><span className="qc-stripes"/>Cricket simulator</div>
          <h1>Quick <em>Match</em></h1>
          <div className="qc-pair">{[config.a, config.b].map((id,i) => {
            const t = FRANCHISE_BY_ID[id]
            return <span key={id}>{i === 1 && <small>vs</small>}<i style={{background:t.color}}/>{t.short_name}</span>
          })}<span className="qc-format">{config.format}</span></div>
          <div className="qc-place"><MapPin size={15}/>{ground.name}<span>·</span><Moon size={14}/>Night</div>
          <div className="qc-place qc-opponent"><Gamepad2 size={15}/>{config.captaincy
            ? 'You captain '+FRANCHISE_BY_ID[config.captaincy.side==='A'?config.a:config.b].short_name+' · Computer '+config.captaincy.difficulty
            : 'You control both teams'}</div>
          <div className="qc-buttons">
            <button className="qc-action" onClick={play}><Play size={19} fill="currentColor"/>Play match</button>
            <button className="qc-ghost" onClick={() => {setDraft(config); dialog.current?.showModal()}}><SlidersHorizontal size={17}/>Match settings</button>
          </div>
        </div>
      </section>
      <Link className="qc-feature" href="/match/showcase">
        <span className="qc-air"><Radio size={17}/> QC TV</span>
        <span><strong>The final over</strong><small>12 off 6 · Watch or captain the chase</small></span>
        <span className="qc-air-action"><Play size={14} fill="currentColor"/>Watch now</span>
      </Link>
      <div className="qc-subhead"><h2>Game modes</h2><Link href="/matches">Match history <ArrowRight size={15}/></Link></div>
      <section className="qc-modes" aria-label="Game modes">
        {[
          {title:'Daily challenge', sub:'Chase 12 off 6', href:''},
          {title:'Custom match', sub:'Build your XI', href:'/setup'},
          {title:'Tournament', sub:'Play for the cup', href:'/tournament'},
          {title:'Multiplayer', sub:'Watch with a friend', href:'/multiplayer'},
        ].map(({title,sub,href},i) => <button className="qc-mode" key={title} onClick={() => router.push(href || daily())}>
          <span aria-hidden className={'qc-tile tile'+i}/>
          <span className="qc-mode-text"><strong>{title}</strong><span>{sub}</span></span><ChevronRight size={20}/>
        </button>)}
      </section>
      <InstallAppButton />
      <footer>
        <span>QuickCric · Simulated matches</span>
        <a href="/arena/final-over.mp3" target="_blank" rel="noreferrer">Hear commentary</a>
        <a href="/arena/credits.txt" target="_blank" rel="noreferrer">Production credits</a>
        <Link href="/terms">Terms</Link>
        <Link href="/privacy">Privacy</Link>
        <a href="mailto:indiaoffers.in@gmail.com">Contact</a>
      </footer>
    </main>
    <dialog className="qc-modal" ref={dialog} aria-labelledby="settings">
      <div className="qc-subhead"><h2 id="settings">Match settings</h2><button className="qc-icon" aria-label="Close" onClick={()=>dialog.current?.close()}><X/></button></div>
      <div className="qc-options">{['IPL','WPL'].map(l => <button key={l} aria-pressed={league===l} onClick={()=>setDraft({...draft,...(l==='IPL'? {a:'MI',b:'CSK'} : {a:'MIW',b:'DCW'})})}>{l}</button>)}</div>
      {(['a','b'] as const).map(side => <label key={side}>{side === 'a' ? 'Batting first' : 'Chasing'}
        <select value={draft[side]} aria-invalid={sameTeam} aria-describedby={sameTeam?'team-error':undefined}
          onChange={e=>setDraft({...draft,[side]:e.target.value})}>
          {FRANCHISES.filter(t=>t.league===league).map(t=><option key={t.id} value={t.id} disabled={t.id===draft[side==='a'?'b':'a']}>{t.name}</option>)}
        </select></label>)}
      {sameTeam&&<p className="qc-warning" id="team-error" role="alert">Choose two different teams.</p>}
      <label>Venue<select value={draft.ground} onChange={e=>setDraft({...draft,ground:+e.target.value})}>{FALLBACK_STADIUMS.map((s,i)=><option key={s.id} value={i}>{s.name} · {s.city}</option>)}</select></label>
      <div className="qc-options">{(Object.keys(formats) as Format[]).map(format=><button key={format} aria-pressed={draft.format===format} onClick={()=>setDraft({...draft,format})}>{format}</button>)}</div>
      <Captaincy a={FRANCHISE_BY_ID[draft.a].name} b={FRANCHISE_BY_ID[draft.b].name} value={draft.captaincy}
        onChange={captaincy=>setDraft({...draft,captaincy})}/>
      <button className="qc-action" disabled={sameTeam} onClick={()=>{
        if (sameTeam) return
        setConfig(draft)
        dialog.current?.close()
      }}>Apply settings</button>
    </dialog>
  </div>
}
