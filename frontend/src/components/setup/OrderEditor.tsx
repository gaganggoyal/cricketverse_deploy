'use client'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { useSetupStore } from '@/lib/store'
import { move } from '@/lib/reorder'
import type { Player } from '@/types'
import { fillLineups } from './plan'
import { WizardHeader, WizardFooter } from './WizardShell'

export function OrderEditor({ bowling }: { bowling: boolean }) {
  const { setup, setBattingOrderA, setBattingOrderB, setBowlingOrderA, setBowlingOrderB } = useSetupStore()
  const filled = fillLineups(setup)

  // Persist untouched defaults too. Save only the screen being confirmed
  // so editing batting cannot overwrite an incomplete bowling allocation.
  function confirm() {
    if (bowling) {
      setBowlingOrderA(filled.bowling_order_a)
      setBowlingOrderB(filled.bowling_order_b)
    } else {
      setBattingOrderA(filled.batting_order_a)
      setBattingOrderB(filled.batting_order_b)
    }
  }

  return <>
    <WizardHeader stepIndex={bowling ? 5 : 3} title={bowling ? 'Bowling order' : 'Batting order'}
      subtitle={bowling ? 'Choose your opening bowler and the rotation. The simulator keeps spells apart.' :
        'Choose a position or use the arrows. The first two batters open the innings.'} />
    <div className="setup-wrap setup-content setup-grid">
      {(['a', 'b'] as const).map(side => {
        const home = side === 'a'
        const order = bowling
          ? (home ? filled.bowling_order_a : filled.bowling_order_b)
          : (home ? filled.batting_order_a : filled.batting_order_b)
        const change = bowling ? (home ? setBowlingOrderA : setBowlingOrderB) : (home ? setBattingOrderA : setBattingOrderB)
        const allocations = home ? filled.bowling_plan_a : filled.bowling_plan_b
        const overs = (p: Player) => allocations.find(x => x.player_id === p.id)?.overs
        return <section key={side} className="setup-card">
          <h2>{home ? filled.team_a_name : filled.team_b_name}</h2>
          <ol className="setup-list">
            {order.map((p, i) => <li key={p.id}>
              <select aria-label={p.name + ' position'} value={i}
                onChange={e => change(move(order, i, Number(e.target.value)))}>
                {order.map((_, n) => <option key={n} value={n}>{n + 1}</option>)}
              </select>
              <div>{p.name}
                <small>{bowling ? (p.bowl_type ?? p.role) + ' · ' + overs(p) + ' ov' :
                  p.role + (i < 2 ? ' · Opener' : '')}</small>
              </div>
              <button aria-label={'Move ' + p.name + ' up'} onClick={() => change(move(order, i, i - 1))}
                disabled={i === 0}><ChevronUp size={18} /></button>
              <button aria-label={'Move ' + p.name + ' down'} onClick={() => change(move(order, i, i + 1))}
                disabled={i === order.length - 1}><ChevronDown size={18} /></button>
            </li>)}
          </ol>
        </section>
      })}
    </div>
    <WizardFooter onNext={confirm} backHref={bowling ? '/setup/bowling-overs' : '/setup/captain'}
      nextHref={bowling ? '/setup/review' : '/setup/bowling-overs'} nextLabel={bowling ? 'Review match' : 'Allocate overs'} />
  </>
}
