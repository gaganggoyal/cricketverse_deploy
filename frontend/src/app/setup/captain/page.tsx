'use client'
import { Check } from 'lucide-react'
import { useSetupStore } from '@/lib/store'
import { WizardHeader, WizardFooter } from '@/components/setup/WizardShell'
import { availableStage } from '@/components/setup/plan'

export default function CaptainPage() {
  const { setup, setCaptainA, setCaptainB } = useSetupStore()
  return <>
    <WizardHeader stepIndex={2} title="Select captains" subtitle="Pick one player from each side to represent the team at the toss." />
    <div className="setup-wrap setup-content setup-grid">
      {(['a', 'b'] as const).map(side => {
        const home = side === 'a'
        const captain = home ? setup.captain_a : setup.captain_b
        const onPick = home ? setCaptainA : setCaptainB
        return <section key={side} className="setup-card">
          <h2>{home ? setup.team_a_name : setup.team_b_name}</h2>
          <div className="setup-captains">
            {(home ? setup.team_a : setup.team_b)?.map(p => <button key={p.id}
              aria-pressed={captain?.id === p.id} onClick={() => onPick(p)}>
              <span>{p.flag_emoji}</span>
              <div>{p.name}<small>{p.role}</small></div>
              {captain?.id === p.id && <Check size={18} />}
            </button>)}
          </div>
        </section>
      })}
    </div>
    <WizardFooter backHref="/setup/teams" nextHref="/setup/batting-order" nextDisabled={availableStage(setup) < 3} nextLabel="Batting order" />
  </>
}
