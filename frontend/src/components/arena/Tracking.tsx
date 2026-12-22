import { useState } from 'react'
import type { Delivery } from '@/game/engine'
import { deliveryPhysics, deliveryTrace, trajectory } from '@/game/flight'

const along=(z:number)=>14+(z+8.1)*15.7
const above=(height:number)=>85-height*28
const across=(x:number)=>143+x*26

// Both views sample the trajectory used by the 3D renderer. The axes
// deliberately use different scales so small deviations remain legible.
export function Tracking({shots,locked,watch}:{shots:Delivery[];locked:boolean;watch:(e:Delivery)=>void}) {
  const [index,choose]=useState(-1)
  const e=shots[index]??shots.at(-1)
  if(!e)return <p>No balls in this selection yet.</p>
  const {landAt,time,height}=deliveryPhysics(e)
  const [x,y,z]=trajectory(e,landAt)
  const trace=deliveryTrace(e)
  return <section className="qc-tracking" aria-label="Ball tracking">
    <h3>Ball tracking</h3>
    <select aria-label="Track a delivery" value={index} onChange={event=>choose(Number(event.target.value))}>
      <option value={-1}>Latest · {shots.at(-1)!.label} · {shots.at(-1)!.delivery_type}</option>
      {shots.map((ball,i)=><option value={i} key={i}>{ball.label} · {ball.delivery_type} · {ball.outcome}</option>)}
    </select>
    <div className="qc-stat"><b>{e.bowler}</b><span>{e.speed_kmh} km/h</span></div>
    <svg viewBox="0 0 310 192" role="img" aria-label={`Side and overhead views of ${e.delivery_type}, pitching ${(10.06-z).toFixed(1)} metres from the stumps`}>
      <g fill="#aabed9" fontSize="10"><text x="12" y="14">Side view</text><text x="12" y="110">Overhead</text></g>
      <rect x="9" y="85" width="294" height="5" fill="#b69b70" rx="2"/>
      <rect x="9" y="115" width="294" height="56" fill="#544533" rx="3"/>
      <path d="M280 115V171 M294 115V171 M9 143H303" stroke="#e7d6b9" strokeDasharray="2 3" opacity=".68"/>
      <path d="M298 85V64 M295 140V146" stroke="white" strokeWidth="2"/>
      <g stroke="#c1fc49" fill="none" strokeWidth="2.25" strokeLinecap="round">
        <polyline points={trace.map(([,py,pz])=>along(pz)+','+above(py)).join(' ')}/>
        <polyline points={trace.map(([px,,pz])=>along(pz)+','+across(px)).join(' ')}/>
      </g>
      <g fill="#fff" stroke="#17243a" strokeWidth="1">
        <circle cx={along(z)} cy={above(y)} r="4"/>
        <circle cx={along(z)} cy={across(x)} r="4"/>
      </g>
      <text x="12" y="187" fontSize="10" fill="#aabed9">Simulated path · White dots mark the bounce</text>
    </svg>
    <div className="qc-metrics">
      <span>To stumps<b>{(10.06-z).toFixed(1)} m</b></span>
      <span>Flight<b>{Math.round(time*1000)} ms</b></span>
      <span>At batter<b>{Math.round(height*100)} cm</b></span>
    </div>
    <button disabled={locked} className="qc-ghost" onClick={()=>watch(e)}>Replay ball {e.label}</button>
  </section>
}
