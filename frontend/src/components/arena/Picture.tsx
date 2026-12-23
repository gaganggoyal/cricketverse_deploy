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

// Keep the browser clock separate from actual 3D draws. A callback during
// a hold tells us the page is responsive, even if the scene hasn't moved.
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
  private browser=new Sample()
  private lastTick?:number
  tick(now?:number){
    if(now!==undefined&&this.lastTick!==undefined&&now>this.lastTick)
      this.browser.add(now-this.lastTick)
    this.lastTick=now
  }
  session(){
    return {...this.browser.read(),longest:Math.round(this.browser.longest)}
  }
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
    this.tick()
    this.browser=new Sample()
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
    const session=this.session()
    return ['QuickCric · Playback report',
      ...(rows.length?['Active 3D playback including replays']:[]),
      ...rows.map(r=>[
        r.quality,r.seconds.toFixed(1)+' s',r.fps===undefined?'under 0.5 s':r.fps+' fps',
        r.slow+'/'+r.frames+' over 50 ms',r.longest+' ms longest',
        r.width+' × '+r.height+' last',r.changes+' resizes',
      ].join(' · ')),
      '3D fallbacks · '+fallbacks,
      ...(session.frames?[
        'Browser frames · '+session.seconds.toFixed(1)+' s · '+
        session.slow+'/'+session.frames+' over 50 ms · '+session.longest+' ms longest',
        'Includes camera changes and time between balls during continuous play. Excludes pauses and hidden tabs.',
      ]:[]),
    ].join('\n')
  }
}

function Comparison({meter,summary,session,reset}:{
  meter:FrameMeter; summary:ReturnType<FrameMeter['comparison']>; session:ReturnType<FrameMeter['session']>; reset:()=>void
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
    {session.frames>0&&<p><b>Browser frames</b> · {session.seconds.toFixed(1)} s · {session.slow} / {session.frames} over 50 ms · {session.longest} ms longest.
      {' '}Includes camera changes and time between balls during continuous play. Paused and hidden time is excluded.</p>}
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

export function Picture({meter,quality,change,locked,mix,muted,monitor=false}:{
  meter:FrameMeter; quality:Quality; change:(mode:Quality)=>void; locked:boolean; monitor?:boolean
  mix:(voice:number,stadium:number)=>void; muted:boolean
}){
  const [open,toggle]=useState(false)
  const snapshot=()=>({...meter.read(),summary:meter.comparison(),session:meter.session()})
  const [stats,show]=useState(snapshot)
  const [levels,setLevels]=useState({Commentary:100,Stadium:100})
  // This clock survives camera cuts, automatic resizing and clip changes.
  // Don't drive render density from these callbacks or rerender React per tick.
  useEffect(()=>{
    if(!monitor||typeof window==='undefined'||typeof document==='undefined'||typeof window.requestAnimationFrame!=='function')return
    let frame:number|undefined
    const measure=(now:number)=>{
      meter.tick(now)
      frame=window.requestAnimationFrame(measure)
    }
    const stop=()=>{
      if(frame!==undefined)window.cancelAnimationFrame(frame)
      frame=undefined
      meter.tick()
    }
    const visibility=()=>{
      stop()
      if(!document.hidden)frame=window.requestAnimationFrame(measure)
    }
    visibility()
    document.addEventListener('visibilitychange',visibility)
    return ()=>{
      document.removeEventListener('visibilitychange',visibility)
      stop()
    }
  },[monitor,meter])
  useEffect(()=>{
    if(!open)return
    const update=()=>show({...meter.read(),summary:meter.comparison(),session:meter.session()})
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
      {(stats.session.frames>0||stats.summary.rows.length>0||stats.summary.fallbacks>0)&&
        <Comparison meter={meter} summary={stats.summary} session={stats.session} reset={()=>{meter.reset();show(snapshot())}}/>}
    </>}
  </details>
}
