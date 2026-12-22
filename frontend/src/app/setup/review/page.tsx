'use client'
import Link from 'next/link'
import { useSetupStore } from '@/lib/store'
import { WizardHeader, WizardFooter } from '@/components/setup/WizardShell'
import { fillLineups, pitchNames, timeNames } from '@/components/setup/plan'
import { createGame, current } from '@/game/engine'
import { TeamShirt } from '@/components/setup/TeamShirt'
import { matchKits } from '@/game/kits'
import { teamRoles } from '@/game/roles'

export default function ReviewPage() {
  const draft = useSetupStore(s => s.setup)
  const match = fillLineups(draft)
  const camera = match.opening_camera ?? 'TV'

  return <>
    <WizardHeader stepIndex={6} title="Review your match"
      subtitle="Check the opening pairs and inspect every scheduled over before the toss." />
    <div className="setup-wrap setup-content">
      <div className="setup-banner">
        <div><strong>{match.format} · {match.stadium?.name}</strong>
          <p>{match.total_overs} overs per side · {pitchNames[match.pitch]} pitch · {timeNames[match.time_of_play]}</p>
        </div>
        <div className="setup-presets">
          <Link href="/setup">Edit match</Link>
          <Link href="/setup/teams">Edit teams</Link>
        </div>
      </div>
      <section className="setup-card setup-watch">
        <div>
          <h2>Opening camera</h2>
          <div className="setup-switch" role="group" aria-label="Opening camera">
            {(['TV', 'Player', 'Field'] as const).map(key => <button key={key} aria-pressed={camera === key}
              onClick={() => useSetupStore.setState({setup: {...draft, opening_camera:key}})}>{key}</button>)}
          </div>
          <p className="setup-hint" aria-live="polite">{camera === 'Player' ? 'Close-ups of the run-up, stroke and reactions.' :
            camera === 'Field' ? 'Follow the ball and fielders from above in 2D.' : 'Broadcast angles with automatic replays at normal speed.'}</p>
        </div>
        <label><input type="checkbox" checked={!!match.pause_after_over}
          onChange={e => useSetupStore.setState({setup: {...draft, pause_after_over:e.target.checked}})} />
          <span>Pause after each over<small>Choose the next bowler and adjust tactics before play resumes.</small></span>
        </label>
      </section>
      <div className="setup-grid">
        {(['A','B'] as const).map(side => {
          const home = side === 'A'
          const { captain, viceCaptain, keeper } = teamRoles(match, side)
          const order = home ? match.batting_order_a : match.batting_order_b
          const plan = home ? match.bowling_plan_a : match.bowling_plan_b
          // Preview both attacks using the same legal spell rotation as the match.
          const { schedule } = current(createGame({...match, toss_winner: side, toss_decision: 'bowl'}, 'preview', 0))
          return <section key={side} className="setup-card">
            <div className="setup-kit">
              <TeamShirt colour={matchKits(match)[side]} />
              <div><h2>{home ? match.team_a_name : match.team_b_name}</h2>
                <p className="setup-hint">Captain · {captain.name}<br />
                  Vice-captain · {viceCaptain.name}<br />
                  Wicketkeeper · {keeper.name}</p></div>
            </div>
            <ol className="setup-list setup-xi">
              {order.map((p, n) => {
                const allocation = plan.find(x => x.player_id === p.id)
                return <li key={p.id}>
                  <span>{n + 1}</span>
                  <div>{p.name}
                    {p.id === captain.id && <b> (C)</b>}
                    {p.id === viceCaptain.id && <b> (VC)</b>}
                    {p.id === keeper.id && <b> (WK)</b>}
                  </div>
                  {allocation && <small>{allocation.overs} ov</small>}
                </li>
              })}
            </ol>
            <details>
              <summary>Bowling schedule · {schedule.length} overs</summary>
              <ol className="setup-list setup-xi">
                {schedule.map((id, n) => <li key={n}>
                  <span>{n + 1}</span>
                  <div>{order.find(p => p.id === id)?.name}</div>
                </li>)}
              </ol>
            </details>
          </section>
        })}
      </div>
      <nav className="setup-adjust" aria-label="Edit team plans">
        <span>Edit</span>
        <Link href="/setup/captain">Team roles</Link><Link href="/setup/batting-order">Batting order</Link>
        <Link href="/setup/bowling-overs">Overs</Link><Link href="/setup/bowling-order">Bowling order</Link>
      </nav>
    </div>
    <WizardFooter backHref="/setup/bowling-order" nextHref="/setup/toss"
      onNext={() => useSetupStore.setState({setup: match})} nextLabel="Go to toss" />
  </>
}
