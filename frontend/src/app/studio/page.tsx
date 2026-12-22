'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Download, Mic, Play, Square, Upload } from 'lucide-react'
import { Brand } from '@/components/arena/Brand'
import { recordingKeys, readVoice, removeVoice, saveVoice, saveVoices } from '@/game/recordings'
import { catalog, checkPack, durationOf, sheet, type Pack } from './catalog'

type Take = { audio: Blob; duration: number }
type State = 'ready'|'asking'|'live'|'checking'|'saving'
const groups=['All calls','Showcase','Match calls','Batters','Bowlers','Chase','Saved']
const stopTracks=(stream?:MediaStream)=>stream?.getTracks().forEach(track=>track.stop())
const extension=(blob:Blob)=>blob.type.split(/[;/]/)[1]?.replace('mpeg','mp3').replace('x-wav','wav')||'audio'

function Listen({blob,id}:{blob:Blob;id:string}) {
  const [url,setUrl]=useState('')
  useEffect(()=>{
    const src=URL.createObjectURL(blob)
    setUrl(src)
    return ()=>URL.revokeObjectURL(src)
  },[blob])
  return url?<div className="qc-listen"><audio controls src={url}/>
    <a aria-label="Download take" title="Download take" download={`${id}.${extension(blob)}`} href={url}><Download size={20}/></a></div>:null
}

export default function Studio() {
  const [group,setGroup]=useState('All calls')
  const [query,search]=useState('')
  const [role,setRole]=useState('Both voices')
  const [selected,select]=useState(catalog[0].id)
  const [saved,setSaved]=useState(()=>new Set<string>())
  const [onAir,listen]=useState<{id:string;audio:Blob}>()
  const [pack,setPack]=useState<Pack>()
  const [progress,setProgress]=useState('')
  const [take,preview]=useState<Take>()
  const [state,setState]=useState<State>('ready')
  const [notice,report]=useState('')
  const [available,setAvailable]=useState(false)
  const recorder=useRef<MediaRecorder>()
  const timeout=useRef<ReturnType<typeof setTimeout>>()
  const active=useRef(false)
  const input=useRef<HTMLInputElement>(null)
  const multiple=useRef<HTMLInputElement>(null)
  const list=useRef<HTMLDivElement>(null)
  const panel=useRef<HTMLDivElement>(null)
  const busy=state!=='ready'
  const locked=busy||!!take||!!pack
  const needle=query.trim().toLowerCase()
  const matches=catalog.filter(line=>
    (group==='All calls'||group===line.group||group==='Saved'&&saved.has(line.id)) &&
    (role==='Both voices'||role===line.speaker) &&
    (!needle||[line.label,line.text,line.stem].some(s=>s.toLowerCase().includes(needle))))
  const current=matches.find(line=>line.id===selected)??matches[0]
  const {id,stem,speaker,text,label,seconds:limit}=current??catalog[0]
  const replacements=pack?.accepted.filter(r=>saved.has(r.id)).length
  useEffect(()=>{
    active.current=true
    let cancelled=false
    recordingKeys().then(keys=>{
      if(cancelled)return
      setSaved(keys)
      setAvailable(true)
    }).catch(()=>{if(!cancelled)report('Storage unavailable. You can still download a take.')})
    const end=()=>{if(document.hidden&&recorder.current?.state==='recording')recorder.current.stop()}
    document.addEventListener('visibilitychange',end)
    return ()=>{
      active.current=false
      cancelled=true
      document.removeEventListener('visibilitychange',end)
      clearTimeout(timeout.current)
      const r=recorder.current
      if(r?.state==='recording')r.stop()
      stopTracks(r?.stream)
    }
  },[])
  useEffect(()=>{
    let cancelled=false
    listen(undefined)
    if(saved.has(id))readVoice(id).then(audio=>{
      if(!cancelled&&audio)listen({id,audio})
    }).catch(()=>{if(!cancelled)report('Cannot load this saved call. Try again or import a new take.')})
    return ()=>{cancelled=true}
  },[id,saved])

  function resetSelection(){
    select('')
    report('')
    list.current?.scrollTo?.(0,0)
  }

  async function check(audio:Blob) {
    setState('checking')
    report('')
    try {
      const duration=await durationOf(audio,new OfflineAudioContext(1,1,48000))
      if(active.current)preview({audio,duration})
    } catch(error) {
      report(error instanceof Error?error.message:'Choose a playable file under 5 MB.')
    } finally {setState('ready')}
  }
  async function inspect(files:File[]){
    if(!files.length)return
    report('')
    setState('checking')
    try{
      const result=await checkPack(files,n=>{
        if(active.current)setProgress(`Checking file ${n} of ${files.length}…`)
        return active.current
      })
      if(active.current)setPack(result)
    }catch{report('Could not decode this selection. Try a browser with Web Audio support.')}
    finally{setProgress('');setState('ready')}
  }
  async function commit(){
    if(!pack?.accepted.length)return
    setState('saving')
    try{
      await saveVoices(pack.accepted)
      const next=new Set(saved)
      pack.accepted.forEach(r=>next.add(r.id))
      setSaved(next)
      setPack(undefined)
      report(`Saved ${pack.accepted.length} calls for English commentary on this device.`)
    }catch{report('Could not save this batch. Check available browser storage and try fewer files.')}
    finally{setState('ready')}
  }
  async function record(){
    if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){
      report('Microphone access requires a supported browser on HTTPS or localhost. You can import audio instead.')
      return
    }
    panel.current?.querySelectorAll('audio').forEach(a=>a.pause())
    setState('asking')
    report('')
    let stream:MediaStream|undefined
    try {
      stream=await navigator.mediaDevices.getUserMedia({audio:true})
      if(!active.current||document.hidden){stopTracks(stream);setState('ready');return}
      const mic=new MediaRecorder(stream)
      recorder.current=mic
      const chunks:Blob[]=[]
      let failed=false
      mic.ondataavailable=e=>chunks.push(e.data)
      mic.onerror=()=>{
        failed=true
        clearTimeout(timeout.current)
        stopTracks(stream)
        report('Recording stopped. Check your microphone or import audio.')
        setState('ready')
      }
      mic.onstop=()=>{
        clearTimeout(timeout.current)
        stopTracks(stream)
        if(!active.current||failed)return
        void check(new Blob(chunks,{type:chunks[0]?.type||mic.mimeType}))
      }
      mic.start()
      setState('live')
      timeout.current=setTimeout(()=>{if(mic.state==='recording')mic.stop()},5000)
    } catch {
      stopTracks(stream)
      report('Microphone unavailable. Check browser permissions or import a file.')
      setState('ready')
    }
  }
  async function update(blob?:Blob){
    setState('saving')
    try{
      const next=new Set(saved)
      if(blob){await saveVoice(id,blob);next.add(id)}
      else {await removeVoice(id);next.delete(id)}
      setSaved(next)
      preview(undefined)
      report(blob?'Saved for English commentary on this device.':'Synthetic voice restored.')
    }catch{report('Could not update this browser’s storage. Download a copy to keep your recording.')}
    finally{setState('ready')}
  }
  return <div className="qc qc-studio">
    <header className="qc-header"><div className="qc-wrap"><Brand/>
      <Link className="qc-account" href="/match/showcase"><Play size={15}/>Watch over</Link>
    </div></header>
    <main className="qc-wrap">
      <div className="qc-kicker">QC TV · English commentary</div>
      <h1>Commentary studio</h1>
      <p>Record a call or import a performance you have permission to use. Saved takes replace the synthetic English voices in this browser only. Audio stays on this device.</p>
      <div className="qc-mixes">
        <span>Original mixes</span>
        <a href="/arena/final-over.mp3" target="_blank" rel="noreferrer">Winning six</a>
        <a href="/arena/final-over-catch.mp3" target="_blank" rel="noreferrer">Boundary catch</a>
        <a href="/arena/final-over-saved.mp3" target="_blank" rel="noreferrer">Boundary save</a>
      </div>
      <div className="qc-session">
        <a href={sheet} download="quickcric-calls.csv"><Download size={16}/>Download cue sheet</a>
        <button disabled={locked||!available} onClick={()=>multiple.current?.click()}><Upload size={16}/>Import batch</button>
        <input ref={multiple} hidden multiple type="file" aria-label="Named audio files" accept="audio/*" onChange={e=>{
          const files=Array.from(e.currentTarget.files??[])
          e.currentTarget.value=''
          void inspect(files)
        }}/>
        <small>Use cue sheet filenames. WAV, MP3 or other playable audio up to 5 MB each.</small>
      </div>
      {pack&&<section className="qc-pack" aria-label="Review batch">
        <strong>{pack.accepted.length} ready · {pack.issues.length} skipped · {replacements} saved takes will be replaced</strong>
        {!!pack.issues.length&&<details open><summary>Skipped files</summary>
          <ul>{pack.issues.map((reason,i)=><li key={i}>{reason}</li>)}</ul></details>}
        <div className="qc-buttons">
          <button className="qc-action" disabled={busy||!pack.accepted.length} onClick={commit}>Save accepted takes</button>
          <button className="qc-ghost" disabled={busy} onClick={()=>{setPack(undefined);report('')}}>Cancel batch</button>
        </div>
      </section>}
      {(pack||progress)&&<p role="status">{progress||notice}</p>}
      <div className="qc-desk">
        <section className="qc-lines">
          <h2>Script <small>{saved.size} / {catalog.length} saved</small></h2>
          <input type="search" aria-label="Search calls" placeholder="Search players or phrases" value={query} disabled={locked}
            onChange={e=>{resetSelection();search(e.target.value)}}/>
          <section className="qc-filter">
            <select aria-label="Call group" value={group} disabled={locked} onChange={e=>{resetSelection();setGroup(e.target.value)}}>
              {groups.map(name=><option key={name}>{name}</option>)}
            </select>
            <select aria-label="Speaker" value={role} disabled={locked} onChange={e=>{resetSelection();setRole(e.target.value)}}>
              <option>Both voices</option><option value="caller">Caller</option><option value="analyst">Analyst</option>
            </select>
          </section>
          <div ref={list} aria-label="Matching calls">{matches.map((line,i)=><button type="button" key={line.id} aria-pressed={line.id===id} disabled={locked}
            onClick={()=>{select(line.id);report('')}}>
            <span>{String(i+1).padStart(2,'0')}</span>{line.label}
            <small>{saved.has(line.id)?'✓ Saved':line.speaker}</small>
          </button>)}</div>
        </section>
        <div className="qc-console" ref={panel}>
          {!current?<><p>{group==='Saved'&&!saved.size?'No saved calls yet.':'No calls match these filters.'}</p>
            <button className="qc-restore" disabled={locked} onClick={()=>{resetSelection();setGroup('All calls');setRole('Both voices');search('')}}>Show all calls</button></>:<>
          <span className="qc-kicker">{speaker==='analyst'?'Analyst':'Ball-by-ball caller'} · {label}</span>
          <blockquote>“{text}”</blockquote>
          <p>{current.group} · {stem}.wav · Up to {limit} seconds</p>
          <h3>Synthetic reference</h3>
          <audio key={id} controls preload="none" src={`/commentary/${stem}.mp3`}/>
          {onAir?.id===id&&<><h3>On air</h3><Listen blob={onAir.audio} id={stem}/></>}
          {take?<><h3>Preview · {take.duration.toFixed(2)} s</h3>
            <Listen blob={take.audio} id={stem}/>
            {take.duration>limit&&<p>That take runs past the cue. Trim it or try a shorter read.</p>}
            <div className="qc-buttons">
              <button className="qc-action" disabled={!available||busy||take.duration>limit} onClick={()=>update(take.audio)}>{saved.has(id)?'Replace saved take':current.group==='Showcase'?'Use in showcase':'Use in matches'}</button>
              <button className="qc-ghost" disabled={busy} onClick={()=>{preview(undefined);report('')}}>Discard preview</button>
            </div></>:<div className="qc-buttons">
            {state==='live'?<button className="qc-action qc-stop" onClick={()=>recorder.current?.stop()}><Square size={15} fill="currentColor"/>Stop recording</button>:
              <button disabled={locked} className="qc-action" onClick={record}><Mic size={16}/>Record</button>}
            <button className="qc-ghost" disabled={locked} onClick={()=>input.current?.click()}><Upload size={16}/>Import audio</button>
            <input hidden ref={input} aria-label="Audio file" type="file" accept="audio/*" onChange={e=>{
              const file=e.target.files?.[0]
              if(file)void check(file)
              e.target.value=''
            }}/>
            {saved.has(id)&&<button disabled={locked} className="qc-restore" onClick={()=>update()}>Remove saved take</button>}
          </div>}</>}
          {!pack&&!progress&&<p role="status">{state==='ready'?notice:({live:'Recording · stops after five seconds',asking:'Waiting for microphone access…',checking:'Checking audio…',saving:'Saving…'})[state]}</p>}
        </div>
      </div>
    </main>
  </div>
}
