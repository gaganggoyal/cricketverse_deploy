import { v4 as uuid } from 'uuid'
import { FRANCHISE_BY_ID } from '@/data/teams'
import { advance, createGame, formats, quickSetup, result, startChase, type Game } from './engine'
import type { Format } from '@/types'

type Stage = 'League'|'Group A'|'Group B'|'Quarter-final'|'Semi-final'|'Final'
type Score = { runs:number; wickets:number; balls:number }
export type Fixture = {id:string;a:string;b:string;stage:Stage;seed:number;score?:[Score,Score];winner?:string|null}
export type Cup = {name:string;format:Format;fixtures:Fixture[]}
const key='quickcric.cup.v1'
function fixture(a:string,b:string,stage:Stage):Fixture {
  return {a,b,id:uuid(),seed:Math.floor(Math.random()*4294967296),stage}
}
function league(teams:string[],stage:Stage) {
  return teams.flatMap((a,i)=>teams.slice(i+1).map(b=>fixture(a,b,stage)))
}
export function newCup(name:string,format:Format,mode:string,teams:string[]):Cup {
  const fixtures=mode==='League'?league(teams,'League'):mode==='Groups'?
    [...league(teams.slice(0,4),'Group A'),...league(teams.slice(4),'Group B')]:
    teams.filter((_,i)=>i%2===0).map((a,i)=>fixture(a,teams[i*2+1],teams.length===4?'Semi-final':'Quarter-final'))
  return {name,format,fixtures}
}
export function standings(cup:Cup,stage:Stage) {
  const matches=cup.fixtures.filter(f=>f.stage===stage)
  return Array.from(new Set(matches.flatMap(f=>[f.a,f.b]))).map(id=>{
    let runs=0,balls=0,against=0,bowled=0,points=0,played=0
    for(const m of matches){
      if(!m.score||(m.a!==id&&m.b!==id))continue
      const us=m.score[Number(m.a!==id)],them=m.score[Number(m.a===id)]
      played++
      runs+=us.runs
      balls+=us.balls
      against+=them.runs
      bowled+=them.balls
      points+=m.winner===id?2:m.winner?0:1
    }
    return {id,played,points,rate:6*(runs/Math.max(1,balls)-against/Math.max(1,bowled))}
  }).sort((a,b)=>b.points-a.points||b.rate-a.rate)
}
export function gameFor(cup:Cup,f:Fixture) {
  return createGame(quickSetup(f.a,f.b,cup.format,f.seed%6),f.id,f.seed,'tournament')
}

export function record(cup:Cup,g:Game):Cup {
  const r=result(g), match=cup.fixtures.find(f=>f.id===g.id)
  if(!r||!match||match.score)return cup
  const fixtures=cup.fixtures.slice()
  const score=g.innings.map(f=>({runs:f.score,wickets:f.wickets,balls:f.wickets===10?g.setup.total_overs*6:f.balls})) as [Score,Score]
  const winner=r.side==='A'?match.a:r.side==='B'?match.b:null
  fixtures[fixtures.indexOf(match)]={...match,score,winner}
  const stage=match.stage
  if(!winner&&!['League','Group A','Group B'].includes(stage))fixtures.push(fixture(match.b,match.a,stage))
  const next={...cup,fixtures}
  if(fixtures.some(f=>!f.score)||stage==='Final')return next
  if(stage==='League'){
    const [a,b]=standings(next,stage)
    fixtures.push(fixture(a.id,b.id,'Final'))
  } else if(stage.startsWith('Group')){
    const a=standings(next,'Group A'),b=standings(next,'Group B')
    fixtures.push(fixture(a[0].id,b[1].id,'Semi-final'),fixture(b[0].id,a[1].id,'Semi-final'))
  } else {
    const w=fixtures.filter(f=>f.stage===stage&&f.winner).map(f=>f.winner!)
    for(let i=0;i<w.length;i+=2)fixtures.push(fixture(w[i],w[i+1],w.length===2?'Final':'Semi-final'))
  }
  return next
}
export function finishFixture(cup:Cup,g:Game,save?:(end:Game)=>void) {
  const interval=advance(g,'innings')
  const end=advance(startChase(interval),'innings')
  save?.(end)
  return record(cup,end)
}
// A broken fixture can prevent both the tournament and unrelated saved
// matches from opening. Inspect the whole bracket without rewriting it.
function validCup(cup: Cup) {
  if (!cup || typeof cup.name !== 'string' || typeof cup.format !== 'string'
    || !Object.hasOwn(formats, cup.format) || !Array.isArray(cup.fixtures) || !cup.fixtures.length) return false
  const ids = new Set<string>()
  const stages: Stage[] = ['League', 'Group A', 'Group B', 'Quarter-final', 'Semi-final', 'Final']
  const count = (n: number) => Number.isSafeInteger(n) && n >= 0
  const validScore = (s: Score) => s && count(s.runs) && count(s.wickets) && s.wickets <= 10
    && count(s.balls) && s.balls <= formats[cup.format] * 6
  for (const f of cup.fixtures) {
    if (!f || typeof f.id !== 'string' || !/^[A-Za-z0-9_-]+$/.test(f.id) || ids.has(f.id)
      || !stages.includes(f.stage) || !count(f.seed) || f.seed >= 4294967296
      || f.a === f.b || ![f.a, f.b].every(id => typeof id === 'string' && Object.hasOwn(FRANCHISE_BY_ID, id))
      || FRANCHISE_BY_ID[f.a].league !== FRANCHISE_BY_ID[f.b].league) return false
    ids.add(f.id)
    if (f.score == null) {
      if (f.winner != null) return false
      continue
    }
    if (!Array.isArray(f.score) || f.score.length !== 2 || !f.score.every(validScore)) return false
    const margin = f.score[0].runs - f.score[1].runs
    if (f.winner !== (margin > 0 ? f.a : margin < 0 ? f.b : null)) return false
  }
  // Both group tables must be available before record() seeds the semis.
  const has = (stage: Stage) => cup.fixtures.some(f => f.stage === stage)
  if (has('Group A') !== has('Group B')) return false
  // A tied knockout adds a replay. Only decisive and pending matches
  // count towards the number of places in the next round.
  const roundSize = (stage: Stage) => cup.fixtures.filter(f => f.stage === stage && (!f.score || f.winner)).length
  return (!has('Quarter-final') || roundSize('Quarter-final') === 4)
    && (!has('Semi-final') || roundSize('Semi-final') === 2)
    && (!has('Final') || roundSize('Final') === 1)
}
export function loadCup():Cup|null {
  try {
    const cup = JSON.parse(localStorage.getItem(key) ?? 'null')
    return validCup(cup) ? cup : null
  } catch { return null }
}
export function storeCup(c:Cup) {
  try {localStorage.setItem(key,JSON.stringify(c));return true}catch{return false}
}
