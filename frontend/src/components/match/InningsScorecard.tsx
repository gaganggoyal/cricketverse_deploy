'use client'
import type { InningsCard, ScorecardDismissal } from '@/lib/scorecard'

function extrasLine({WD, NB, B, LB}: NonNullable<InningsCard['extras']>) {
  const count = (n: number, label: string) => n + ' ' + label + (n === 1 ? '' : 's')
  return ['Extras ' + (WD + NB + B + LB), count(WD, 'wide'), count(NB, 'no-ball'), count(B, 'bye'), count(LB, 'leg bye')].join(' · ')
}

function dismissalLine(d?: ScorecardDismissal) {
  if (!d) return 'out'
  const { fielder, bowler } = d
  switch (d.type) {
    case 'Bowled': return `b ${bowler}`
    case 'LBW': return `lbw b ${bowler}`
    case 'Caught': return fielder ? `c ${fielder} b ${bowler}` : `caught b ${bowler}`
    case 'Stumped': return fielder ? `st ${fielder} b ${bowler}` : `stumped b ${bowler}`
    case 'Run out': return fielder ? `run out (${fielder})` : 'run out'
  }
}

export function InningsScorecard({ card, didNotBat }: { card: InningsCard; didNotBat?: string[] }) {
  return (
    <div className="bg-[var(--card)] border border-[var(--border)] rounded-xl overflow-clip">
      {/* Innings header */}
      <div className="flex items-center justify-between gap-2 px-3 py-3 bg-[rgba(22,115,199,0.08)] border-b border-[var(--border)]">
        <div className="text-sm font-bold text-[var(--cream)] [overflow-wrap:anywhere]">{card.teamName}</div>
        <div className="font-mono text-lg font-black text-[var(--gold)] whitespace-nowrap">
          {card.score}/{card.wickets}
          <span className="text-xs font-medium text-[var(--muted)] ml-2">({card.overs} ov)</span>
        </div>
      </div>

      {/* Batting */}
      <div className="px-3 py-3">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-xs uppercase text-[var(--muted)]">
              <th className="text-left font-medium pb-1.5">Batting</th>
              <th className="text-right font-medium pb-1.5 w-8">R</th>
              <th className="text-right font-medium pb-1.5 w-8">B</th>
              <th className="text-right font-medium pb-1.5 w-6">4s</th>
              <th className="text-right font-medium pb-1.5 w-6">6s</th>
              <th className="text-right font-medium pb-1.5 w-8">SR</th>
            </tr>
          </thead>
          <tbody>
            {card.batting.map(b => (
              <tr key={b.name} className="border-t border-[rgba(22,115,199,0.08)]">
                <td className="py-1.5 pr-2 [overflow-wrap:anywhere]">
                  <span className="text-[var(--cream)] font-medium">{b.name}</span>
                  <span className={`block text-xs ${b.out ? 'text-[var(--muted)]' : 'text-[var(--gold)] font-semibold'}`}>
                    {b.out ? dismissalLine(card.dismissals?.find(d => d.batter === b.name)) : 'not out'}
                  </span>
                </td>
                <td className="py-1.5 text-right font-mono font-bold text-[var(--cream)]">{b.runs}</td>
                <td className="py-1.5 text-right font-mono text-[var(--muted)]">{b.balls}</td>
                <td className="py-1.5 text-right font-mono text-[var(--muted)]">{b.fours}</td>
                <td className="py-1.5 text-right font-mono text-[var(--muted)]">{b.sixes}</td>
                <td className="py-1.5 text-right font-mono text-[var(--muted)]">
                  {b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(0) : '—'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {card.extras && <div className="text-xs text-[var(--muted)] mt-3">{extrasLine(card.extras)}</div>}
        {!!card.dismissals?.length && (
          <section className="mt-3 border-t border-[var(--border)] pt-2 text-xs">
            <h3 className="uppercase font-medium text-[var(--muted)]">Fall of wickets</h3>
            <ol className="mt-1 space-y-1">
              {card.dismissals.map((d, i) => (
                <li key={d.label} className="flex gap-2 text-[var(--muted)]">
                  <b className="font-mono text-[var(--cream)]">{d.score}/{i + 1}</b>
                  <span className="[overflow-wrap:anywhere]">{d.batter}</span>
                  <span className="ml-auto whitespace-nowrap font-mono">{d.label} ov</span>
                </li>
              ))}
            </ol>
          </section>
        )}
        {didNotBat && didNotBat.length > 0 && (
          <div className="mt-2 text-xs text-[var(--muted)]">
            Did not bat: {didNotBat.join(', ')}
          </div>
        )}
      </div>

      {/* Bowling */}
      <div className="px-3 pb-3">
        <table className="w-full text-xs">
          <thead>
            <tr className="text-xs uppercase text-[var(--muted)] border-t border-[var(--border)]">
              <th className="text-left font-medium py-1.5">Bowling</th>
              <th className="text-right font-medium py-1.5 w-9">O</th>
              <th className="text-right font-medium py-1.5 w-9">R</th>
              <th className="text-right font-medium py-1.5 w-9">W</th>
              <th className="text-right font-medium py-1.5 w-12">Econ</th>
            </tr>
          </thead>
          <tbody>
            {card.bowling.map(b => (
              <tr key={b.name} className="border-t border-[rgba(22,115,199,0.08)]">
                <td className="py-1.5 pr-2 text-[var(--cream)] font-medium [overflow-wrap:anywhere]">{b.name}</td>
                <td className="py-1.5 text-right font-mono text-[var(--muted)]">{b.overs}</td>
                <td className="py-1.5 text-right font-mono text-[var(--muted)]">{b.runs}</td>
                <td className="py-1.5 text-right font-mono font-bold text-[var(--cream)]">{b.wickets}</td>
                <td className="py-1.5 text-right font-mono text-[var(--muted)]">{b.economy.toFixed(1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
