import { useEffect, useState } from 'react'

export type Quality='Auto'|'Compact'|'Full'
type Source='3D'|'Loading'|'Field'|'Fallback'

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
  private intervals=0
  private slow=0
  private duration=0
  setup(source:Source,fans=0) {
    this.reset()
    this.source=source
    this.fans=fans
    this.width=this.height=0
  }
  reset(){
    this.pause()
    this.intervals=this.slow=this.duration=0
  }
  pause(){
    this.segment=undefined
    this.previous=undefined
  }
  draw(clip:object,now:number,width:number,height:number){
    let elapsed=0
    if(this.width!==width||this.height!==height){
      this.reset()
      this.width=width
      this.height=height
    }
    if(this.segment===clip&&this.previous!==undefined&&now>this.previous){
      elapsed=now-this.previous
      this.intervals++
      this.duration+=elapsed
      if(elapsed>50)this.slow++
    }
    this.segment=clip
    this.previous=now
    return elapsed
  }
  read(){
    return {
      source:this.source, width:this.width, height:this.height, fans:this.fans,
      frames:this.intervals, seconds:this.duration/1000, slow:this.slow,
      fps:this.duration>=500?Math.round(10000*this.intervals/this.duration)/10:undefined,
    }
  }
}

export function Picture({meter,quality,change,locked,mix,muted}:{
  meter:FrameMeter; quality:Quality; change:(mode:Quality)=>void; locked:boolean
  mix:(voice:number,stadium:number)=>void; muted:boolean
}){
  const [open,toggle]=useState(false)
  const [stats,show]=useState(()=>meter.read())
  const [levels,setLevels]=useState({Commentary:100,Stadium:100})
  useEffect(()=>{
    if(!open)return
    const update=()=>show(meter.read())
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
        {(['Auto','Compact','Full'] as const).map(option=>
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
        <p>Measured over {stats.seconds.toFixed(1)} s of active 3D playback on this device. Resizing resets the sample. <button onClick={()=>{meter.reset();show(meter.read())}}>Reset</button></p>
      </>:<p>{stats.source==='Field'?'Choose a 3D camera to measure playback.':stats.source==='Fallback'?'3D unavailable. Showing the overhead tracker.':'Preparing the stadium…'}</p>}
    </>}
  </details>
}
