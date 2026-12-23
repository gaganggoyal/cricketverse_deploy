'use client'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CricketEngine } from '@/components/match/MatchEngine3D'
import { fieldingPlan } from '@/components/match/fielding'
import { betweenWickets, crossed, sprintProgress } from '@/components/match/running'
import { reactionActor } from '@/components/match/reactions'
import { teamRoles } from '@/game/roles'
import { pitchReport } from './Lineup'
import { franchise, matchKits } from '@/game/kits'
import { current, legal, nameOf, nextBowler, opposite, overs, phaseOf, result, type Delivery, type Frame, type Game } from '@/game/engine'
import { contact, deliveryTrace, field, keeperStation, lerp, release, trajectory } from '@/game/flight'
import type { MatchSetup } from '@/types'
import type { FrameMeter, Quality } from './Picture'

export type Clip = { e:Delivery; frame:Frame; next?:Game; duration:number; alternate?:boolean }
export type Camera = 'TV' | 'Player' | 'Side' | 'Field' | 'Stumps' | 'Aerial'
export { franchise }
export const short = (name:string) => franchise(name)?.short_name ?? name.slice(0,5).toUpperCase()
const moment = (e:Delivery) => e.call==='hat'?'Hat-trick':e.call==='hundred'?'Century':e.call==='fifty'?'Fifty':
  e.is_wicket ? e.wicket_type : e.outcome==='6' ? `Six · ${Math.round(Math.hypot(e.landing.x,8.15+e.landing.z))} m` :
  ({'4':'Four','WD':'Wide','NB':'No ball','B':'Bye','LB':'Leg bye','0':'Dot ball','1':'Single','2':'Two runs','3':'Three runs'} as Record<string,string>)[e.outcome]

function Introduction({game,frame,e}:{game:Game;frame:Frame;e:Delivery}) {
  const prev=frame.events.at(-1)
  const batter=frame.batting[frame.striker]
  if(prev?.over===e.over && (batter.balls||!prev.is_wicket))return null
  const figures=frame.bowling.find(b=>b.name===e.bowler)
  const newcomer=prev?.is_wicket && batter.balls===0
  return <div className="qc-introduction">
    <small>{newcomer?'In to bat':`Over ${e.over+1} · ${phaseOf(game,e.over)}`}</small>
    <strong>{newcomer?e.batter:e.bowler}</strong>
    <span>{newcomer?frame.teamName:figures?`${figures.wickets}/${figures.runs} from ${figures.overs}`:nameOf(game.setup,opposite(frame.side))}</span>
  </div>
}

function Field({clip,t,power}: {clip?:Clip;t:number;power:boolean}) {
  const e=clip?.e
  const plan=useMemo(()=>e?fieldingPlan(e,power):undefined,[e,power])
  const play=plan?.(t)
  const [x,,z]=play&&t>contact?play.ball:e?trajectory(e,t):[0,0,0]
  const positions=field(e,power)
  positions[0]=keeperStation(e,t)
  if(play){
    positions[play.index]=[play.position.x,0,play.position.z]
    if(play.keeper)positions[0]=[play.keeper.x,0,play.keeper.z]
  }
  // Retain the path to the pickup. From there, trace the actual return
  // separately so a throw to the keeper cannot look like a second shot.
  const returns=play&&(play.kind==='return'||play.kind==='runout')
  const trace=e?deliveryTrace(e,play?Math.min(contact,t):t):[]
  if(play&&t>contact){
    trace.push(play.elapsed<play.pickup?[x,0,z]:[play.end.x,0,play.end.z])
  }
  const runs=e && (e.wicket_type==='Run out'||(e.runs>0&&e.runs<4&&!['NB','WD'].includes(e.outcome)))
  const traverse=runs?crossed(betweenWickets(sprintProgress(t,e.wicket_type==='Run out'),e.runs||1).distance):0
  return <svg className="qc-field" viewBox="-126 -70 252 140" aria-label="Overhead shot tracker">
    <defs><pattern id="grass" x="0" y="0" width="22" height="22" patternUnits="userSpaceOnUse"><rect width="22" height="22" fill="#2c713f"/><rect width="11" height="22" fill="#347c48"/></pattern></defs>
    <circle r="66" fill="url(#grass)" stroke="#efffd3" strokeWidth=".7"/>
    <circle r="27" fill="none" stroke="#fff9" strokeDasharray="1 1" strokeWidth=".4"/>
    <rect x="-2.2" y="-11" width="4.4" height="22" fill="#e3be82"/>
    {positions.map(([px,,pz],i)=><circle key={i} cx={px} cy={-pz} r="1.55" stroke="#15243d" strokeWidth=".45" fill="#ffcc42"/>)}
    <circle cx="-1" cy="10" r="1.7" fill="#ffcf4a"/>
    <circle cx="-1.5" cy={lerp(-9,9,traverse)} r="1.8" fill="#629cff"/><circle cx="1.8" cy={lerp(9,-9,traverse)} r="1.8" fill="#629cff"/>
    {e&&t>=release&&<><polyline points={trace.map(([px,,pz])=>px+','+(-pz)).join(' ')} stroke="#ffffa4" fill="none" strokeWidth=".7"/>
      {returns&&play.elapsed>=play.release&&<line x1={play.end.x} y1={-play.end.z} x2={x} y2={-z} stroke="#fff" strokeWidth=".6" strokeDasharray="1 1"/>}
      <circle cx={x} cy={-z} r="1.2" fill="white"/></>}
  </svg>
}

// A lost graphics context can also invalidate the resources used by dispose.
// Never let that second failure unmount the match or interrupt scorekeeping.
function releaseEngine(engine?:CricketEngine) {
  try { engine?.dispose() } catch { /* The old canvas is discarded on retry. */ }
}

type Playback={clip?:Clip;t:number;camera:Camera;paused:boolean;meter:FrameMeter;quality:Quality}
type PitchProps=Playback & {
  m:MatchSetup;frame:Frame;power:boolean;firstInningsBalls:number
  score:number;wickets:number;balls:number
}
function Pitch({m,frame,firstInningsBalls,clip,t,camera,power,paused,meter,quality,score,wickets,balls}:PitchProps) {
  const canvas=useRef<HTMLCanvasElement>(null)
  const scene=useRef<CricketEngine>()
  const [ready,setReady]=useState(false)
  const [failed,setFailed]=useState(false)
  const [attempt,setAttempt]=useState(0)
  const women=useMemo(()=>new Set([...m.team_a,...m.team_b]
    .filter(p=>p.skill_description?.includes("Women's")).map(p=>p.name)),[m])
  const fieldingWomen=(frame.side==='A'?m.team_b:m.team_a).filter(p=>women.has(p.name)).length>5
  const kits=useMemo(()=>matchKits(m),[m])
  const bat=kits[frame.side], bowl=kits[opposite(frame.side)]
  const last=frame.events.at(-1)
  const hold=!clip&&(camera==='TV'||camera==='Player'&&reactionActor(last))?last:undefined
  const shown=clip?.e??hold
  const cast=useMemo(()=>{
    const pool=frame.side==='A'?m.team_b:m.team_a
    const index=Math.min(frame.schedule.length-1,Math.floor(frame.balls/6))
    const bowler=shown?.bowler??pool.find(p=>p.id===frame.schedule[index])?.name
    const appointed=teamRoles(m,opposite(frame.side)).keeper
    const keeper=appointed.name===bowler?pool.find(p=>p.role==='WK-Batter'&&p.name!==bowler):appointed
    if(!bowler)return
    return {striker:shown?.batter??frame.batting[frame.striker].name,
      partner:shown?.non_striker??frame.batting[frame.partner].name,bowler,keeper:keeper?.name,women}
  },[frame,shown,m,women])
  const startingCast=useRef(cast)
  startingCast.current=cast
  const night=['night','evening'].includes(m.time_of_play)
  const enabled=camera!=='Field'
  useEffect(()=>{
    if(!enabled){meter.setup('Field');return}
    meter.setup('Loading')
    let active=true
    const el=canvas.current
    const fallback=()=>{
      if(!active)return
      // A lost context can race the dynamic import or a slow startup.
      active=false
      meter.setup('Fallback')
      setReady(false)
      setFailed(true)
      const previous=scene.current
      scene.current=undefined
      releaseEngine(previous)
    }
    // Let the browser restore the lost context. Rebuild on a fresh canvas
    // so an old renderer cannot issue draws against the restored resources.
    let lost=false
    const onLoss=(event:Event)=>{
      event?.preventDefault()
      lost=true
      fallback()
    }
    const onRestore=()=>{
      if(!lost)return
      lost=false
      setAttempt(n=>n+1)
    }
    el?.addEventListener('webglcontextlost',onLoss)
    el?.addEventListener('webglcontextrestored',onRestore)
    import('@/components/match/MatchEngine3D').then(({CricketEngine})=>{
      if(!active||!el||el!==canvas.current) return
      const engine=new CricketEngine(el,bat,bowl,night,undefined,fieldingWomen,quality,startingCast.current,fallback)
      if(!active){releaseEngine(engine);return}
      scene.current=engine
      meter.setup('3D',engine.spectators,quality)
      setFailed(false)
      setReady(true)
    }).catch(fallback)
    return ()=>{
      active=false
      el?.removeEventListener('webglcontextlost',onLoss)
      el?.removeEventListener('webglcontextrestored',onRestore)
      const previous=scene.current
      scene.current=undefined
      releaseEngine(previous)
      setReady(false)
    }
  },[bat,bowl,night,enabled,fieldingWomen,meter,quality,attempt])
  useEffect(()=>meter.pause(),[meter,camera])
  useEffect(()=>{
    if(paused||!clip||!ready)meter.pause()
    if(ready&&!failed&&scene.current&&canvas.current){
      const angle=camera==='Aerial'?'aerial':camera==='Stumps'?'stumps':camera==='Player'?'player':camera==='Side'
      const opening=!shown&&camera==='TV'&&!paused&&m.total_overs>1&&!frame.target
        &&!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      const start=performance.now()
      let handle=0
      const draw=(now:number)=>{
        const tv=scene.current
        if(!tv||!canvas.current)return
        try {
          if(cast)tv.lineup(cast)
          const prior=frame.target&&m.total_overs>1?firstInningsBalls:0
          const completed=shown?shown.over*6+shown.ball-1:frame.balls
          tv.setScore(short(frame.teamName),score,wickets,balls)
          tv.setPitch(m.pitch,prior+completed)
          const progress=Math.min(1,(now-start)/4000)
          if(clip&&!paused)tv.frameInterval(meter.draw(clip,now,canvas.current.width,canvas.current.height))
          if(opening&&progress<1){
            tv.draw(undefined,progress,'opening',power)
            handle=requestAnimationFrame(draw)
          } else tv.draw(shown,hold?1:t,angle,power)
        } catch {
          if(scene.current!==tv)return
          meter.setup('Fallback')
          scene.current=undefined
          setReady(false)
          setFailed(true)
          releaseEngine(tv)
        }
      }
      draw(start)
      return ()=>{if(handle)cancelAnimationFrame(handle)}
    }
  },[ready,failed,clip,t,camera,power,frame,paused,meter,cast,shown,hold,m,firstInningsBalls,score,wickets,balls])
  const play=ready&&!failed
  const e=clip?.e
  // The cutaways show a single team. Use the terraces for other kit colours.
  const blue=bat==='#004BA0', yellow=bowl==='#FFCB05'
  const action=cast&&women.has(cast.striker)?'women':'men'
  const reaction = !play && e && camera==='TV' && (e.is_wicket || e.runs>=4) && t>.96
  const intro = !play && camera==='TV' && e?.ball===1 && t<.12 && yellow
  const showField = !enabled || failed || (clip && !play && !intro && !reaction)
  const usePitch = !women.size && blue && yellow && !clip
  const showStadium = reaction ? (e.is_wicket?!yellow:!blue) : !yellow && !blue
  const tile = reaction ? (e.is_wicket?'100% 100%':e.runs===6?'0 100%':'100% 0') : yellow?'0 0':'100% 0'
  return <>
    {enabled && <canvas key={quality+attempt} className="qc-canvas" ref={canvas} aria-label="3D match broadcast" aria-hidden={!play} />}
    {showField ? <Field clip={clip} t={t} power={power}/> :
      (!play||reaction||intro) && <div className="qc-still" style={showStadium?{backgroundImage:'url(/arena/stadium.webp)'}:
        usePitch?{backgroundImage:'url(/arena/pitch.webp)'}:{backgroundImage:`url(/arena/${action}.webp)`,backgroundPosition:tile,backgroundSize:'202% 202%'}}/>}
    {enabled&&failed&&<button className="qc-retry" onClick={()=>setAttempt(n=>n+1)}
      aria-label="Retry 3D broadcast" title="3D unavailable. The field tracker will keep playing.">Retry 3D</button>}
  </>
}

export function Telecast({game,clip,t,camera,paused,meter,quality}:Playback & {game:Game}) {
  const live=current(game), f=clip?.frame??live, m=game.setup
  const active=game.state==='playing'
  const e=clip?.e
  const replay=clip&&!clip.next
  const delivered=t>=.89 && e
  const score = delivered?e.score:f.score, wickets=delivered?e.wickets:f.wickets
  const balls = e ? e.over*6 + e.ball - 1 + Number(!!delivered && legal(e.outcome)) : f.balls
  const left=m.total_overs*6-balls
  const bowler = e?.bowler ?? (active?nextBowler(game).name:live.events.at(-1)?.bowler)
  const creased=f.batting[f.striker]
  const stripe=useMemo(()=>matchKits(m),[m])[f.side]
  const portrait=!clip&&!active&&camera==='Player'&&reactionActor(f.events.at(-1))
  return <div className="qc-tv">
    <Pitch m={m} frame={f} firstInningsBalls={game.innings[0].balls} clip={clip} t={t} paused={paused} meter={meter} quality={quality}
      score={score} wickets={wickets} balls={balls}
      camera={clip?.alternate&&camera==='TV'?(e?.wicket_type==='Bowled'?'Stumps':'Side'):camera} power={phaseOf(game,e?.over)==='Powerplay'}/>
    <span className={'qc-live'+(replay?' replay':'')}>{clip?.alternate?'Action replay':replay?'Replay':active?game.showcase?'Showcase':'Simulated live':game.state==='break'?'Interval':'Result'}</span>
    <span className="qc-watermark">QC <strong>TV</strong></span>
    {camera==='TV'&&!clip&&active&&!f.events.length&&game.mode!=='daily'&&<div className="qc-introduction qc-venue">
      <small>{m.stadium?.name} · {m.time_of_play}</small>
      <strong>{f.target?`${short(f.teamName)} need ${f.target} to win`:`${short(nameOf(m,m.toss_winner??'A'))} won the toss · ${m.toss_decision??'bat'} first`}</strong>
      <span>{f.target?`${f.batting[0].name} & ${f.batting[1].name}`:pitchReport[m.pitch]}</span>
    </div>}
    {camera==='TV' && !replay && e && t<.4 && <Introduction game={game} frame={f} e={e}/>}
    {clip&&t>contact&&<span className="qc-speed">{e?.delivery_type} · {e?.speed_kmh} km/h</span>}
    {delivered && <span className={'qc-splash '+(e.is_wicket?'wkt':'')}>{moment(e)}</span>}
    {!clip&&!active&&<div className={portrait?'qc-banner qc-portrait-result':'qc-banner'}><span className="qc-kicker">{game.state==='complete'?'Full time':'Innings break'}</span>
      <strong>{result(game)?.text??`${nameOf(m,opposite(f.side))} need ${f.score+1} to win`}</strong>
      <span>{game.innings.map(inn=>`${short(inn.teamName)} ${inn.score}/${inn.wickets} (${inn.overs})`).join('   ·   ')}</span>
    </div>}
    <div className="qc-bug">
      <div className="qc-total" style={{borderLeftColor:stripe}}><b>{short(f.teamName)}</b> <strong>{score}/{wickets}</strong><small>{overs(balls)} ov</small></div>
      <div className="qc-striker"><b>{e?.batter??creased.name} {!replay && !delivered && <>{creased.runs} ({creased.balls})</>}</b>
        <span>{bowler} bowling</span></div>
      <div className="qc-equation">{replay?'Ball '+e?.label:!active?'Final score':(delivered?clip?.next&&current(clip.next).freeHit:f.freeHit)?'Free hit':f.target?
        (score>=f.target||!left||wickets===10?`Target ${f.target}`:`Need ${f.target-score} off ${left}`):phaseOf(game,e?.over)}</div>
    </div>
  </div>
}
