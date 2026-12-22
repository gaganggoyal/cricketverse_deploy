'use client'
import { useEffect } from 'react'
import { Minus, Plus } from 'lucide-react'
import { useSetupStore } from '@/lib/store'
import { WizardHeader, WizardFooter } from '@/components/setup/WizardShell'
import { availableStage } from '@/components/setup/plan'
import { autoAssignOvers } from '@/lib/localSim'
import { teamRoles } from '@/game/roles'
import { MAX_OVERS_PER_BOWLER } from '@/types'

export default function BowlingOversPage() {
  const { setup, setBowlingPlanA, setBowlingPlanB } = useSetupStore()
  const cap = MAX_OVERS_PER_BOWLER[setup.format!]
  const total = setup.total_overs!

  useEffect(() => {
    // Fill once on entry. Emptying a plan manually must leave it editable.
    const { setup: draft, setRoles } = useSetupStore.getState()
    for (const side of ['A', 'B'] as const) {
      const home = side === 'A'
      const roles = teamRoles(draft, side)
      if (!(home ? draft.keeper_a : draft.keeper_b)) setRoles(side, roles)
      const { keeper } = roles
      const team = (home ? draft.team_a : draft.team_b)!
      const plan = home ? draft.bowling_plan_a : draft.bowling_plan_b
      const assign = home ? setBowlingPlanA : setBowlingPlanB
      if (!plan?.length) assign(autoAssignOvers(team.filter(p => p !== keeper), cap, total))
      // Editing roles can move a bowler behind the stumps. Keep the other
      // allocations so the user only needs to reassign that player's overs.
      else if (plan.some(x => x.player_id === keeper.id)) assign(plan.filter(x => x.player_id !== keeper.id))
    }
  }, [cap, total, setBowlingPlanA, setBowlingPlanB])

  return <>
    <WizardHeader stepIndex={4} title="Allocate overs"
      subtitle={'Assign ' + total + ' overs per side, up to ' + cap + ' per bowler. Remove an over to reassign it.'} />
    <div className="setup-wrap setup-content setup-grid">
      {(['a', 'b'] as const).map(side => {
        const home = side === 'a'
        const plan = (home ? setup.bowling_plan_a : setup.bowling_plan_b) ?? []
        const team = home ? setup.team_a! : setup.team_b!
        const keeper = teamRoles(setup, home ? 'A' : 'B').keeper
        const assign = home ? setBowlingPlanA : setBowlingPlanB
        const remaining = total - plan.reduce((sum, p) => sum + p.overs, 0)
        function adjust(id: string, delta: number) {
          const current = plan.find(x => x.player_id === id)?.overs ?? 0
          const overs = current + delta
          if (overs < 0 || overs > cap || delta > remaining) return
          const changed = current ? plan.map(x => x.player_id === id ? {player_id: id, overs} : x)
            : [...plan, {player_id: id, overs}]
          assign(changed.filter(x => x.overs))
        }
        return <section key={side} className="setup-card">
          <h2>{home ? setup.team_a_name : setup.team_b_name}</h2>
          <div className="setup-roster">
            <strong role="status">{remaining ? remaining + ' remaining' : 'All overs assigned'}</strong>
            <button onClick={() => assign(autoAssignOvers(team.filter(p => p !== keeper), cap, total))}>Auto-assign</button>
          </div>
          <ol className="setup-list">
            {team.map(p => {
              if (p === keeper) return <li key={p.id}>
                <div>{p.name}<small>Wicketkeeper</small></div>
                <span>WK</span>
              </li>
              const overs = plan.find(x => x.player_id === p.id)?.overs ?? 0
              return <li key={p.id}>
                <div>{p.name}<small>{p.role}{p.bowl_type && ' · ' + p.bowl_type}</small></div>
                <button aria-label={'Remove over from ' + p.name} disabled={!overs}
                  onClick={() => adjust(p.id, -1)}><Minus size={17} /></button>
                <span>{overs}</span>
                <button aria-label={'Add over to ' + p.name} disabled={overs >= cap || remaining <= 0}
                  onClick={() => adjust(p.id, 1)}><Plus size={17} /></button>
              </li>
            })}
          </ol>
        </section>
      })}
    </div>
    <WizardFooter backHref="/setup/batting-order" nextHref="/setup/bowling-order"
      nextDisabled={availableStage(setup) < 5} nextLabel="Bowling order" />
  </>
}
