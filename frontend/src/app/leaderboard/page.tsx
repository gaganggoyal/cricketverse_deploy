'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getLeaderboard } from '@/lib/api'

interface LeaderEntry {
  player_name: string
  flag: string
  country: string
  value: number
  sub: string
}

export default function LeaderboardPage() {
  const router   = useRouter()
  const [tab, setTab]           = useState<'batters'|'bowlers'>('batters')
  const [data, setData]         = useState<LeaderEntry[]>([])
  const [failed,setFailed] = useState(false)
  const [loading, setLoading]   = useState(true)

  useEffect(() => { loadLeaderboard() }, [tab])

  const loadLeaderboard = async () => {
    setFailed(false)
    setData([])
    setLoading(true)
    try {
      // The aggregation used to happen here in the browser, over 500 raw
      // `balls` rows. It is now a GROUP BY behind /api/leaderboard, so the
      // response is already the top 20.
      if (tab === 'batters') {
        const rows = await getLeaderboard('batters', 20)
        setData(rows.map((x: any) => ({
          player_name: x.name,
          flag:        x.flag_emoji,
          country:     x.country,
          value:       x.total_runs ?? 0,
          sub:         `${x.balls_faced} balls · SR ${x.strike_rate ?? '—'}`,
        })))
      } else if (tab === 'bowlers') {
        const rows = await getLeaderboard('bowlers', 20)
        setData(rows.map((x: any) => ({
          player_name: x.name,
          flag:        x.flag_emoji,
          country:     x.country,
          value:       x.total_wickets ?? 0,
          sub:         `${x.overs} overs · Econ ${x.economy ?? '—'}`,
        })))
      }
    } catch (e) {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-[var(--dark)] px-5 py-6 max-w-lg mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="text-[10px] tracking-widest text-[var(--gold)] mb-0.5">QUICKCRIC</div>
          <div className="text-lg font-medium text-[var(--cream)]">Leaderboard</div>
        </div>
        <button onClick={() => router.push('/dashboard')} className="text-xs text-[var(--muted)] border border-[var(--border)] px-3 py-1.5 rounded-lg">
          Dashboard
        </button>
      </div>

      {/* Tabs */}
      <div className="flex gap-2 mb-5">
        {(['batters', 'bowlers'] as const).map(t => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`flex-1 py-2 text-xs rounded-lg border capitalize transition-all ${
              tab === t
                ? 'border-[var(--gold)] text-[var(--gold)] bg-[rgba(22,115,199,0.08)] font-medium'
                : 'border-[var(--border)] text-[var(--muted)]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Table header */}
      <div className="flex items-center gap-3 px-3 mb-2">
        <div className="w-6 text-[9px] text-[var(--muted)]">#</div>
        <div className="flex-1 text-[9px] text-[var(--muted)] uppercase tracking-widest">Player</div>
        <div className="text-[9px] text-[var(--muted)] uppercase tracking-widest text-right">
          {tab === 'batters' ? 'Runs' : 'Wickets'}
        </div>
      </div>

      {loading && <div className="text-center py-12 text-[var(--muted)] text-sm">Loading...</div>}

      {failed && <div role="status" className="text-center py-8">Rankings are temporarily unavailable.
        <button className="block mx-auto p-3 text-[var(--gold)]" onClick={loadLeaderboard}>Retry</button>
      </div>}
      {!failed && !loading && data.length === 0 && (
        <div className="text-center py-12 text-[var(--muted)] text-sm">
          Play some matches to see the leaderboard!
        </div>
      )}

      <div className="space-y-2">
        {data.map((entry, i) => (
          <div key={i} className={`flex items-center gap-3 px-3 py-3 rounded-xl border transition-all ${
            i === 0 ? 'border-[var(--gold)] bg-[rgba(22,115,199,0.06)]' :
            i === 1 ? 'border-[var(--border)] bg-[rgba(255,255,255,0.03)]' :
            'border-[var(--border)] bg-[var(--card)]'
          }`}>
            <div className={`w-6 text-center font-mono text-sm font-medium ${
              i === 0 ? 'text-[var(--gold)]' : 'text-[var(--muted)]'
            }`}>
              {i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : i + 1}
            </div>
            <div className="text-lg">{entry.flag}</div>
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-[var(--cream)] truncate">{entry.player_name}</div>
              <div className="text-[10px] text-[var(--muted)]">{entry.sub}</div>
            </div>
            <div className="font-mono text-lg font-medium text-[var(--gold)]">{entry.value}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
