const test = require('node:test')
const assert = require('node:assert/strict')
const { FALLBACK_STADIUMS } = require('../src/data/stadiums')
const { FRANCHISES } = require('../src/data/teams')
const { conditionWeights } = require('../src/game/conditions')
const { advance, chances, createGame, current, quickSetup, startChase } = require('../src/game/engine')
const { persisted } = require('../src/game/save')

const setup = (format = 'T20') => quickSetup('MI', 'CSK', format)

test('only new full T20 games at bundled venues use the calibrated conditions', () => {
  for (const mode of ['match', 'tournament']) {
    const game = createGame(setup(), mode, 17, mode)
    assert.equal(game.venueModel, 1)
    const chase = startChase(advance(game, 'innings'))
    assert.equal(chase.venueModel, 1)
  }
  for (const format of ['T5', 'T10', 'ODI']) {
    assert.equal(createGame(setup(format), format, 1).venueModel, undefined)
  }
  assert.equal(createGame(setup(), 'daily', 1, 'daily').venueModel, undefined)
  for (const stadium of [null, { ...setup().stadium, id: 'test' }]) {
    assert.equal(createGame({ ...setup(), stadium }, 'reference', 1).venueModel, undefined)
  }
})

test('resuming a T20 preserves its scoring model in either innings and rejects unknown versions', t => {
  let raw
  const storage = Object.getOwnPropertyDescriptor(global, 'localStorage')
  Object.defineProperty(global, 'localStorage', { configurable: true, value: { getItem: () => raw } })
  t.after(() => {
    if (storage) Object.defineProperty(global, 'localStorage', storage)
    else delete global.localStorage
  })
  const opening = createGame(setup(), 'resume', 17)
  const chase = startChase(advance(opening, 'innings'))
  for (const innings of [opening, chase]) {
    const game = advance(innings, 'over')
    const old = { ...game }
    delete old.venueModel
    assert.notDeepEqual(chances(game), chances(old))
    for (const saved of [game, old]) {
      raw = JSON.stringify(saved)
      const loaded = persisted(game.id)
      assert.equal(loaded.venueModel, saved.venueModel)
      assert.deepEqual(chances(loaded), chances(saved))
    }
    raw = JSON.stringify({ ...game, venueModel: 2 })
    assert.equal(persisted(game.id), null)
  }
})

test('flat tracks still help boundaries, swing still helps pace and dew only helps night or evening chases', () => {
  const m = setup()
  assert.deepEqual(conditionWeights(m, false, true, true), {
    six: 1.15, four: 1.1, wicket: .88 ** .6, swing: .85 ** .7, venue: 1.05, dew: 1.06, light: 1.1,
  })
  const weights = (overrides, chasing = false) => conditionWeights({ ...m, ...overrides }, false, true, chasing, 1)
  const flat = weights({}), seam = weights({ pitch: 'seam' })
  assert.ok(flat.six > seam.six && flat.four > seam.four && flat.wicket < seam.wicket)
  const lower = weights({ stadium: { ...m.stadium, avg_first_innings_score: 155 } })
  assert.ok(flat.six > lower.six && flat.four > lower.four)
  assert.ok(weights({ time_of_play: 'overcast' }).wicket > flat.wicket)
  assert.equal(flat.dew, 1)
  assert.equal(weights({ time_of_play: 'afternoon' }, true).dew, 1)
  assert.equal(weights({ stadium: { ...m.stadium, dew_factor: false } }, true).dew, 1)
  for (const time_of_play of ['evening', 'night']) {
    const { dew } = weights({ time_of_play }, true)
    assert.ok(dew > 1 && dew < 1.02)
  }
})

// Match the quick game's default pitch and night setting. Repeat the same
// seeds and team pairings at every ground to isolate the venue effect.
const matches = 400
function simulate(teams, ground) {
  let seed = 20261222, runs = 0, wickets = 0, bigScores = 0, chases = 0
  for (let i = 0; i < matches; i++) {
    const a = i % teams.length
    const offset = 1 + Math.floor(i / teams.length) % (teams.length - 1)
    const b = (a + offset) % teams.length
    const m = quickSetup(teams[a].id, teams[b].id, 'T20', ground)
    seed = (seed + 0x9e3779b9) >>> 0
    const opening = advance(createGame(m, String(seed), seed), 'innings')
    const first = current(opening)
    runs += first.score
    wickets += first.wickets
    bigScores += Number(first.score >= 200)
    const second = current(advance(startChase(opening), 'innings'))
    chases += Number(second.score > first.score)
  }
  return { mean: runs / matches, wickets: wickets / matches, big: bigScores / matches, won: chases / matches }
}

// The 2023–26 reference in docs/quickcric-audit/launch-progress.md averages
// 190.26 (IPL) and 160.08 (WPL). Allow a higher mean on flat grounds.
for (const league of ['IPL', 'WPL']) {
  test(`${league} scoring in ${matches} T20 matches at each ground`, t => {
    const teams = FRANCHISES.filter(team => team.league === league)
    const ipl = league === 'IPL'
    let sum = 0
    for (const [ground, stadium] of FALLBACK_STADIUMS.entries()) {
      const { mean, wickets, big, won } = simulate(teams, ground)
      sum += mean
      const summary = `${stadium.name} ${mean.toFixed(2)} runs, ${wickets.toFixed(2)} wickets, ` +
        `${(100 * big).toFixed(2)}% scored 200+, ${(100 * won).toFixed(2)}% chased successfully`
      t.diagnostic(summary)
      assert.ok(ipl ? mean >= 178 && mean <= 201 : mean >= 148 && mean <= 172, summary)
      assert.ok(ipl ? big >= .2 && big <= .58 : big <= .20, summary)
      assert.ok(wickets >= 5.5 && wickets <= 7.5, summary)
      assert.ok(won >= .40 && won <= .65, summary)
    }
    const mean = sum / FALLBACK_STADIUMS.length
    t.diagnostic(`${league} mean across all grounds ${mean.toFixed(2)} runs`)
    assert.ok(Math.abs(mean - (ipl ? 190.26 : 160.08)) < 5)
  })
}
