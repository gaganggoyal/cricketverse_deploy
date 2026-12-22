'use client'
import { useEffect, useState } from 'react'
import { Cloud, CloudDrizzle, MapPin, Moon, Sun, Sunrise, Sunset } from 'lucide-react'
import { useSetupStore } from '@/lib/store'
import { formats } from '@/game/engine'
import type { Format, PitchType, Stadium, TimeOfPlay } from '@/types'
import { getStadiums } from '@/lib/api'
import { FALLBACK_STADIUMS } from '@/data/stadiums'
import { WizardHeader, WizardFooter } from '@/components/setup/WizardShell'
import { pitchNames, timeNames } from '@/components/setup/plan'

const surfaces: Record<PitchType, string> = {
  flat: 'True bounce and good value for shots.',
  spin: 'Grip and turn reward slow bowling.',
  seam: 'The ball moves off the surface.',
  dusty: 'Sharp turn makes boundaries harder to find.',
  damp: 'The new ball is a threat. Protect your openers.',
  bouncy: 'Extra carry rewards fast bowling and attacking shots.',
  neutral: 'An even contest between bat and ball.',
}
const conditions = {
  morning: [Sunrise, 'Early swing'], afternoon: [Sun, 'Even conditions'],
  evening: [Sunset, 'Day into night'], night: [Moon, 'Fast scoring'],
  overcast: [Cloud, 'More swing'], drizzle: [CloudDrizzle, 'Tricky batting'],
} as const

export default function SetupPage() {
  const { setup, setFormat, setStadium, setPitch, setTimeOfPlay } = useSetupStore()
  const [venues, setVenues] = useState<Stadium[]>(FALLBACK_STADIUMS)
  const stadium = setup.stadium ?? FALLBACK_STADIUMS[4]
  const format = setup.format ?? 'T20'
  const pitch = setup.pitch ?? stadium.pitch_bias
  const time = setup.time_of_play ?? 'evening'

  useEffect(() => {
    let active = true
    getStadiums().then(data => {
      if (active && Array.isArray(data) && data.length) setVenues(data)
    }).catch(() => { /* The bundled venues are ready even while offline. */ })
    return () => { active = false }
  }, [])

  // Keep the draft's venue if it came from the bundled list while offline.
  const list = venues.some(s => s.id === stadium.id) ? venues : [stadium, ...venues.filter(s => s.name !== stadium.name)]
  function confirm() {
    setFormat(format, formats[format])
    setStadium(stadium)
    setPitch(pitch)
    setTimeOfPlay(time)
  }
  return <>
    <WizardHeader stepIndex={0} title="Set up your match" subtitle="Choose the format, ground and playing conditions for both innings." />
    <div className="setup-wrap setup-content setup-grid">
      <div className="setup-stack">
        <section className="setup-card">
          <h2>Format</h2>
          <div className="setup-formats">
            {(Object.keys(formats) as Format[]).map(key => <button key={key} aria-pressed={format === key}
              onClick={() => setFormat(key, formats[key])}>
              <strong>{key}</strong><small>{formats[key]} overs</small>
            </button>)}
          </div>
        </section>
        <section className="setup-card">
          <h2><label htmlFor="setup-ground">Venue</label></h2>
          <select id="setup-ground" value={stadium.id} onChange={e => {
            const ground = list.find(s => String(s.id) === e.target.value)
            if (!ground) return
            setStadium(ground)
            setPitch(ground.pitch_bias in pitchNames ? ground.pitch_bias : 'neutral')
          }}>
            {list.map(s => <option key={s.id} value={s.id}>{s.name} · {s.city}</option>)}
          </select>
          <div className="setup-ground">
            <p><MapPin size={16} /> {stadium.city}, {stadium.country}</p>
            <strong>{stadium.name}</strong>
            <p>{stadium.capacity ? stadium.capacity.toLocaleString('en-IN') + ' seats · ' : ''}{pitchNames[stadium.pitch_bias]} pitch</p>
          </div>
          <p className="setup-hint">Selecting a ground sets its usual pitch. You can override it below.</p>
        </section>
      </div>
      <div className="setup-stack">
        <section className="setup-card">
          <h2><label htmlFor="setup-pitch">Pitch</label></h2>
          <select id="setup-pitch" value={pitch} onChange={e => setPitch(e.target.value)}>
            {(Object.keys(pitchNames) as PitchType[]).map(key => <option key={key} value={key}>{pitchNames[key]}</option>)}
          </select>
          <p className="setup-hint" aria-live="polite">{surfaces[pitch]}</p>
        </section>
        <section className="setup-card">
          <h2>Time & weather</h2>
          <div className="setup-weather">
            {(Object.keys(conditions) as TimeOfPlay[]).map(key => {
              const [Icon, description] = conditions[key]
              return <button key={key} aria-pressed={time === key} onClick={() => setTimeOfPlay(key)}>
                <Icon size={20} />{timeNames[key]}<small>{description}</small>
              </button>
            })}
          </div>
          {Boolean(stadium.dew_factor) && (time === 'night' || time === 'evening') &&
            <p className="setup-hint">Dew gives the chasing side a scoring advantage here.</p>}
        </section>
      </div>
    </div>
    <WizardFooter onNext={confirm} nextHref="/setup/teams" nextLabel="Build teams" />
  </>
}
