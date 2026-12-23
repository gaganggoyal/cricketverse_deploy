import Link from 'next/link'
import type { ReactNode } from 'react'
import { Brand } from '@/components/arena/Brand'

type Props = {
  title: string
  updated: string
  children: ReactNode
}

export function PolicyPage({ title, updated, children }: Props) {
  return (
    <div className="qc">
      <header className="qc-header">
        <div className="qc-wrap"><Brand /></div>
      </header>
      <main className="mx-auto max-w-3xl px-5 pb-12 sm:px-8">
        <h1 className="text-4xl sm:text-5xl">{title}</h1>
        <p className="mt-3 text-sm text-[var(--muted)]">Last updated {updated}</p>
        <div className="mt-8 space-y-7 text-base leading-7 [&_h2]:mb-2 [&_h2]:text-2xl">
          {children}
        </div>
        <nav aria-label="QuickCric information"
          className="mt-10 flex flex-wrap gap-x-6 border-t border-[var(--border)] pt-3 text-sm text-[var(--lime)]">
          <Link className="py-3 hover:underline" href="/">Back to play</Link>
          <Link className="py-3 hover:underline" href="/terms">Terms of Service</Link>
          <Link className="py-3 hover:underline" href="/privacy">Privacy Policy</Link>
        </nav>
      </main>
    </div>
  )
}
