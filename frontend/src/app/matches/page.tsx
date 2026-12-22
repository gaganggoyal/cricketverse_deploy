'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Play } from 'lucide-react'
import { AdSlot } from '@/components/ads/AdSlot'
import { Brand } from '@/components/arena/Brand'
import { persisted, summary } from '@/game/save'
import { watchHistorySession } from '@/lib/api'
import { getMatchHistory, type SavedMatch } from '@/lib/matchHistory'

const date = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })

function MatchCard({ match }: { match: SavedMatch }) {
  const { id, playedAt, format, stadium, winnerName, margin, potm, innings } = match
  const replay = persisted(id)?.state === 'complete'
  return (
    <li className="min-w-0">
      <Link href={replay ? `/match/${id}` : `/result/${id}`} prefetch={false}
        className="flex h-full flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--card)] transition-colors hover:border-[var(--lime)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--dark2)] px-4 py-3 text-xs text-[var(--muted)]">
          <span className="font-bold uppercase tracking-wider text-[var(--cream)]">{format}</span>
          <time dateTime={playedAt}>{date.format(new Date(playedAt))}</time>
          {stadium && <span className="w-full break-words">{stadium}</span>}
        </div>
        <div className="space-y-2 p-4">
          {innings.map(({ teamName, score, wickets, overs }, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 break-words font-semibold">{teamName}</span>
              <span className="shrink-0 text-right">
                <strong className={teamName === winnerName ? 'text-[var(--lime)]' : ''}>{score}/{wickets}</strong>
                <span className="ml-2 text-xs text-[var(--muted)]">({overs} ov)</span>
              </span>
            </div>
          ))}
          <p className="break-words pt-2 text-sm font-semibold text-[var(--lime)]">
            {winnerName && margin ? `${winnerName} won by ${margin}` : winnerName || 'Match tied'}
          </p>
          {potm && <p className="break-words text-xs leading-5 text-[var(--muted)]">
            Player of the match · <strong className="text-[var(--cream)]">{potm.name}</strong>{potm.line && ` · ${potm.line}`}
          </p>}
        </div>
        <div className="mt-auto flex items-center justify-between border-t border-[var(--border)] px-4 py-3 text-sm font-semibold">
          {replay ? 'Scorecard and replays' : 'View scorecard'} <ArrowRight size={17} aria-hidden />
        </div>
      </Link>
    </li>
  )
}

export default function MatchesPage() {
  const [history, setHistory] = useState<Awaited<ReturnType<typeof getMatchHistory>> | null>(null)
  const [resume, setResume] = useState<{ id: string; score: string } | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    const unsubscribe = watchHistorySession(() => {
      active = false
      setHistory(null)
      setAttempt(n => n + 1)
    })
    const game = persisted()
    setResume(game ? { id: game.id, score: summary(game) } : null)
    getMatchHistory()
      .then(data => { if (active) setHistory(data) })
      .catch(() => { if (active) setHistory({ matches: [], retry: true }) })
    return () => { active = false; unsubscribe() }
  }, [attempt])

  return (
    <div className="qc pb-12">
      <header className="qc-header">
        <div className="qc-wrap flex-wrap justify-between" style={{ gap: 8 }}>
          <Brand />
          <Link className="qc-ghost" href="/setup">Set up match</Link>
        </div>
      </header>
      <main className="qc-wrap" style={{ maxWidth: 880 }}>
        <h1 className="mb-6 text-4xl sm:text-5xl">My matches</h1>
        {resume && (
          <Link className="qc-resume" href={`/match/${encodeURIComponent(resume.id)}`}>
            <Play size={18} className="shrink-0" aria-hidden />
            <span className="min-w-0 break-words"><b>Resume match</b> · {resume.score}</span>
            <ArrowRight size={18} className="shrink-0" aria-hidden />
          </Link>
        )}
        {!history && <p role="status">Loading scorecards…</p>}
        {history?.retry && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 text-sm" role="status">
            Some account results could not sync.
            <button className="qc-ghost" onClick={() => { setHistory(null); setAttempt(a => a + 1) }}>Try again</button>
          </div>
        )}
        {history && history.matches.length === 0 && !history.retry && (
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] px-5 py-10 text-center">
            <h2 className="mb-2 text-2xl">No completed matches yet</h2>
            <p className="text-sm text-[var(--muted)]">Finish a match to see both innings and the player of the match here.</p>
            {!resume && <Link className="qc-action mx-auto mt-5 w-fit" href="/setup">Set up your first match</Link>}
          </div>
        )}
        {history && history.matches.length > 0 && (
          <>
            <p className="mb-4 text-sm text-[var(--muted)]">Recent results · Newest first</p>
            <ul className="grid gap-4 md:grid-cols-2">
              {history.matches.map(match => <MatchCard key={match.id} match={match} />)}
            </ul>
          </>
        )}
        <AdSlot className="mt-8" />
      </main>
    </div>
  )
}
