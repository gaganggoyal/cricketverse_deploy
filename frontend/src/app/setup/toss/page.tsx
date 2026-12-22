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

  useEffect(() => {
    clearToss()
    return () => clearTimeout(timer.current)
  }, [clearToss])

  const a = setup.team_a_name, b = setup.team_b_name
  const dew = setup.stadium?.dew_factor && (setup.time_of_play === 'evening' || setup.time_of_play === 'night')
  const swing = setup.time_of_play === 'overcast' || setup.time_of_play === 'morning' || setup.time_of_play === 'drizzle'

  function flip(choice: Face) {
    if (call) return
    setCall(choice)
    const result: Face = Math.random() < .5 ? 'Heads' : 'Tails'
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    timer.current = setTimeout(() => {
      if (result !== choice) setToss('B', dew || swing || Math.random() < .5 ? 'bowl' : 'bat')
      setFace(result)
    }, reduced ? 0 : 1100)
  }

  function start() {
    if (launching || !face || !setup.toss_winner || !setup.toss_decision) return
    setLaunching(true)
    try {
      router.push(launch({...fillLineups(setup), toss_winner: setup.toss_winner, toss_decision: setup.toss_decision}))
    } catch (e) {
      setLaunching(false)
      setError(e instanceof Error ? e.message : 'Check the match setup.')
    }
  }

  const won = face === call
  const decision = setup.toss_decision
  const batting = (decision === 'bat') === won ? a : b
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
        <div className={'setup-coin' + (call && !face ? ' flipping' : '')} aria-hidden>{face ?? 'QC'}</div>
        <div role="status">
          {!call && <h2>Call for {a}</h2>}
          {call && !face && <h2>You called {call.toLowerCase()}…</h2>}
          {face && <>
            <h2>{won ? a : b} won the toss</h2>
            <p className="setup-hint">{decision ? (won ? 'You' : b) + ' chose to ' + decision + ' first.' :
              dew ? 'Dew could make the chase easier.' : swing ? 'Early swing could reward bowling first.' :
              'Set the target or back your batters to chase.'}</p>
          </>}
        </div>
        {!call && <div className="setup-choices">
          <button className="qc-action" onClick={() => flip('Heads')}>Heads</button>
          <button className="qc-action" onClick={() => flip('Tails')}>Tails</button>
        </div>}
        {face && won && !decision && <div className="setup-choices">
          <button className="qc-action" onClick={() => setToss('A','bat')}>Bat first</button>
          <button className="qc-action" onClick={() => setToss('A','bowl')}>Bowl first</button>
        </div>}
        {face && decision && <>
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
