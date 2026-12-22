'use client'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowRight } from 'lucide-react'
import { Brand } from '@/components/arena/Brand'
import { persisted } from '@/game/save'
import { auth, getUserMatches, watchHistorySession, type SessionUser } from '@/lib/api'
import { getMatchHistory, type SavedMatch } from '@/lib/matchHistory'
import { useSetupStore } from '@/lib/store'

interface LegacyMatch {
  id: string
  user_id: string
  format: string
  created_at: string
  completed_at: string | null
  status: string
  winner: string | null
  win_margin: string | null
  innings1_score: number
  innings1_wickets: number
  innings2_score: number
  innings2_wickets: number
  team_a_name: string | null
  team_b_name: string | null
  is_public: number
  share_token: string | null
}

function outcome(winner: string, margin: string | null) {
  return winner + (margin ? ' won by ' + margin : ' won')
}

function scorecard(m: SavedMatch) {
  const [first, second] = m.innings
  const tied = first.score === second.score || m.winnerName === 'Match tied'
  return {
    id: m.id, format: m.format, playedAt: m.playedAt, complete: true, tied,
    teams: first.teamName + ' vs ' + second.teamName,
    scores: `${first.score}/${first.wickets} vs ${second.score}/${second.wickets}`,
    result: tied ? 'Match tied' : m.winnerName ? outcome(m.winnerName, m.margin) : 'Completed',
    href: persisted(m.id)?.state === 'complete' ? '/match/' + m.id : '/result/' + m.id,
  }
}

function legacySummary(m: LegacyMatch) {
  const complete = m.status === 'complete'
  const tied = complete && m.winner === 'tie'
  const a = m.team_a_name || 'Team A', b = m.team_b_name || 'Team B'
  const winner = m.winner === 'A' ? a : m.winner === 'B' ? b : null
  // The result page needs a saved scorecard. A legacy summary can only
  // open a replay if this device has one or the owner published it.
  const href = persisted(m.id) ? '/match/' + encodeURIComponent(m.id)
    : complete && winner && m.is_public && m.share_token ? '/share/' + encodeURIComponent(m.share_token) : null
  return {
    id: m.id, format: m.format, playedAt: m.completed_at || m.created_at, complete, tied,
    teams: a + ' vs ' + b,
    scores: `${m.innings1_score}/${m.innings1_wickets} vs ${m.innings2_score}/${m.innings2_wickets}`,
    result: !complete ? m.status : tied ? 'Match tied' : winner ? outcome(winner, m.win_margin) : 'No result',
    href,
  }
}

async function recentMatches(user: SessionUser) {
  const [history, legacy] = await Promise.all([
    getMatchHistory(user).catch(() => ({ matches: [], retry: true })),
    getUserMatches().catch(() => null),
  ])
  const rows = new Map<string, ReturnType<typeof legacySummary>>()
  for (const m of history.matches) rows.set(m.id, scorecard(m))
  for (const m of (legacy ?? []) as LegacyMatch[]) {
    if (m.user_id === user.id && !rows.has(m.id)) rows.set(m.id, legacySummary(m))
  }
  return {
    matches: Array.from(rows.values()).sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt)),
    retry: history.retry || legacy === null,
  }
}

export default function DashboardPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [sessionFailed, setSessionFailed] = useState(false)
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof recentMatches>> | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [logout, setLogout] = useState<'idle' | 'pending' | 'failed'>('idle')

  useEffect(() => {
    let active = true
    const unsubscribe = watchHistorySession(() => {
      active = false
      retry()
    })
    auth.sessionAndProfile().then(async ({ user, profile }) => {
      if (!active) return
      if (!user) { router.replace('/auth/login'); return }
      setName(profile?.display_name || user.email.split('@')[0])
      const data = await recentMatches(user)
      if (active) setRecent(data)
    }, () => { if (active) setSessionFailed(true) })
    return () => { active = false; unsubscribe() }
  }, [attempt, router])

  const retry = () => {
    setLogout('idle')
    setSessionFailed(false)
    setName('')
    setRecent(null)
    setAttempt(n => n + 1)
  }

  const signOut = async () => {
    setLogout('pending')
    try {
      await auth.signOut()
      setName('')
      setRecent(null)
      router.replace('/')
    } catch {
      setLogout('failed')
    }
  }

  return (
    <div className="qc pb-12">
      <header className="qc-header">
        <div className="qc-wrap justify-between flex-wrap" style={{ gap: 8 }}>
          <Brand />
          {name && <button onClick={signOut} disabled={logout === 'pending'} className="qc-ghost">
            {logout === 'pending' ? 'Signing out…' : 'Sign out'}
          </button>}
        </div>
      </header>
      <main className="qc-wrap max-w-2xl">
        {logout === 'failed' && <p role="alert" className="mb-4">Could not confirm sign-out. Check your connection and try signing out again.</p>}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div className="min-w-0">
            <h1 className="text-4xl">My account</h1>
            <p className="mt-2 break-words text-sm text-[var(--muted)]">{name}</p>
          </div>
          <button className="qc-action" onClick={() => { useSetupStore.getState().reset(); router.push('/setup') }}>
            Build new match
          </button>
        </div>
        <div className="qc-subhead flex-wrap gap-2">
          <h2>Recent matches</h2>
          <Link href="/matches">Match history <ArrowRight size={16} aria-hidden /></Link>
        </div>
        {!recent && !sessionFailed && <p role="status">Loading matches…</p>}
        {(sessionFailed || recent?.retry) && (
          <div role="status" className="mb-4 flex items-center justify-between flex-wrap gap-3 text-sm">
            {sessionFailed ? 'Could not load your account.' : 'Some matches could not sync.'}
            <button className="qc-ghost" onClick={retry}>Try again</button>
          </div>
        )}
        {recent && !recent.retry && !recent.matches.length && <p>No matches yet. Build your first one!</p>}
        {recent && recent.matches.length > 0 && <>
          <p className="mb-4 text-sm text-[var(--muted)]">
            {recent.matches.length} shown · {recent.matches.filter(m => m.complete).length} completed · {recent.matches.filter(m => m.tied).length} tied
          </p>
          <ul className="space-y-3">
            {recent.matches.map(m => {
              const content = <>
                <p className="text-xs text-[var(--muted)]">{m.format} · {new Date(m.playedAt).toLocaleDateString('en-IN')}</p>
                <p className="my-1 font-semibold">{m.teams}</p>
                <p className="text-sm">{m.scores}</p>
                <p className="mt-2 flex items-center justify-between gap-2 text-sm font-semibold text-[var(--lime)]">
                  {m.result}{m.href && <ArrowRight size={16} aria-hidden />}
                </p>
              </>
              return (
                <li key={m.id} className="break-words rounded-xl border border-[var(--border)] bg-[var(--card)]">
                  {m.href ? <Link href={m.href} prefetch={false} className="block rounded-xl p-4 hover:bg-[var(--dark2)]">{content}</Link>
                    : <div className="p-4">{content}</div>}
                </li>
              )
            })}
          </ul>
        </>}
      </main>
    </div>
  )
}
