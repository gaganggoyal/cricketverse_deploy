'use client'
import { useSetupStore } from '@/lib/store'
import { WizardHeader, WizardFooter } from '@/components/setup/WizardShell'
import { TeamShirt } from '@/components/setup/TeamShirt'
import { matchKits } from '@/game/kits'
import { teamRoles, type TeamRoles } from '@/game/roles'

const fields = [
  ['captain', 'Captain'],
  ['viceCaptain', 'Vice-captain'],
  ['keeper', 'Wicketkeeper'],
] as const

export default function CaptainPage() {
  const { setup, setRoles } = useSetupStore()
  const kits = matchKits(setup)
  function confirm() {
    setRoles('A', teamRoles(setup, 'A'))
    setRoles('B', teamRoles(setup, 'B'))
  }

  return <>
    <WizardHeader stepIndex={2} title="Choose team roles"
      subtitle="Keep the suggested picks or change them. The wicketkeeper can lead the side and sits out the bowling rotation." />
    <div className="setup-wrap setup-content setup-grid">
      {(['A', 'B'] as const).map(side => {
        const home = side === 'A'
        const name = home ? setup.team_a_name : setup.team_b_name
        const xi = (home ? setup.team_a : setup.team_b)!
        const roles = teamRoles(setup, side)
        const plan = home ? setup.bowling_plan_a : setup.bowling_plan_b
        const overs = plan?.find(x => x.player_id === roles.keeper.id)?.overs

        function pick(role: keyof TeamRoles, id: string) {
          const player = xi.find(p => p.id === id)
          if (!player || (role === 'viceCaptain' && player === roles.captain)) return
          const next = { ...roles, [role]: player }
          if (role === 'captain' && player === roles.viceCaptain) next.viceCaptain = roles.captain
          setRoles(side, next)
        }

        return <section key={side} className="setup-card setup-roles">
          <div className="setup-kit">
            <TeamShirt colour={kits[side]} />
            <h2>{name}</h2>
          </div>
          {fields.map(([role, label]) => <label key={role} className="setup-label">{label}
            <select id={role + '-' + side} aria-label={label + ' for ' + name} value={roles[role].id}
              onChange={e => pick(role, e.target.value)}>
              {xi.map(p => <option key={p.id} value={p.id} disabled={role === 'viceCaptain' && p === roles.captain}>
                {p.name} · {p.role}
              </option>)}
            </select>
          </label>)}
          <p className="setup-hint" role="status">
            {overs ? 'Reassign ' + overs + (overs === 1 ? ' over' : ' overs') + ' from ' + roles.keeper.name + ' on the Overs screen.'
              : roles.keeper.role !== 'WK-Batter' ? roles.keeper.name + ' will keep wicket as a non-specialist.'
              : roles.captain.name + ' represents the team at the toss.'}
          </p>
        </section>
      })}
    </div>
    <WizardFooter backHref="/setup/teams" nextHref="/setup/batting-order" onNext={confirm} nextLabel="Batting order" />
  </>
}
