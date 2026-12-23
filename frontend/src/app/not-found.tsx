import Link from 'next/link'
import { Brand } from '@/components/arena/Brand'

export default function NotFound() {
  return (
    <div className="qc">
      <header className="qc-header">
        <div className="qc-wrap"><Brand /></div>
      </header>
      <main className="mx-auto max-w-lg px-5 py-12 text-center">
        <p className="qc-kicker justify-center text-[var(--lime)]">Error 404</p>
        <h1 className="mt-4 text-5xl">Page not found</h1>
        <p className="mt-4 leading-relaxed text-[var(--muted)]">
          Check the address or return to QuickCric to start a match or reopen a saved scorecard.
        </p>
        <div className="qc-buttons flex-wrap justify-center">
          <Link className="qc-action" href="/">Play QuickCric</Link>
          <Link className="qc-ghost" href="/matches">My matches</Link>
        </div>
      </main>
    </div>
  )
}
