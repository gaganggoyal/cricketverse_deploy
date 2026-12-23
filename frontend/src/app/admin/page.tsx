'use client'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { getAdminOverview } from '@/lib/api'

interface AdminStats {
  totalUsers:      number
  activeToday:     number
  matchesTotal:    number
  matchesToday:    number
  proUsers:        number
  eliteUsers:      number
  avgMatchesPerUser: number
}

interface SystemCheck {
  name:    string
  status:  'ok' | 'warn' | 'error'
  latency: number
  detail:  string
}

export default function AdminPage() {
  const router    = useRouter()
  const [stats,   setStats]   = useState<AdminStats | null>(null)
  const [checks,  setChecks]  = useState<SystemCheck[]>([])
  const [users,   setUsers]   = useState<any[]>([])
  const [tab,     setTab]     = useState<'overview'|'users'|'system'>('overview')
  const [loading, setLoading] = useState(true)
  const [syncing, setSyncing] = useState(false)
  const [syncLog, setSyncLog] = useState('')

  useEffect(() => {
    void loadAll()
  }, [])

  // The overview endpoint requires an explicit admin grant.
  const loadAll = async () => {
    setLoading(true)
    try {
      const { users: allUsers, totals } = await getAdminOverview()

      setUsers(allUsers)
      setStats({
        totalUsers:        totals.total_users,
        activeToday:       totals.active_today,
        matchesTotal:      totals.matches_total,
        matchesToday:      totals.matches_today,
        proUsers:          totals.pro_users,
        eliteUsers:        totals.elite_users,
        avgMatchesPerUser: totals.total_users ? Math.round(totals.matches_total / totals.total_users * 10) / 10 : 0,
      })
      runHealthChecks()
    } catch (e) {
      setStats(null)
      setUsers([])
      setChecks([])
      if (e instanceof Error && 'status' in e && (e.status === 401 || e.status === 403)) router.replace('/dashboard')
    } finally {
      setLoading(false)
    }
  }

  const runHealthChecks = async () => {
    const results: SystemCheck[] = []

    // The protected overview query above already checked MySQL.
    // Sim engine
    const t1 = Date.now()
    try {
      const res = await fetch('/sim/health', { redirect: 'error', signal: AbortSignal.timeout(3000) })
      if (!res.ok) throw new Error()
      const d   = await res.json()
      if (!Number.isFinite(d.active_matches)) throw new Error()
      results.push({ name: 'Sim engine', status: 'ok', latency: Date.now() - t1, detail: `${d.active_matches ?? 0} active matches` })
    } catch {
      results.push({ name: 'Sim engine', status: 'warn', latency: Date.now() - t1, detail: 'Unreachable (may be starting)' })
    }

    // Multiplayer
    const t2 = Date.now()
    try {
      const res = await fetch('/mp/rooms/open', { redirect: 'error', signal: AbortSignal.timeout(3000) })
      const rooms = await res.json()
      if (!res.ok || !Array.isArray(rooms)) throw new Error()
      results.push({ name: 'Multiplayer', status: 'ok', latency: Date.now() - t2, detail: `${rooms.length} open rooms` })
    } catch {
      results.push({ name: 'Multiplayer', status: 'warn', latency: Date.now() - t2, detail: 'Unreachable' })
    }

    setChecks(results)
  }

  const triggerSync = async () => {
    setSyncing(true)
    setSyncLog('Starting CricAPI player sync...\n')
    try {
      const res = await fetch('/api/admin/sync-players', { method: 'POST' })
      const d   = await res.json()
      setSyncLog(prev => prev + (d.log ?? 'Sync complete') + '\n')
    } catch {
      setSyncLog(prev => prev + 'Sync failed — check CRICAPI_KEY\n')
    } finally {
      setSyncing(false)
    }
  }

  const statusDot = (s: SystemCheck['status']) =>
    s === 'ok' ? 'bg-green-500' : s === 'warn' ? 'bg-yellow-500' : 'bg-red-500'

  if (loading) return (
    <div className="min-h-screen bg-[var(--dark)] flex items-center justify-center">
      <div className="text-[var(--muted)]">Loading admin panel...</div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[var(--dark)] px-5 py-6 max-w-2xl mx-auto">

      {/* Header */}
      <div className="flex items-center justify-between mb-5">
        <div>
          <div className="text-[10px] tracking-widest text-red-400 mb-0.5">⚠️ ADMIN</div>
          <div className="text-xl font-bold text-[var(--cream)]">QuickCric Admin</div>
        </div>
        <button onClick={loadAll} className="text-xs text-[var(--muted)] border border-[var(--border)] px-3 py-1.5 rounded-lg hover:text-[var(--cream)]">
          Refresh
        </button>
      </div>

      {!stats && <p role="alert">Could not load the admin overview. Refresh to try again.</p>}
      {/* KPI bar */}
      {stats && (
        <div className="grid grid-cols-4 gap-2 mb-5">
          {[
            { val: stats.totalUsers, lbl: 'Total users' },
            { val: stats.activeToday, lbl: 'Active today' },
            { val: stats.matchesToday, lbl: 'Matches today' },
            { val: stats.avgMatchesPerUser, lbl: 'Matches per user' },
          ].map(({ val, lbl }) => (
            <div key={lbl} className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3 text-center">
              <div className="font-mono text-lg font-medium text-[var(--gold)]">{val}</div>
              <div className="text-[9px] text-[var(--muted)]">{lbl}</div>
            </div>
          ))}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 mb-4">
        {(['overview','users','system'] as const).map(t => (
          <button key={t} onClick={() => setTab(t)}
            className={`flex-1 py-1.5 text-xs rounded-lg border capitalize transition-all ${tab === t ? 'border-[var(--gold)] text-[var(--gold)] bg-[rgba(22,115,199,0.08)]' : 'border-[var(--border)] text-[var(--muted)]'}`}>
            {t}
          </button>
        ))}
      </div>

      {/* ── OVERVIEW ─────────────────────────────────────── */}
      {tab === 'overview' && stats && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-3">
            {[
              { val: stats.proUsers,   lbl: 'Pro users',   col: 'text-[var(--gold)]' },
              { val: stats.eliteUsers, lbl: 'Elite users', col: 'text-purple-400' },
              { val: stats.matchesTotal, lbl: 'All matches', col: 'text-[var(--cream)]' },
            ].map(({ val, lbl, col }) => (
              <div key={lbl} className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 text-center">
                <div className={`font-mono text-2xl font-medium ${col}`}>{val}</div>
                <div className="text-xs text-[var(--muted)] mt-0.5">{lbl}</div>
              </div>
            ))}
          </div>
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
            <div className="text-xs font-medium text-[var(--cream)] mb-2">Plan breakdown</div>
            {[
              { label: 'Free', count: stats.totalUsers - stats.proUsers - stats.eliteUsers, color: 'bg-[var(--border)]' },
              { label: 'Pro',  count: stats.proUsers,   color: 'bg-[var(--gold)]' },
              { label: 'Elite', count: stats.eliteUsers, color: 'bg-purple-500' },
            ].map(({ label, count, color }) => (
              <div key={label} className="flex items-center gap-2 mb-2">
                <div className="text-xs text-[var(--muted)] w-10">{label}</div>
                <div className="flex-1 bg-[var(--dark2)] rounded h-2 overflow-hidden">
                  <div className={`h-full rounded ${color}`} style={{ width: `${stats.totalUsers ? (count / stats.totalUsers) * 100 : 0}%` }} />
                </div>
                <div className="font-mono text-xs text-[var(--cream)] w-8 text-right">{count}</div>
              </div>
            ))}
          </div>
          {/* CricAPI Sync */}
          <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs font-medium text-[var(--cream)]">Player data sync</div>
                <div className="text-[10px] text-[var(--muted)]">CricAPI → MySQL players table</div>
              </div>
              <button onClick={triggerSync} disabled={syncing}
                className="text-xs px-3 py-1.5 bg-[var(--pitch)] border border-[var(--pitch-light)] text-green-200 rounded-lg disabled:opacity-50">
                {syncing ? 'Syncing...' : 'Sync now'}
              </button>
            </div>
            {syncLog && (
              <pre className="text-[10px] text-green-400 bg-[var(--dark2)] rounded-lg p-3 max-h-32 overflow-y-auto font-mono leading-relaxed">
                {syncLog}
              </pre>
            )}
          </div>
        </div>
      )}

      {/* ── USERS ─────────────────────────────────────────── */}
      {stats && tab === 'users' && (
        <div className="space-y-2">
          {users.slice(0, 20).map(u => (
            <div key={u.id} className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-full bg-[rgba(201,168,76,0.15)] border border-[var(--border)] flex items-center justify-center text-sm">
                {(u.display_name ?? u.username ?? '?').charAt(0).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-[var(--cream)] truncate">{u.display_name ?? u.username ?? 'Anonymous'}</div>
                <div className="text-[10px] text-[var(--muted)]">{u.matches_played ?? 0} matches · joined {new Date(u.created_at).toLocaleDateString()}</div>
              </div>
              <div className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${
                u.plan === 'elite' ? 'bg-purple-900 text-purple-300' :
                u.plan === 'pro'   ? 'bg-[rgba(22,115,199,0.2)] text-[var(--gold)]' :
                'bg-[var(--dark2)] text-[var(--muted)]'
              }`}>{u.plan ?? 'free'}</div>
            </div>
          ))}
        </div>
      )}

      {/* ── SYSTEM ─────────────────────────────────────────── */}
      {stats && tab === 'system' && (
        <div className="space-y-3">
          {checks.map(c => (
            <div key={c.name} className="bg-[var(--card)] border border-[var(--border)] rounded-xl p-4 flex items-center gap-3">
              <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${statusDot(c.status)}`} />
              <div className="flex-1">
                <div className="text-sm font-medium text-[var(--cream)]">{c.name}</div>
                <div className="text-[10px] text-[var(--muted)]">{c.detail}</div>
              </div>
              <div className="text-right">
                <div className={`text-xs font-medium ${c.status === 'ok' ? 'text-green-400' : c.status === 'warn' ? 'text-yellow-400' : 'text-red-400'}`}>
                  {c.status.toUpperCase()}
                </div>
                {c.latency > 0 && <div className="text-[9px] text-[var(--muted)]">{c.latency}ms</div>}
              </div>
            </div>
          ))}
          <button onClick={runHealthChecks} className="w-full py-2.5 border border-[var(--border)] text-xs text-[var(--muted)] rounded-xl hover:text-[var(--cream)] hover:border-[var(--border-hi)] transition-all">
            Re-run health checks
          </button>
        </div>
      )}

    </div>
  )
}
