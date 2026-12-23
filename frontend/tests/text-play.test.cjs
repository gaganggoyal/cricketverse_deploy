const { test } = require('node:test')
const assert = require('node:assert/strict')
const { advance, bowl, chances, createGame, current, options, quickSetup, setBowler,
  showcase, startChase } = require('../src/game/engine')
const { describeDelivery } = require('../src/game/commentary')
const { script, takes } = require('../src/game/showcase')

const start = (mode = 'match') => createGame(quickSetup(), 'caption', 23, mode)
const last = game => current(game).events.at(-1)
const caption = game => last(game).commentary

function force(game, outcome, rest = .53) {
  let lower = 0
  for (const [key, p] of chances(game)) {
    if (key === outcome && p > 0) {
      const roll = [lower + p / 2]
      return bowl(game, () => roll.shift() ?? rest)
    }
    lower += p
  }
  assert.fail('Unavailable outcome ' + outcome)
}
const sequence = (game, outcomes) => outcomes.reduce((next, outcome) => force(next, outcome), game)

test('seeded T20 captions use the players and field, with few repeats across both innings', () => {
  for (const seed of [2, 9, 34, 68, 77, 91]) {
    const setup = quickSetup('MI', 'CSK', 'T20')
    const opening = advance(createGame(setup, 'captions', seed), 'innings')
    const match = advance(startChase(opening), 'innings')
    const lines = []
    for (const frame of match.innings) {
      const recent = []
      for (const e of frame.events) {
        assert.doesNotMatch(e.commentary, /undefined|NaN|\[object Object\]/)
        assert.ok(!recent.slice(-18).includes(e.commentary), e.commentary)
        if (['1', '2', '3', '4', '6'].includes(e.outcome)) assert.ok(e.commentary.includes(e.sector))
        if (e.is_wicket) assert.ok(e.commentary.includes(e.batter))
        recent.push(e.commentary)
        lines.push(e.commentary)
      }
    }
    assert.ok(new Set(lines).size > .8 * lines.length)
  }
})

test('identical shots in one over get different descriptions without changing a saved delivery', () => {
  const short = start()
  short.tactics = { ...short.tactics, length: 'Short' }
  const game = sequence(short, Array(6).fill('6'))
  const frame = current(game)
  const shots = frame.events
  assert.equal(new Set(shots.map(e => e.sector)).size, 1)
  assert.equal(new Set(shots.map(e => e.commentary.split(' 36/0')[0])).size, 6)
  assert.match(caption(game), /36\/0 after 1 over\./)
  const before = structuredClone(game)
  assert.equal(describeDelivery(last(game), { ...frame, events: shots.slice(0, -1) }, game.setup), caption(game))
  assert.deepEqual(game, before)
})

test('captions identify the dismissal and fielder even when the voice calls a breakthrough or hat-trick', () => {
  let game = start()
  game = setBowler(game, options(game).find(p => p.bowl_type === 'Spin').id)
  for (const [roll, kind] of [[.1, 'Caught'], [.53, 'Bowled'], [.73, 'LBW'], [.82, 'Stumped'], [.94, 'Run out']]) {
    const first = force(game, 'W', roll)
    const e = last(first)
    assert.equal(e.call, 'first')
    assert.ok(e.commentary.includes(kind))
    assert.ok(e.commentary.includes(e.batter))
    if (['Caught', 'Stumped', 'Run out'].includes(kind)) {
      assert.ok(e.fielder && e.commentary.includes(e.fielder))
    }
    assert.match(e.commentary, /early breakthrough/)
  }
  assert.match(caption(sequence(game, ['W', 'W', 'W'])), /Bowled!.*hat-trick/)
})

test('batter and partnership milestones keep the shot and actual balls faced', () => {
  const over = ['6', '6', '6', '6', '6', '1']
  const game = sequence(start(), [...over, ...over, ...over, '6', '6'])
  const events = current(game).events
  assert.match(events[9].commentary, /[Ss]ix.*Fifty for .* off 10 balls!/)
  assert.match(events[19].commentary, /[Ss]ix.*A hundred for .* off 20 balls!/)
  assert.match(caption(sequence(start(), Array(13).fill('4'))), /[Ff]our.*Fifty for the partnership/)
  assert.match(caption(sequence(start(), Array(6).fill('0'))), /maiden/)
  assert.match(caption(sequence(start(), ['6', '6', '6', '0', '0', '0'])), /18 off it/)
})

test('free hits carry over on wides and captions stop promising balls when a chase ends', () => {
  const nb = force(start(), 'NB')
  assert.match(caption(nb), /Free hit next/)
  const wide = force(nb, 'WD')
  assert.match(caption(wide), /Still a free hit/)
  assert.match(caption(force(wide, 'W')), /^Free hit\. Run out!/)

  const chase = sequence(start('daily'), ['4', '4', '1', '1', '1'])
  assert.match(caption(chase), /1 to win off the last ball/)
  for (const outcome of ['WD', 'NB']) {
    const text = caption(force(chase, outcome))
    assert.match(text, /Target reached!/)
    assert.doesNotMatch(text, /next|still|again|last ball/i)
  }
  assert.match(caption(force(chase, '0')), /Match tied!/)
  assert.match(caption(force(chase, '1')), /Won off the last ball!/)
  const defence = sequence(start('daily'), ['4', '4', '1', '1', '0', '0'])
  assert.ok(caption(defence).includes(defence.setup.team_b_name + ' won by 1 run.'))
})

test('all three showcase takes retain their original scripted lines', () => {
  for (const ending of takes) {
    const game = advance(showcase(ending), 'innings')
    for (const e of current(game).events) assert.equal(e.commentary, script(e.cue).text)
  }
})
