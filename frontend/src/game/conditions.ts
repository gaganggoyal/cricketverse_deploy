import type { MatchSetup } from '@/types'

const pitch = {
  flat: [1.15, 1.10, .88], spin: [.90, .92, 1.12], seam: [.88, .95, 1.15],
  dusty: [.85, .90, 1.20], damp: [.82, .88, 1.25], bouncy: [1.05, 1.02, 1.08], neutral: [1, 1, 1],
}
const weather = {
  morning: [1.2, .92], afternoon: [1, 1], evening: [.95, 1.05],
  night: [.85, 1.10], overcast: [1.30, .90], drizzle: [1.15, .88],
}

export function knownConditions(m: MatchSetup) {
  return typeof m.pitch === 'string' && Object.hasOwn(pitch, m.pitch) &&
    typeof m.time_of_play === 'string' && Object.hasOwn(weather, m.time_of_play)
}

// Ground averages already reflect the usual pitch and light. Keep a fifth
// of their combined effect around the calibrated league-wide multipliers.
const blend = (factor: number, baseline: number) => baseline + .2 * (factor - baseline)

export function conditionWeights(
  m: MatchSetup, spin: boolean, power: boolean, chasing: boolean, venueModel?: 1, wpl = false,
) {
  const [six, four, surface] = pitch[m.pitch] ?? pitch.neutral
  const [movement, light] = weather[m.time_of_play] ?? weather.afternoon
  const wicket = surface ** .6
  const swing = spin ? (['spin', 'dusty'].includes(m.pitch) ? 1.1 : 1) : movement ** (power ? .7 : .25)
  const venue = Math.min(1.1, Math.max(.9, 1 + ((m.stadium?.avg_first_innings_score ?? 170) - 170) / 200))
  const dew = chasing && m.stadium?.dew_factor && ['night', 'evening'].includes(m.time_of_play) ? 1.06 : 1

  // Keep the original factors separate to preserve the exact order of
  // floating-point operations for unversioned saves and other formats.
  if (venueModel !== 1) return { six, four, wicket, swing, venue, dew, light }

  const boundary = venue * light ** .55
  return {
    six: blend(six * boundary, .87),
    // Keep the higher proportion of fours in the WPL reference sample.
    four: blend(four * boundary, wpl ? .89 : .85),
    wicket: blend(wicket * swing, 1.15),
    dew: blend(dew, 1),
    venue: 1, light: 1, swing: 1,
  }
}
