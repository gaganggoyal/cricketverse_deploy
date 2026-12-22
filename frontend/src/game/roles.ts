import type { MatchSetup, Player } from '@/types'

export type TeamRoles = { captain: Player; viceCaptain: Player; keeper: Player }

// Resolve all picks against the actual XI, including older drafts and quick games
// that have no saved keeper or vice-captain. A captain or deputy can keep wicket.
export function teamRoles(setup: Partial<MatchSetup>, side: 'A' | 'B'): TeamRoles {
  const home = side === 'A'
  const xi = (home ? setup.team_a : setup.team_b) ?? []
  if (xi.length !== 11) throw Error('Choose a full XI before assigning roles.')
  const selected = (p?: Player | null) => xi.find(x => x.id === p?.id)
  const captain = selected(home ? setup.captain_a : setup.captain_b) ?? xi[0]
  const deputy = selected(home ? setup.vice_captain_a : setup.vice_captain_b)
  const viceCaptain = deputy && deputy !== captain ? deputy : xi.find(p => p !== captain)!

  const plan = home ? setup.bowling_plan_a : setup.bowling_plan_b
  const free = xi.filter(p => !plan?.some(x => x.player_id === p.id && x.overs > 0))
  const eligible = free.length ? free : xi
  const keeper = selected(home ? setup.keeper_a : setup.keeper_b)
    ?? eligible.find(p => p.role === 'WK-Batter')
    ?? eligible.find(p => p.role === 'Batter')
    ?? eligible[0]
  return { captain, viceCaptain, keeper }
}
