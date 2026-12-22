import { handler, ok } from '@/lib/api-helpers'
import { FALLBACK_STADIUMS } from '@/data/stadiums'
import { query } from '@/lib/db'

export const dynamic = 'force-dynamic'

export const GET = handler(async () => {
  try {
    return ok(await query('SELECT * FROM stadiums ORDER BY capacity DESC'))
  } catch {
    console.warn('[stadiums] Database unavailable, using bundled venues')
    return ok(FALLBACK_STADIUMS, { headers: {'X-QuickCric-Source':'bundled'} })
  }
})
