'use client'
import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { launch } from '@/game/save'
import { useSetupStore } from '@/lib/store'
import { WizardHeader } from '@/components/setup/WizardShell'
import { fillLineups, pitchNames, timeNames } from '@/components/setup/plan'

type Face = 'Heads' | 'Tails'

export default function TossPage() {
  const router = useRouter()
  const { setup, setToss, clearToss } = useSetupStore()
  const [call, setCall] = useState<Face>()
  const [face, setFace] = useState<Face>()
  const [launching, setLaunching] = useState(false)
  const [error, setError] = useState('')
  const timer = useRef<ReturnType<typeof setTimeout>>()

  useEffect(() => () => clearTimeout(timer.current), [])

  const a = setup.team_a_name, b = setup.team_b_name
  const dew = setup.stadium?.dew_factor && (setup.time_of_play === 'evening' || setup.time_of_play === 'night')
  const swing = setup.time_of_play === 'overcast' || setup.time_of_play === 'morning' || setup.time_of_play === 'drizzle'
  const decision = setup.toss_decision === 'bat' || setup.toss_decision === 'bowl' ? setup.toss_decision : null
  const won = setup.toss_winner === 'A'
  const hasResult = won || (setup.toss_winner === 'B' && !!decision)
  const flipping = call && !face
  const resolved = hasResult && !flipping
  const batting = (decision === 'bat') === won ? a : b

  function flip(choice: Face) {
    if (call || hasResult) return
    setCall(choice)
    const result: Face = Math.random() < .5 ? 'Heads' : 'Tails'
    // Record the result before the animation. A refresh or a trip back to
    // review should resume the same toss, even while awaiting our decision.
    if (result === choice) useSetupStore.setState({setup: {...setup, toss_winner: 'A', toss_decision: null}})
    else setToss('B', dew || swing || Math.random() < .5 ? 'bowl' : 'bat')
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    timer.current = setTimeout(() => setFace(result), reduced ? 0 : 1100)
  }

  function start() {
    if (launching || !resolved || !decision) return
    setLaunching(true)
    try {
      router.push(launch(fillLineups(setup)))
      clearToss()
    } catch (e) {
      setLaunching(false)
      setError(e instanceof Error ? e.message : 'Check the match setup.')
    }
  }

  return <>
    <WizardHeader stepIndex={7} title="The toss"
      subtitle={[setup.format, setup.stadium?.name, pitchNames[setup.pitch!] + ' pitch', timeNames[setup.time_of_play!]].join(' · ')} />
    <div className="setup-wrap setup-content">
      <section className="setup-card setup-toss">
        <div className="setup-pair">
          <div>{a}<small>{setup.captain_a?.name} · C</small></div>
          <span>vs</span>
          <div>{b}<small>{setup.captain_b?.name} · C</small></div>
        </div>
        <div className={'setup-coin' + (flipping ? ' flipping' : '')} aria-hidden>{face ?? 'QC'}</div>
        <div role="status">
          {launching && <h2>Preparing match…</h2>}
          {!launching && !hasResult && <h2>Call for {a}</h2>}
          {flipping && <h2>You called {call.toLowerCase()}…</h2>}
          {resolved && <>
            <h2>{won ? a : b} won the toss</h2>
            <p className="setup-hint">{decision ? (won ? 'You' : b) + ' chose to ' + decision + ' first.' :
              dew ? 'Dew could make the chase easier.' : swing ? 'Early swing could reward bowling first.' :
              'Set the target or back your batters to chase.'}</p>
          </>}
        </div>
        {!launching && !hasResult && <div className="setup-choices">
          <button className="qc-action" onClick={() => flip('Heads')}>Heads</button>
          <button className="qc-action" onClick={() => flip('Tails')}>Tails</button>
        </div>}
        {resolved && won && !decision && <div className="setup-choices">
          <button className="qc-action" onClick={() => setToss('A','bat')}>Bat first</button>
          <button className="qc-action" onClick={() => setToss('A','bowl')}>Bowl first</button>
        </div>}
        {resolved && decision && <>
          <p>{batting} bat first.</p>
          <button className="qc-action" disabled={launching} onClick={start}>
            {launching ? 'Preparing match…' : 'Start match'} <ArrowRight size={18} />
          </button>
        </>}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  </>
}
