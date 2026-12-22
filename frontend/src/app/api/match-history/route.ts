import { NextRequest } from 'next/server'
import type { RowDataPacket } from 'mysql2'
import { handler, ok, badReq, clampLimit } from '@/lib/api-helpers'
import { query, transaction, toJson } from '@/lib/db'
import { HttpError, requireUser } from '@/lib/auth-server'
import { type SavedMatch, rowToSaved, validMatch } from '@/lib/scorecard'

export const dynamic = 'force-dynamic'

const MAX = 100

async function historyUser(req: NextRequest) {
  const user = await requireUser()
  // A different tab can switch accounts between the session check and sync.
  // This optional precondition never grants access or selects the owner.
  const expected = req.headers.get('X-QuickCric-Account')
  if (expected !== null && expected !== user.id) throw new HttpError(409, 'Account changed')
  return user
}

export const GET = handler(async (req: NextRequest) => {
  const user = await historyUser(req)
  const id = req.nextUrl.searchParams.get('id')
  if (id !== null) {
    return ok(await query('SELECT * FROM match_history WHERE user_id = ? AND id = ?', [user.id, id]))
  }
  return ok(await query(
    `SELECT * FROM match_history WHERE user_id = ? ORDER BY played_at DESC, id LIMIT ?`,
    [user.id, clampLimit(req.nextUrl.searchParams.get('limit'), 50, MAX)]
  ))
})

function fitsSchema(m: SavedMatch) {
  if (!validMatch(m)) return false
  const year = new Date(m.playedAt).getUTCFullYear()
  return year >= 1000 && year <= 9999 && m.id.length <= 36 && m.format.length <= 16
    && m.stadium.length <= 160 && m.margin.length <= 64
    && [m.teamAName, m.teamBName, m.winnerName].every(s => s.length <= 80)
}

// Single scorecard or atomic batch of results from guest play.
export const POST = handler(async (req: NextRequest) => {
  const user = await historyUser(req)
  const body = await req.json().catch(() => null)
  const rows = Array.isArray(body) ? body : [body]
  if (!rows.length || rows.length > MAX) return badReq(`Expected 1 to ${MAX} matches`)
  const matches = rows.map(row => rowToSaved(row ?? {}))
  if (!matches.every(fitsSchema)) return badReq('Invalid match scorecard')

  await transaction(async (conn) => {
    for (const m of matches) {
      // The existing primary key is the match ID alone. Never overwrite an
      // unrelated account's row or acknowledge its ID as a successful save.
      const [existing] = await conn.execute<RowDataPacket[]>(
        'SELECT user_id FROM match_history WHERE id = ? FOR UPDATE', [m.id])
      if (existing.length && existing[0].user_id !== user.id) {
        throw new HttpError(409, 'Match ID unavailable')
      }
      const fields = `played_at = ?, format = ?, stadium = ?, team_a_name = ?, team_b_name = ?,
        winner_name = ?, margin = ?, potm = ?, innings = ?`
      await conn.execute(
        existing.length
          ? `UPDATE match_history SET ${fields} WHERE id = ? AND user_id = ?`
          : `INSERT INTO match_history SET ${fields}, id = ?, user_id = ?`,
        [new Date(m.playedAt).toISOString().slice(0, 19).replace('T', ' '),
          m.format, m.stadium, m.teamAName, m.teamBName,
          m.winnerName, m.margin, toJson(m.potm), toJson(m.innings), m.id, user.id]
      )
    }
  })
  return ok({ saved: rows.length })
})
