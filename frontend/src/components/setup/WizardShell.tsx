'use client'
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { ArrowLeft, ArrowRight, Check, LoaderCircle } from 'lucide-react'
import { useSetupStore, useSetupUnsaved } from '@/lib/store'
import { Brand } from '@/components/arena/Brand'
import { availableStage, recoverAllocations, stages } from './plan'

export function SetupGate({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const path = usePathname()
  const index = stages.findIndex(([, href]) => href === path)
  const allowed = useSetupStore(({ setup }) => recoverAllocations(setup) === setup ? availableStage(setup) : -1)
  useEffect(() => {
    // Read again after session hydration to avoid redirecting a restored draft.
    const draft = useSetupStore.getState().setup
    const setup = recoverAllocations(draft)
    if (setup !== draft) useSetupStore.setState({ setup })
    const latest = availableStage(setup)
    if (index > latest) router.replace(stages[latest][1])
  }, [index, allowed, router])
  return index > allowed ? <p className="setup-wrap py-12" role="status">Checking your match…</p> : children
}

export function WizardHeader({ title, subtitle, stepIndex }: { title: string; subtitle: string; stepIndex: number }) {
  const router = useRouter()
  const allowed = useSetupStore(s => availableStage(s.setup))
  const unsaved = useSetupUnsaved()
  return <>
    <div className="setup-bar"><div className="setup-wrap"><Brand /></div></div>
    <header className="setup-wrap setup-heading">
      <nav aria-label="Match setup">
        {stages.map(([label, href], i) =>
          <button key={href} aria-label={label} aria-current={i === stepIndex ? 'step' : undefined}
            disabled={i > allowed || i === stepIndex || i === 7}
            onClick={() => router.push(href)}>
            <span>{i < allowed && i !== stepIndex && i < 6 ? <Check size={15} /> : i + 1}</span>
            <b>{label}</b>
          </button>)}
      </nav>
      {unsaved && <p className="setup-unsaved" role="status">Your browser couldn’t save this draft. You can keep playing, but a refresh may lose your changes.</p>}
      <p className="qc-kicker"><i className="qc-stripes" /> Match setup · {stepIndex + 1} of {stages.length}</p>
      <h1>{title}</h1>
      <p>{subtitle}</p>
    </header>
  </>
}

export function WizardFooter({
  backHref, nextHref, onNext, nextDisabled, nextLabel,
}: {
  backHref?: string
  nextHref: string
  onNext?: () => void
  nextDisabled?: boolean
  nextLabel: string
}) {
  const router = useRouter()
  const [navigating, setNavigating] = useState(false)
  function goNext() {
    if (navigating || nextDisabled) return
    onNext?.()
    setNavigating(true)
    router.push(nextHref)
  }
  return <div className="setup-controls">
    {backHref && <button onClick={() => router.push(backHref)} className="qc-ghost" disabled={navigating}>
      <ArrowLeft size={17} /> Back
    </button>}
    <button onClick={goNext} disabled={nextDisabled || navigating} className="qc-action">
      {nextLabel}{navigating ? <LoaderCircle className="animate-spin" size={17} /> : <ArrowRight size={17} />}
    </button>
  </div>
}
