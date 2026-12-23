import { useEffect, useRef, useState } from 'react'

export type Quality='Auto'|'Compact'|'Full'
type Source='3D'|'Loading'|'Field'|'Fallback'
const qualities:Quality[]=['Auto','Compact','Full']

class Sample {
  frames=0
  slow=0
  duration=0
  longest=0
  add(ms:number){
    this.frames++
    this.duration+=ms
    if(ms>50)this.slow++
    this.longest=Math.max(this.longest,ms)
  }
  read(){
    return {
      frames:this.frames, slow:this.slow, seconds:this.duration/1000,
      fps:this.duration>=500?Math.round(10000*this.frames/this.duration)/10:undefined,
    }
  }
}

class ModeSample extends Sample {
  width=0
  height=0
  changes=0
}
const samples=()=>({Auto:new ModeSample(),Compact:new ModeSample(),Full:new ModeSample()})

// Only count frames drawn for active deliveries. An uninterrupted pair of
// draws within the same clip is one frame interval. Ignore menu time, pauses,
// camera changes, replay seeking and the director's holds between clips.
export class FrameMeter {
  source:Source='Loading'
  width=0
  height=0
  fans=0
  private previous?:number
  private segment?:object
  private current=new Sample()
  private modes=samples()
  private quality:Quality='Auto'
  private fallbacks=0
  setup(source:Source,fans=0,quality:Quality='Auto') {
    this.restart()
    if(source==='Fallback'&&this.source!=='Fallback')this.fallbacks++
    this.source=source
    this.quality=quality
    this.fans=fans
    this.width=this.height=0
  }
  private restart(){
    this.pause()
    this.current=new Sample()
  }
  reset(){
    this.restart()
    this.modes=samples()
    this.fallbacks=0
  }
  pause(){
    this.segment=undefined
    this.previous=undefined
  }
  draw(clip:object,now:number,width:number,height:number){
    if(this.source!=='3D'||width<=0||height<=0||!Number.isFinite(now)){
      this.pause()
      return 0
    }
    let elapsed=0
    const mode=this.modes[this.quality]
    if(this.width!==width||this.height!==height){
      if(this.width&&this.height)mode.changes++
      this.restart()
      this.width=width
      this.height=height
    }
    mode.width=width
    mode.height=height
    if(this.segment===clip&&this.previous!==undefined&&now>this.previous){
      elapsed=now-this.previous
      this.current.add(elapsed)
      mode.add(elapsed)
    }
    this.segment=clip
    this.previous=now
    return elapsed
  }
  read(){
    return {
      source:this.source, width:this.width, height:this.height, fans:this.fans,
      ...this.current.read(),
    }
  }
  // Keep a bounded summary even if Auto changes the drawing buffer several
  // times, or a context loss takes the player back to the overhead tracker.
  comparison(){
    const rows=qualities.map(quality=>{
      const sample=this.modes[quality]
      const {width,height,changes}=sample
      return {quality,width,height,changes,longest:Math.round(sample.longest),...sample.read()}
    }).filter(row=>row.frames)
    return {rows,fallbacks:this.fallbacks}
  }
  report(){
    const {rows,fallbacks}=this.comparison()
    return ['QuickCric · Active 3D playback including replays',
      ...rows.map(r=>[
        r.quality,r.seconds.toFixed(1)+' s',r.fps===undefined?'under 0.5 s':r.fps+' fps',
        r.slow+'/'+r.frames+' over 50 ms',r.longest+' ms longest',
        r.width+' × '+r.height+' last',r.changes+' resizes',
      ].join(' · ')),
      '3D fallbacks · '+fallbacks,
    ].join('\n')
  }
}

function Comparison({meter,summary,reset}:{
  meter:FrameMeter; summary:ReturnType<FrameMeter['comparison']>; reset:()=>void
}){
  const [copied,setCopied]=useState(false)
  const [manual,setManual]=useState('')
  const field=useRef<HTMLTextAreaElement>(null)
  useEffect(()=>{if(manual)field.current?.select()},[manual])
  useEffect(()=>{
    if(!copied)return
    const id=setTimeout(()=>setCopied(false),3000)
    return ()=>clearTimeout(id)
  },[copied])
  async function copy(){
    const report=meter.report()
    try{
      await navigator.clipboard.writeText(report)
      setManual('')
      setCopied(true)
    }catch{
      setCopied(false)
      setManual(report)
    }
  }
  return <div className="qc-comparison">
    {!!summary.rows.length&&<table>
      <caption>Active 3D play and replays across picture sizes</caption>
      <thead><tr><th>Mode</th><th>Time</th><th>Avg fps</th><th>Over 50 ms</th></tr></thead>
      <tbody>{summary.rows.map(row=><tr key={row.quality}>
        <th scope="row">{row.quality}</th><td>{row.seconds.toFixed(1)} s</td>
        <td>{row.fps??'—'}</td><td>{row.slow} / {row.frames}</td>
      </tr>)}</tbody>
    </table>}
    {summary.fallbacks>0&&<p>Times 3D switched to the tracker due to an error · {summary.fallbacks}</p>}
    <p><button onClick={copy}>Copy report</button> <button onClick={reset}>Reset</button>
      <span role="status">{copied?' Report copied':manual?' Select and copy the report below.':''}</span></p>
    {manual&&<textarea ref={field} aria-label="Playback report" readOnly value={manual} rows={5} onFocus={e=>e.currentTarget.select()}/>}
  </div>
}

export function Picture({meter,quality,change,locked,mix,muted}:{
  meter:FrameMeter; quality:Quality; change:(mode:Quality)=>void; locked:boolean
  mix:(voice:number,stadium:number)=>void; muted:boolean
}){
  const [open,toggle]=useState(false)
  const snapshot=()=>({...meter.read(),summary:meter.comparison()})
  const [stats,show]=useState(snapshot)
  const [levels,setLevels]=useState({Commentary:100,Stadium:100})
  useEffect(()=>{
    if(!open)return
    const update=()=>show({...meter.read(),summary:meter.comparison()})
    update()
    const id=setInterval(update,750)
    return ()=>clearInterval(id)
  },[open,meter])
  return <details className="qc-picture" onToggle={event=>toggle(event.currentTarget.open)}>
    <summary>Picture, sound &amp; performance</summary>
    {open&&<>
      <div className="qc-mix">
        {(['Commentary','Stadium'] as const).map(channel=><label key={channel}>{channel}
          <input type="range" aria-label={channel+' volume'} min="0" max="100" value={levels[channel]}
            onChange={e=>{
              const next={...levels,[channel]:Number(e.target.value)}
              setLevels(next)
              mix(next.Commentary/100,next.Stadium/100)
            }}/>
          <span>{levels[channel]}%</span>
        </label>)}
      </div>
      {muted&&<p>Sound is muted. Use the speaker button to listen.</p>}
      <div className="qc-options" role="group" aria-label="3D picture quality">
        {qualities.map(option=>
          <button key={option} disabled={locked} aria-pressed={option===quality} onClick={()=>change(option)}>{option}</button>)}
      </div>
      <p>{locked?'Pause playback to change picture quality. ':''}Auto adjusts resolution during play. Full adds finer skin and hair detail and softens the background in close-ups on supported devices. Compact reduces resolution and the number of animated fans.</p>
      {stats.source==='3D'?<>
        <div className="qc-metrics">
          <span>Picture<b>{stats.width?stats.width+' × '+stats.height:'Ready'}</b></span>
          <span>Fans<b>{stats.fans||'Static'}</b></span>
          <span>Average<b>{stats.fps===undefined?'—':stats.fps+' fps'}</b></span>
          <span>Over 50 ms<b>{stats.slow} / {stats.frames}</b></span>
        </div>
        <p>Measured over {stats.seconds.toFixed(1)} s of play at the current picture size.</p>
      </>:<p>{stats.source==='Field'?'Choose a 3D camera to measure playback.':stats.source==='Fallback'?'3D unavailable. Showing the overhead tracker.':'Preparing the stadium…'}</p>}
      {(stats.summary.rows.length>0||stats.summary.fallbacks>0)&&
        <Comparison meter={meter} summary={stats.summary} reset={()=>{meter.reset();show(snapshot())}}/>}
    </>}
  </details>
}
