import { useState, type ReactNode } from 'react'
import { chances, current, fieldFor, nameOf, nextBowler, options, phaseOf, remaining, setBowler, setCaptaincy, tacticChoices, type Game, type Tactics } from '@/game/engine'
import { field } from '@/game/flight'
import { Captaincy } from './Captaincy'

type Props = {
  game: Game
  change: (game: Game) => void
  locked: boolean
  liveBall: boolean
  pauseOvers: boolean
  setPauseOvers: (pause: boolean) => void
}

const labels = { field: 'Field placement', length: 'Delivery', intent: 'Batting intent' }

function FieldPreview({game,children}: {game: Game;children:ReactNode}) {
  const [showShots,setShowShots] = useState(true)
  const frame = current(game)
  const striker = frame.batting[frame.striker]
  const shots = frame.events.filter(e=>e.batter===striker.name && Number(e.outcome)>0).slice(-8)
  // Match the overhead camera. Show the base stations before any sweeper
  // adjusts to a specific shot. This never needs the pending delivery.
  const preset = fieldFor(game)
  const stations = field(preset)
  const deep = stations.filter(([x,,z])=>Math.hypot(x,z)>27).length
  return <div className="qc-plan-field">
    <div className="qc-plan-map">
      <svg role="img" aria-label={`${preset.field} field, ${deep} outside the circle`} viewBox="-70 -70 140 140">
        <circle r="66" fill="#104234" stroke="#a6c7ab" strokeWidth=".8"/>
        <circle r="50" fill="#164f3b"/>
        <circle r="39" fill="#195640"/>
        <circle r="27" fill="#21634a" stroke="#d7eac7" strokeDasharray="1.5 2" strokeWidth=".7"/>
        <rect x="-2.4" y="-11" width="4.8" height="22" fill="#dcc19a"/>
        <path d="M-3 -8H3 M-3 8H3" stroke="white" strokeWidth=".8"/>
        {showShots&&shots.map(({landing,runs},i)=>{
          // Keep sixes on the map and align the shot with the striker's crease.
          const {x,z}=landing
          const scale=Math.min(1,66/Math.hypot(x,z))
          return <line key={i} x1="0" y1="-8.15" x2={x*scale} y2={z*scale}
            stroke={runs>=4?'#c1fc49':'#98d9ff'} strokeWidth={runs>=4?1.8:1.2} strokeLinecap="round"/>
        })}
        <g fill="#ffc65c" stroke="#0a282c" strokeWidth="1">
          {stations.map(([x,,z],i)=><circle key={i} className="qc-plan-fielder" r="3.2" style={{transform:`translate(${x}px,${-z}px)`}}/>)}
          <circle cx="-1" cy="10" r="3.2"/>
        </g>
        <circle cy="-8.15" r="2.6" fill="white" stroke="#0a282c"/>
      </svg>
      {!!shots.length&&<button aria-pressed={showShots} onClick={()=>setShowShots(!showShots)}
        aria-label="Show striker’s recent scoring shots">{showShots?'Hide':'Show'} {shots.length} shot{shots.length===1?'':'s'}</button>}
    </div>
    <div>
      <h3>{labels.field}</h3>
      <span>{deep} outside the circle · Max {preset.outsideLimit}</span>
      {frame.freeHit&&<span role="status">{preset.field} stays for the free hit.{game.captaincy?.side!==frame.side&&' Choose the field for after it.'}</span>}
      {children}
    </div>
  </div>
}

function Forecast({game}: {game: Game}) {
  const odds = new Map(chances(game))
  const forecast = [
    ['Boundary',odds.get('4')!+odds.get('6')!],
    ['Single',odds.get('1')!],
    ['Wicket',odds.get('W')!],
    ['Wide',odds.get('WD')!],
  ] as const
  return <div className="qc-plan-odds" aria-live="polite" aria-atomic="true">
    <h3>Estimated chances for this matchup</h3>
    <dl>{forecast.map(([kind,p])=><div key={kind}><dt>{kind}</dt><dd>{(100*p).toFixed(1)}%</dd></div>)}</dl>
  </div>
}

export function Captain({game,change,locked,liveBall,pauseOvers,setPauseOvers}: Props) {
  const frame = current(game)
  const human = game.captaincy?.side
  const batting = !human || human===frame.side
  const bowling = !human || human!==frame.side
  const available = locked||!bowling?[]:options(game)
  const over = Math.floor(frame.balls/6)+1
  const balls = remaining(game)
  const bowler = nextBowler(game)
  const batter = frame.batting[frame.striker]
  function buttons(key:keyof Tactics) {
    return <div className="qc-options" role="group" aria-label={labels[key]}>
      {tacticChoices[key].map(value=><button key={value} aria-pressed={game.tactics[key]===value}
        onClick={()=>change({...game,tactics:{...game.tactics,[key]:value}})}>{value}</button>)}
    </div>
  }
  return <div className="qc-captain qc-plan">
    <div className="qc-plan-title">
      <strong>Over {over} / {game.setup.total_overs} · {phaseOf(game)}</strong>
      <span>{frame.score}/{frame.wickets}</span>
    </div>
    <div className="qc-plan-pressure">
      {frame.freeHit&&<b>Free hit · </b>}
      {frame.target?`Need ${frame.target-frame.score} off ${balls}`:`${10-frame.wickets} wicket${frame.wickets===9?'':'s'} left · ${balls} ball${balls===1?'':'s'}`}
    </div>

    {!locked && game.innings.length===1 && !frame.events.length && !game.showcase
      ? <Captaincy a={game.setup.team_a_name} b={game.setup.team_b_name} value={game.captaincy}
          onChange={choice=>change(setCaptaincy(game,choice))}/>
      : game.captaincy&&<p className="qc-plan-owner">You captain {nameOf(game.setup,game.captaincy.side)} · Computer {game.captaincy.difficulty}</p>}
    {bowling?<><div className="qc-plan-row">
      <h3><label htmlFor="qc-bowler">Bowler</label></h3>
      <span>{liveBall?'Changes apply after this ball':locked?'Replay in progress':available.length?'Choose before the over':'Set for this over'}</span>
    </div>
    <select id="qc-bowler" value={bowler.id} disabled={!available.length} onChange={e=>change(setBowler(game,e.target.value))}>
      {(available.length?available:[bowler]).map(player=>{
        const fig=frame.bowling.find(row=>row.name===player.name)
        return <option key={player.id} value={player.id}>
          {player.name} · {player.bowl_type||'Medium'}{fig?` · ${fig.wickets}/${fig.runs} (${fig.overs})`:''}
        </option>
      })}
    </select>
    <FieldPreview game={game}>{buttons('field')}</FieldPreview>
    <h3>{labels.length}</h3>
    {buttons('length')}
    </>:<FieldPreview game={game}>
      <span>Computer bowling · {bowler.name}</span>
      <strong>{fieldFor(game).field} · {game.tactics.length}</strong>
    </FieldPreview>}
    {batting?<><div className="qc-plan-row">
      <h3>{labels.intent}</h3>
      <span>{batter.name} {batter.runs} ({batter.balls})</span>
    </div>
    {buttons('intent')}
    </>:<div className="qc-plan-row">
      <h3>Computer batting</h3><span>{batter.name} · {game.tactics.intent}</span>
    </div>}
    <Forecast game={game}/>
    {game.setup.total_overs>1&&<label className="qc-plan-pause">
      <input type="checkbox" checked={pauseOvers} onChange={e=>setPauseOvers(e.target.checked)}/>
      {bowling?'Pause after each over to choose a bowler':'Pause after each over'}
    </label>}
  </div>
}
