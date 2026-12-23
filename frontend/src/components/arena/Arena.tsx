'use client'
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import Link from 'next/link'
import { ArrowLeft, FastForward, Maximize, Minimize, Pause, Play, RotateCcw, SkipForward, SlidersHorizontal, StepForward, Volume2, VolumeX } from 'lucide-react'
import { Lineup } from './Lineup'
import { InningsReport } from './InningsReport'
import { Analysis } from './Analysis'
import { Brand } from './Brand'
import { Captain } from './Captain'
import { Picture, FrameMeter, type Quality } from './Picture'
import { Telecast, short, type Camera, type Clip } from './Telecast'
import { reactionActor, reactionPoint } from '@/components/match/reactions'
import { advance, bowl, current, legal, nameOf, nextBowler, phaseOf, remaining, requiredRate, result, showcase, startChase, type Delivery, type Frame, type Game } from '@/game/engine'
import { inningsCard, launch, persisted, remember, saveGame, snapshot } from '@/game/save'
import { loadCup, record, storeCup } from '@/game/cup'
import { Booth, leadIn, resultCall } from '@/game/audio'
import { callTime, contact, loftCall, playback, timing, decisionTime, release, deliveryPhysics } from '@/game/flight'
import { scoreTime } from '@/components/match/scoreTiming'
import { frameStep, replayFraction, replayPose, reviewPoint } from '@/game/replay'
import { takes } from '@/game/showcase'
import { v4 as uuid } from 'uuid'
import { endCrowd, playBounce, playContact, playCrowdReaction } from '@/lib/crowdSound'
import { saveMatch } from '@/lib/matchHistory'
import { auth } from '@/lib/api'
import { InningsScorecard } from '@/components/match/InningsScorecard'
import type { CommentaryLang } from '@/types'

const labels:Record<string,string> = { W:'W', WD:'Wd', NB:'Nb', B:'B', LB:'Lb', '0':'•' }
function Pip({e}:{e?:Delivery}) {
  return <span className={'qc-pip p'+(e?.outcome??'empty')} title={e?.commentary}>{e&&(labels[e.outcome]??e.outcome)}</span>
}

function LastOver({frame}:{frame:Frame}) {
  const over=frame.events.at(-1)?.over??0
  const balls=frame.events.filter(e=>e.over===over)
  return <div className="qc-over"><span>Over {over+1}</span>
    {balls.map((e,i)=><Pip key={i} e={e}/>)}
    {Array.from({length:6-balls.filter(e=>legal(e.outcome)).length},(_,i)=><Pip key={'empty'+i}/>)}
  </div>
}

function Situation({game}:{game:Game}) {
  const f=current(game), next=nextBowler(game)
  const rate=requiredRate(game)
  const figures=f.bowling.find(b=>b.name===next.name)
  const wicket=f.events.slice().reverse().find(e=>e.is_wicket)
  const standBalls=f.balls-(wicket?wicket.over*6+wicket.ball:0)
  return <div className="qc-situation">
    <div className="qc-matchline"><b>{f.teamName}</b><strong>{f.score}/{f.wickets}</strong></div>
    <div className="qc-metrics">
      <span>Overs<b>{f.overs} / {game.setup.total_overs}</b></span>
      <span>Run rate<b>{f.balls?(6*f.score/f.balls).toFixed(2):'0.00'}</b></span>
      <span>{rate?'Required':'Partnership'}<b>{rate?rate.toFixed(2):f.partnership+' ('+standBalls+')'}</b></span>
    </div>
    {[f.striker,f.partner].map((idx,i)=>{
      const p=f.batting[idx]
      return <div className="qc-stat" key={idx}><b>{p.name}{i===0&&<em> *</em>}</b><span>{p.runs} <small>({p.balls})</small></span></div>
    })}
    {rate&&<div className="qc-stand"><span>Partnership</span><b>{f.partnership} ({standBalls})</b></div>}
    <div className="qc-stat bowler"><b>{next.name}<small> {next.bowl_type}</small></b><span>{figures?.wickets??0}/{figures?.runs??0} <small>({figures?.overs??'0.0'})</small></span></div>
    <LastOver frame={f}/>
  </div>
}

// Only the camera and seek bar need to paint on every animation frame.
// The scorecard, ball log and controls stay idle until a delivery changes.
type ScreenRef = { seek: (progress:number)=>void }
const Screen = forwardRef<ScreenRef,{game:Game;clip?:Clip;camera:Camera;paused:boolean;scrub:(pose:number)=>void;meter:FrameMeter;quality:Quality;onReady:(ready:boolean)=>void}>(function Screen(props,ref){
  const [progress,seek]=useState(0)
  useImperativeHandle(ref,()=>({seek}),[])
  return <>
    <div className="qc-viewport"><Telecast {...props} t={progress}/></div>
    {props.clip&&props.paused&&!props.clip.next?<div className="qc-scrub">
      <input aria-label="Seek replay" type="range" min="0" max="1" step=".001" value={progress}
        onChange={event=>props.scrub(Number(event.target.value))}/>
      <div>
        <button aria-label="Back one frame" title="Back 1/60 second" onClick={()=>props.scrub(frameStep(props.clip!.e,progress,-1))}>−1f</button>
        {[['Release',release],['Bounce',deliveryPhysics(props.clip.e).landAt],['At batter',contact],reviewPoint(props.clip.e)].map(([label,at])=>
          <button key={label} onClick={()=>props.scrub(Number(at))}>{label}</button>)}
        {props.camera==='Player'&&reactionActor(props.clip.e)&&
          <button onClick={()=>props.scrub(reactionPoint)}>Reaction</button>}
        <button aria-label="Forward one frame" title="Forward 1/60 second" onClick={()=>props.scrub(frameStep(props.clip!.e,progress,1))}>+1f</button>
      </div>
    </div>:<div className="qc-progress"><div style={{width:(progress*100)+'%'}}/></div>}
  </>
})

type ArenaProps = {initial:Game;navigate:(url:string)=>void}

export function Arena({initial,navigate}:ArenaProps) {
  const [source,setSource]=useState<Game|null>(initial)
  const [missing,setMissing]=useState(false)
  const conflict=useCallback(()=>setSource(null),[])
  // Unmount playback on a conflict so no timers, pending deliveries or
  // commentary from the old match can carry over to the saved one.
  if(source)return <Broadcast initial={source} navigate={navigate} conflict={conflict}/>
  return <main className="qc grid place-items-center">
    <section className="text-center p-6 max-w-md" role="alert">
      <h1 className="text-3xl mb-3">Match updated in another tab</h1>
      <p className="mb-5">{missing?'The saved match is no longer available on this device.':'Playback stopped to protect the saved score. Continue in one tab to keep your progress together.'}</p>
      <div className="flex flex-wrap gap-3 justify-center">
        <button className="qc-action" onClick={()=>{
          const saved=persisted(initial.id)
          setMissing(!saved)
          setSource(saved)
        }}>Load saved match</button>
        <Link className="qc-ghost" href="/">Back to play</Link>
      </div>
    </section>
  </main>
}

function Broadcast({initial,navigate,conflict}:ArenaProps & {conflict:()=>void}) {
  const [game, setGame]=useState(initial)
  // A shareable close-up preview. The match mounts after the route loads
  // its game on the client. Read the preset once, before creating WebGL.
  const [players]=useState(()=>!!initial.showcase&&typeof window!=='undefined'&&
    new URLSearchParams(window.location?.search).get('view')==='players')
  const [camera,setCamera]=useState<Camera>(()=>
    typeof window!=='undefined'&&window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      ?'Field':players?'Player':initial.setup.opening_camera??'TV')
  const [ready,setReady]=useState(camera==='Field')
  const [meter]=useState(()=>new FrameMeter())
  const [quality,setQuality]=useState<Quality>(players?'Full':'Auto')
  const [instant,setInstant]=useState(true)
  const [clip,setClip]=useState<Clip>()
  const [auto,setAuto]=useState(false)
  const [pauseOvers,setPauseOvers]=useState(!!initial.setup.pause_after_over)
  const stopAtOver=auto&&pauseOvers
  const [paused,setPaused]=useState(false)
  const [speed,setSpeed]=useState(1)
  const [selectedTab,setTab]=useState('Live')
  const [sound,setSound]=useState(true)
  const [lang,setLang]=useState<CommentaryLang>('en')
  const [issue,setIssue]=useState('')
  const [unsaved,setUnsaved]=useState(false)
  const [saveAttempt,retrySave]=useState(0)
  const screen=useRef<ScreenRef>(null)
  const [announced,setAnnounced]=useState(false)
  // The score strip announces a delivery before its reaction shot ends.
  // Persist that same frame, including when the user pauses or closes the tab.
  const handoff=announced&&clip?.next?clip.next:game
  const [logLimit,setLogLimit]=useState(24)
  const [wide,setWide]=useState(false)
  const panel=useRef<HTMLDivElement>(null)
  const expand=useRef<HTMLButtonElement>(null)
  const tacticsTab=useRef<HTMLButtonElement>(null)
  const tacticsSheet=useRef<HTMLDialogElement>(null)
  const [sheetOpen,setSheetOpen]=useState(false)
  const clock=useRef(0)
  const playlist=useRef<Clip[]>([])
  const booth=useRef<Booth>()
  const f=current(game), m=game.setup, done=game.state==='complete', active=game.state==='playing'
  const last=f.events.at(-1)
  const busy=!!clip
  const soundRef=useRef({lang,sound})
  soundRef.current={lang,sound}
  const showReplay=useRef(false)
  showReplay.current=instant&&camera==='TV'&&speed===1&&auto
  const completed=useRef(initial.state==='complete')
  useEffect(()=>{
    // Establish ownership early in case connectivity drops before the result.
    if(!initial.showcase && initial.state!=='complete')void auth.getUser()
    booth.current=new Booth(setIssue)
    void booth.current.loadVoices(leadIn(initial), initial.initialSeed)
    // Keep the chosen playback mode. Returning to the tab waits for Resume,
    // even if it was hidden in the short gap between automatic deliveries.
    const pause=()=>{if(document.hidden){setPaused(true);booth.current?.mute()}}
    // Some phones only allow an orientation request inside native fullscreen.
    // Avoid locking desktop displays or touching a lock we didn't acquire.
    const orientation=window.screen?.orientation as (ScreenOrientation & {
      lock?:(mode:'landscape')=>Promise<void>
    }) | undefined
    let requested=false, locked=false
    const releaseOrientation=()=>{
      requested=false
      if(locked)orientation?.unlock?.()
      locked=false
    }
    const resize=()=>{
      const native=!!panel.current&&document.fullscreenElement===panel.current
      setWide(native)
      if(!native){releaseOrientation();return}
      if(requested||!orientation?.lock||!window.matchMedia('(pointer: coarse)').matches)return
      requested=true
      void orientation.lock('landscape').then(()=>{
        if(requested)locked=true
        else orientation.unlock?.()
      }).catch(()=>{ /* Portrait layout remains usable when rotation is denied. */ })
    }
    document.addEventListener('visibilitychange',pause)
    document.addEventListener('fullscreenchange',resize)
    return ()=>{
      booth.current?.dispose()
      endCrowd()
      document.removeEventListener('visibilitychange',pause)
      document.removeEventListener('fullscreenchange',resize)
      releaseOrientation()
    }
  },[initial])
  useEffect(()=>{
    const container=panel.current, toggle=expand.current
    if(!wide||!container||!toggle)return
    // Some browsers leave keyboard focus on the page after a touch or click.
    const opener=container.contains(document.activeElement)?document.activeElement as HTMLElement:toggle
    if(opener!==document.activeElement)opener.focus({preventScroll:true})
    const lockScroll=!window.CSS?.supports?.('selector(:has(*))')
    const overflow=document.body.style.overflow
    if(lockScroll)document.body.style.overflow='hidden'
    const handleKey=(event:KeyboardEvent)=>{
      if(tacticsSheet.current?.open||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey)return
      if(event.key==='Escape'&&document.fullscreenElement!==container){
        event.preventDefault()
        setWide(false)
      }
      // The panel and its last control stay mounted when replay controls
      // appear or disappear. Let the browser handle tabbing between them.
      if(event.key==='Tab'&&(!container.contains(document.activeElement)||
        document.activeElement===(event.shiftKey?container:toggle))){
        event.preventDefault()
        const destination=event.shiftKey?toggle:container
        destination.focus({preventScroll:true})
      }
    }
    document.addEventListener('keydown',handleKey)
    return ()=>{
      document.removeEventListener('keydown',handleKey)
      if(lockScroll)document.body.style.overflow=overflow
      if(container.isConnected){
        const destination=container.contains(opener)&&!opener.matches(':disabled')?opener:toggle
        destination.focus({preventScroll:true})
      }
    }
  },[wide])
  useEffect(()=>{
    if(handoff.showcase)return
    const status=saveGame(handoff)
    if(status==='conflict')return conflict()
    setUnsaved(status==='unavailable')
    if(handoff.state!=='complete')return
    if(handoff.mode==='tournament'){
      // Only update the bracket after the replay is durable. Reopening a
      // saved finish can also repair an interrupted bracket write.
      if(status!=='saved')return
      const cup=loadCup()
      if(cup){
        const next=record(cup,handoff)
        if(next!==cup&&!storeCup(next))setUnsaved(true)
      } else if(initial.state!=='complete')setUnsaved(true)
    }
    if(!completed.current){
      completed.current=true
      const scorecard=snapshot(handoff)
      if(scorecard)void saveMatch(scorecard)
    }
  },[handoff,conflict,saveAttempt,initial.state])

  useEffect(()=>{
    if(!busy&&!auto)endCrowd()
  },[busy,auto])

  function start(c:Clip) {
    clock.current=0
    screen.current?.seek(0)
    setAnnounced(false)
    setPaused(false)
    setClip(c)
  }
  function scrub(pose:number) {
    if(!paused||!clip||clip.next)return
    clock.current=replayFraction(clip.e,pose)
    screen.current?.seek(pose)
    setAnnounced(pose>=scoreTime(clip.e))
  }
  function deliver() {
    const next=bowl(game)
    const e=current(next).events.at(-1)!
    start({e,frame:f,next,duration:timing(e)/speed})
  }
  function begin(continuous:boolean) {
    if(!ready)return
    if(sound){
      booth.current?.unlock()
      const line=leadIn(game)
      if(line)booth.current?.say(lang,line,game,speed)
    }
    setAuto(continuous)
    deliver()
  }
  useEffect(()=>{
    if(!ready||!auto||clip||paused||game.state!=='playing')return
    const timer=setTimeout(()=>{
      booth.current?.dropPending()
      if(soundRef.current.sound&&speed===1) {
        const line=leadIn(game)
        if(line)booth.current?.say(soundRef.current.lang,line,game)
      }
      deliver()
    },650/speed)
    return ()=>clearTimeout(timer)
    // deliver uses the latest tactics when a captain changes the next ball.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[game,auto,clip,paused,speed,ready])

  useEffect(()=>{
    if(!clip||paused)return
    let handle=0
    const startAt=performance.now()-clock.current*clip.duration
    const bounce=deliveryPhysics(clip.e).landAt
    const post=scoreTime(clip.e)
    function run(now:number) {
      if(!clip)return
      const fraction=Math.max(0, Math.min(1,(now-startAt)/clip.duration))
      const sample=clip.next?playback:replayPose
      const prev=sample(clip.e,clock.current)
      clock.current=fraction
      const p=sample(clip.e,fraction)
      screen.current?.seek(p)
      if(prev<post&&p>=post)setAnnounced(true)
      const {sound,lang}=soundRef.current
      const reaction=decisionTime(clip.e)
      if(sound&&prev<bounce&&p>=bounce&&p<contact)playBounce(clip.e.speed_kmh,clip.e.surface)
      if(sound&&prev<contact&&p>=contact) {
        booth.current?.dropPending()
        playContact(clip.e.outcome,clip.e.wicket_type)
      }
      if(sound&&prev<reaction&&p>=reaction) playCrowdReaction(clip.e.outcome,clip.e.wicket_type,clip.e.pressure_index,clip.e.cue,clip.alternate)
      const high=clip.e.cue==='win'||clip.e.cue==='catch'
      if(sound&&lang==='en'&&high&&clip.next&&prev<loftCall&&p>=loftCall&&clip.duration>5800)
        booth.current?.say('en','show-high')
      const callAt=callTime(clip.e)
      if(sound&&!clip.alternate&&prev<callAt&&p>=callAt) {
        const final=clip.next&&resultCall(clip.next)
        if(final&&!clip.e.cue&&lang==='en'&&clip.e.is_wicket&&clip.next) {
          const voice=booth.current, finished=clip.next
          voice?.say('en',clip.e.call,clip.e,timing(clip.e)/clip.duration,()=>voice.say('en',final,finished))
        } else if(final&&!clip.e.cue) booth.current?.say(lang,final,clip.next)
        else if(final||clip.duration>1500||clip.e.runs>=4||clip.e.is_wicket)
          booth.current?.say(lang,clip.e.call,clip.e,timing(clip.e)/clip.duration)
      }
      if(fraction<1)handle=requestAnimationFrame(run)
      else {
        if(clip.next) {
          setGame(clip.next)
          if(clip.next.state!=='playing'){setAuto(false);setTab('Live')}
          else if(stopAtOver&&clip.e.ball===6&&legal(clip.e.outcome)){
            // Settle the score and any automatic replay before the next spell.
            setAuto(false)
            setTab('Tactics')
          }
          if(showReplay.current && (clip.next.state==='playing'||clip.next.showcase) && (clip.e.is_wicket||clip.e.outcome==='6')){
            // Score once and reuse the recorded event from a second camera.
            start({e:clip.e,frame:clip.frame,duration:7200,alternate:true})
            return
          }
        }
        const next=playlist.current.shift()
        if(next){
          booth.current?.dropPending()
          start(next)
        }
        else {setClip(undefined);screen.current?.seek(0);setAnnounced(false)}
      }
    }
    handle=requestAnimationFrame(run)
    return ()=>cancelAnimationFrame(handle)
  },[clip,paused,stopAtOver])

  function cut() {
    playlist.current=[]
    if(!clip?.alternate||paused)setAuto(false)
    setPaused(false)
    if(!clip?.alternate)booth.current?.mute()
    if(clip?.next){
      setGame(clip.next)
      if(clip.next.state!=='playing')setTab('Live')
    }
    setClip(undefined)
    screen.current?.seek(0)
    setAnnounced(false)
  }
  function replay(entries:{frame:Frame;e:Delivery}[]) {
    if(!ready||busy||!entries.length)return
    setAuto(false)
    if(sound)booth.current?.unlock()
    playlist.current=entries.map(({frame,e})=>({e,frame:{...frame,score:e.score-e.runs,wickets:e.wickets-Number(e.is_wicket)},duration:entries.length===1?7400:4200/speed}))
    start(playlist.current.shift()!)
    panel.current?.scrollIntoView?.({block:'nearest'})
  }
  function skip(unit:'over'|'innings') {
    // Settle a live ball once, including any tactics queued during its flight.
    // An automatic replay already has that ball in game. A manual replay can
    // show any historical over, so only skip from the live score in that case.
    const base=clip?.next??game
    const closed=(clip?.next||clip?.alternate)&&clip.e.ball===6&&legal(clip.e.outcome)
    cut()
    setAuto(false)
    if(clip?.alternate)booth.current?.mute()
    const end=unit==='over'&&closed?base:advance(base,unit)
    setGame(end)
    setTab('Live')
    if(sound){
      const call=resultCall(end)??(end.state==='break'?'innings':'over')
      booth.current?.say(lang,call,end)
    }
  }
  function fullscreen() {
    if(wide) {
      // Native exits are confirmed by fullscreenchange. A rejected exit
      // must leave the controls and their focus boundaries in full screen.
      if(panel.current&&document.fullscreenElement===panel.current)void document.exitFullscreen().catch(()=>{})
      else setWide(false)
    } else {
      // Keep the in-page layout on phones without element fullscreen.
      setWide(true)
      panel.current?.requestFullscreen?.().catch(()=>{})
    }
  }
  function togglePlayback() {
    if(!busy){
      if(auto&&!paused){setAuto(false);booth.current?.mute()}
      else if(active)begin(true)
      return
    }
    setPaused(!paused)
    if(!paused)booth.current?.mute()
    else if(sound)booth.current?.unlock()
  }
  function toggleSound() {
    setIssue('')
    if(sound)booth.current?.mute()
    else if(!paused) {
      if(busy||auto)booth.current?.unlock()
      else {
        const final=game.state==='break'?'innings':resultCall(game)
        if(final&&!last?.cue)booth.current?.say(lang,final,game)
        else if(last)booth.current?.say(lang,last.call,last)
        else booth.current?.say(lang,leadIn(game)??'open',game)
      }
    }
    setSound(!sound)
  }
  function shortcut(event:ReactKeyboardEvent<HTMLDivElement>) {
    if(tacticsSheet.current?.open||event.defaultPrevented||event.ctrlKey||event.metaKey||event.altKey||event.repeat||
      (event.target as HTMLElement).matches('input,select,textarea,[contenteditable]'))return
    // Space on a focused button must retain its native action.
    const key=event.key.toLowerCase()
    if(key==='k'||key===' '&&event.target===event.currentTarget)togglePlayback()
    else if(key==='f')fullscreen()
    else if(key==='m')toggleSound()
    else if(key==='n'&&active&&!busy&&!auto)begin(false)
    else if(key==='r'&&last&&!busy)replay([{e:last,frame:f}])
    else return
    event.preventDefault()
  }
  const log=handoff.innings.flatMap(frame=>frame.events.map((e,index)=>({frame,e,index})))
  const highlights=log.filter(({e},i)=>e.runs>=4||e.is_wicket||i===log.length-1||e.call==='fifty'||e.call==='hundred')
  const tabs=handoff.state==='playing'&&!game.showcase?['Live','Tactics','Scorecard','Stats','Highlights']:['Live','Scorecard','Stats','Highlights']
  if(game.mode!=='daily')tabs.splice(1,0,'XI')
  const tab=tabs.includes(selectedTab)?selectedTab:'Live'
  const playing=busy&&!paused
  const toss=m.toss_winner??'A'
  const welcome=game.showcase?'Harbour Blues need 12 off six. Watch the scripted over or take control to play your own chase.':game.mode==='daily'?'Daily challenge · Chase 12 runs in six legal balls.':`${nameOf(m,toss)} won the toss and chose to ${m.toss_decision??'bat'}.`
  function openTactics(){
    const sheet=tacticsSheet.current
    if(sheet?.showModal&&(wide||window.matchMedia('(max-width:855px), (max-height:500px)').matches)){
      if((busy||auto)&&!paused)togglePlayback()
      sheet.showModal()
      setSheetOpen(true)
      return
    }
    setTab('Tactics')
    tacticsTab.current?.focus({preventScroll:true})
    tacticsTab.current?.scrollIntoView({block:'start'})
  }
  const captain=<Captain game={handoff} locked={busy} liveBall={!!clip?.next} pauseOvers={pauseOvers} setPauseOvers={setPauseOvers} change={next=>{
    if(clip?.next){
      // The computer has already planned its response in clip.next.
      // Carry only the human captain's changes across the cut.
      const planned=clip.next.tactics
      const tactics=!next.captaincy?next.tactics:next.captaincy.side===current(next).side
        ? {...planned,intent:next.tactics.intent}
        : {...planned,field:next.tactics.field,length:next.tactics.length}
      setClip({...clip,next:{...clip.next,tactics}})
      // Keep the pre-delivery frame intact until the reaction ends.
      if(announced)return
    }
    setGame(next)
  }}/>
  function takeControl(){
    setAuto(false)
    booth.current?.mute()
    // A paused handoff retains exactly the score shown on the TV strip.
    const g={...(handoff.state==='complete'?showcase():handoff),id:uuid(),showcase:undefined}
    g.seed=g.initialSeed=Math.floor(Math.random()*4294967296)
    remember(g)
    navigate('/match/'+g.id)
  }
  return <div className="qc qc-watch">
    <header className="qc-header"><div className="qc-wrap"><Brand/>
      <div className="qc-fixture">{short(m.team_a_name)} v {short(m.team_b_name)} <i/> {game.showcase?'The final over':game.mode==='daily'?'Daily challenge':m.format}</div>
      <Link className="qc-account" href={game.mode==='tournament'?'/tournament':'/'}><ArrowLeft size={16}/>{game.mode==='tournament'?'Cup':'Home'}</Link>
    </div></header>
    <main className="qc-wrap">
      <div className="qc-grid">
        <section>
          <div className={'qc-panel'+(wide?' wide':'')} ref={panel} tabIndex={0} role={wide?'dialog':'region'} aria-modal={wide||undefined}
            aria-label="Match broadcast" aria-describedby="qc-shortcuts" onKeyDown={shortcut}>
            <Screen ref={screen} game={game} clip={clip} camera={camera} paused={paused} scrub={scrub} meter={meter} quality={quality} onReady={setReady}/>
            <div className="qc-controls">
              {busy||auto?<button className="qc-action" onClick={togglePlayback}>{paused?<Play size={17}/>:<Pause size={17}/>} {paused?'Resume':'Pause'}</button>
              :active?<button className="qc-action" disabled={!ready} onClick={()=>begin(true)}><Play size={17} fill="currentColor"/>{!ready?'Loading…':last?'Play':game.showcase?'Watch over':'Play live'}</button>
              :game.showcase?<button className="qc-action" onClick={()=>{cut();setGame(showcase(game.showcase));setTab('Live')}}><RotateCcw size={16}/>Restart</button>
              :done?<button className="qc-action" onClick={()=>navigate(game.mode==='tournament'?'/tournament':launch(m,game.mode,game.mode==='daily'?game.initialSeed:undefined,game.captaincy))}>
                <RotateCcw size={17}/>{game.mode==='tournament'?'Cup':game.mode==='daily'?'Retry':'Rematch'}</button>
              :<button className="qc-action" onClick={()=>{setGame(startChase(game));setTab('Live')}}><Play size={16}/>Start chase</button>}
              {busy?<button className="qc-ghost" onClick={cut}><SkipForward size={16}/>Skip</button>:
                active&&<button className="qc-ghost" disabled={!ready} onClick={()=>begin(false)}><StepForward size={16}/>Next ball</button>}
              <button className="qc-icon" disabled={!ready||busy||!last} title="Slow-motion replay" aria-label="Replay last ball" onClick={()=>last&&replay([{e:last,frame:f}])}><RotateCcw size={17}/></button>
              <button className="qc-icon" title="Playback speed from next ball" onClick={()=>setSpeed(speed===4?1:speed*2)}>{speed}×</button>
              <button className="qc-icon" title={sound?'Mute audio':'Enable audio'} aria-label={sound?'Mute audio':'Enable audio'} onClick={toggleSound}>{sound?<Volume2 size={17}/>:<VolumeX size={17}/>}</button>
              {tabs.includes('Tactics')&&<button className="qc-icon qc-tactics-trigger" aria-label="Match tactics" aria-haspopup="dialog" onClick={openTactics}><SlidersHorizontal size={18}/></button>}
              <button className="qc-icon" ref={expand} title={wide?'Exit full screen':'Full screen'} aria-label="Toggle full screen" aria-pressed={wide} onClick={fullscreen}>{wide?<Minimize size={18}/>:<Maximize size={18}/>}</button>
            </div>
            {tabs.includes('Tactics')&&<dialog ref={tacticsSheet} className="qc-tactics-sheet" aria-labelledby="qc-tactics-title"
              onClose={()=>setSheetOpen(false)}>
              <header><h2 id="qc-tactics-title">Tactics</h2>
                <button className="qc-ghost" onClick={()=>tacticsSheet.current?.close()}>Done</button>
              </header>
              {sheetOpen&&captain}
            </dialog>}
          </div>
          <p id="qc-shortcuts">With the broadcast focused, press K to play or pause, N for the next ball, R to replay, M for sound or F for full screen. Press Escape to exit full screen.</p>
          <div className="qc-caption" aria-live="polite">
            {busy&&!announced?`${clip.e.bowler} to ${clip.e.batter}${clip.e.free_hit?' · Free hit':''}`:
              busy?clip.e.commentary:result(game)?.text??(last?`${last.label}  ·  ${last.bowler} to ${last.batter} — ${last.commentary}`:f.target&&game.mode!=='daily'?`Target ${f.target} from ${remaining(game)} balls.`:welcome)}
          </div>
          {tabs.includes('Tactics')&&<button className="qc-open-tactics" onClick={openTactics}>
            <span>{game.captaincy
              ? 'You captain '+short(nameOf(m,game.captaincy.side))+' · Computer '+game.captaincy.difficulty
              : 'You control both teams'}</span>
            <b>{!game.captaincy&&!busy&&game.innings.length===1&&!f.events.length?'Choose opponent':'Set tactics'}</b>
          </button>}
          <div className="qc-producer">
            <div className="qc-options qc-cameras" role="group" aria-label="Camera angle">{(['TV','Player','Side','Stumps','Aerial','Field'] as const).map(c=><button key={c} aria-pressed={camera===c} onClick={()=>setCamera(c)}>{c}</button>)}</div>
            {camera==='TV'&&active&&<button className="qc-auto-replay" aria-pressed={instant} onClick={()=>setInstant(!instant)}
              title="Show sixes and wickets a second time during continuous TV play at 1×">
              <RotateCcw size={14}/>Auto replay {instant?'on':'off'}
            </button>}
            <select aria-label="Commentary language" value={lang} onChange={e=>{setLang(e.target.value as CommentaryLang);setIssue('');booth.current?.stopCall()}}>
              <option value="en">English · Synthetic duo</option><option value="hi">हिन्दी · Device</option><option value="pa">ਪੰਜਾਬੀ · Device</option>
            </select>
            {active&&!game.showcase&&<div className="qc-skip"><button onClick={()=>skip('over')}><FastForward size={15}/>Over</button>
              <button onClick={()=>skip('innings')}><FastForward size={15}/>Innings</button></div>}
          </div>
          {game.showcase&&<div className="qc-takes">
            <label>Scripted finish<select value={game.showcase} disabled={busy||auto} onChange={e=>{
              const ending=takes.find(k=>k===e.target.value)!
              cut()
              setGame(done?showcase(ending):{...game,showcase:ending})
              setTab('Live')
            }}>{takes.map((k,i)=><option value={k} key={k}>Take {i+1}</option>)}</select></label>
            <button disabled={playing} className="qc-action" onClick={takeControl}>{playing?'Pause to take control':handoff.state==='complete'?'Play your chase':'Take control'}</button>
          </div>}
          {(issue||unsaved)&&<p className="qc-warning" role="status">{issue} {unsaved&&<>Browser storage unavailable. Progress may be lost on refresh. <button className="underline" onClick={()=>retrySave(n=>n+1)}>Retry save</button></>}</p>}
          <div className="qc-ground">{m.stadium?.name} · {m.pitch} pitch · {m.time_of_play} · {phaseOf(handoff)} · <a className="underline" target="_blank" rel="noreferrer" href="/arena/credits.txt">Production credits</a></div>
          <Picture meter={meter} quality={quality} change={setQuality} locked={playing} monitor={(busy||auto)&&!paused}
            mix={(voice,stadium)=>booth.current?.levels(voice,stadium)} muted={!sound}/>
        </section>
        <aside className="qc-side">
          <nav aria-label="Match details">{tabs.map(item=><button key={item} ref={item==='Tactics'?tacticsTab:undefined} aria-pressed={tab===item} onClick={()=>setTab(item)}>{item}</button>)}</nav>
          {tab==='XI'?<Lineup game={game}/>:tab==='Stats'?<Analysis game={handoff} locked={!ready||busy} watch={replay}/>:tab==='Scorecard'?<div className="qc-cards">{handoff.innings.slice().reverse().map(card=><InningsScorecard key={card.side} card={inningsCard(card)}/>)}</div>
            :tab==='Tactics'?!sheetOpen&&captain
            :<>
              {tab==='Live'&&(handoff.state==='playing'?<Situation game={handoff}/>:
                <InningsReport game={handoff} locked={!ready||busy} watch={replay}><LastOver frame={current(handoff)}/></InningsReport>)}
              <div className="qc-rail">
                {tab==='Highlights'&&<button className="qc-action" disabled={!ready||busy||!highlights.length} onClick={()=>replay(highlights)}><Play size={16}/>Play highlights</button>}
                <h3>{tab==='Live'?'Ball by ball':'Key moments'}</h3>
                {!log.length&&<p>{welcome}</p>}
                {(tab==='Live'?log.slice(-logLimit):highlights.slice()).reverse().map(({e,frame,index})=>
                  <button key={frame.side+'-'+index} disabled={!ready||busy} onClick={()=>replay([{e,frame}])}>
                    <small>{short(frame.teamName)}<br/>{e.label}</small><Pip e={e}/><span><b>{e.bowler} to {e.batter}</b>{e.commentary}</span>
                  </button>)}
                {tab==='Live'&&log.length>logLimit&&<button className="qc-ghost" onClick={()=>setLogLimit(n=>n+24)}>Show earlier deliveries</button>}
              </div>
            </>}
        </aside>
      </div>
    </main>
  </div>
}
