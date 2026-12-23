const {test} = require('node:test')
const assert = require('node:assert/strict')
const {
  createGame, quickSetup, bowl, current, defaults, fieldFor, chances, setCaptaincy, showcase,
  options, setBowler, nextBowler, advance, startChase, formats, phaseOf,
} = require('../src/game/engine')

const solo = (side = 'A', difficulty = 'Standard') => ({side, difficulty})
const game = (format = 'T5', mode = 'match') => createGame(quickSetup('MI','CSK',format), 'cpu', 128938, mode)
function force(g, outcome) {
  let lower = 0
  for (const [o, weight] of chances(g)) {
    if (o === outcome && weight > 0) {
      let first = true
      return bowl(g, () => {
        const draw = first ? lower + weight / 2 : .5
        first = false
        return draw
      })
    }
    lower += weight
  }
  assert.fail('Impossible outcome ' + outcome)
}

test('computer selection preserves the session and restores the configured opening plan before ball one', () => {
  const g = game()
  const original = structuredClone(g)
  assert.equal(g.captaincy, undefined)
  const cpu = setCaptaincy(g, solo())
  assert.equal(cpu.setup, g.setup)
  assert.deepEqual(g, original)
  assert.equal(cpu.seed, g.seed)
  assert.ok(options(g).some(p => p.id === nextBowler(cpu).id))
  const other = options(cpu).find(p => p.id !== nextBowler(cpu).id)
  assert.equal(setBowler(cpu, other.id), cpu)
  assert.deepEqual(setCaptaincy(cpu), g)
  assert.deepEqual(setCaptaincy(cpu, solo('A','Easy')), setCaptaincy(g, solo('A','Easy')))
  const human = setCaptaincy(cpu, solo('B','Hard'))
  assert.deepEqual(current(human).schedule, current(g).schedule)
  assert.equal(nextBowler(setBowler(human,other.id)).id, other.id)
  assert.deepEqual(setCaptaincy(human), g)
  const wide = force(cpu,'WD')
  assert.equal(current(wide).balls, 0)
  assert.equal(setCaptaincy(wide), wide)
  const clip = showcase()
  assert.equal(setCaptaincy(clip, solo()), clip)
})

test('difficulty changes tactics only, without drawing random numbers or modifying outcomes for a fixed plan', () => {
  const g = game()
  const openings = ['Easy','Standard','Hard'].map(level => setCaptaincy(g, solo('B',level)))
  assert.deepEqual(openings.map(c => c.tactics.intent), ['Balanced','Balanced','Attack'])
  for (const cpu of openings) {
    const manual = {...cpu, captaincy:undefined}
    assert.deepEqual(chances(cpu), chances(manual))
    const a = bowl(cpu), b = bowl(manual)
    assert.equal(a.seed, b.seed)
    assert.deepEqual(current(a), current(b))
  }
  const bowling = setCaptaincy(g, solo())
  assert.equal(bowling.tactics.field, 'Catching')
  assert.equal(setCaptaincy(g, solo('A','Easy')).tactics.field, 'Balanced')
  const aggressive = {...bowling, tactics:{...bowling.tactics, intent:'Attack'}}
  const defend = {...bowling, tactics:{...bowling.tactics, intent:'Anchor'}}
  const a = force(aggressive, '4'), b = force(defend, '4')
  assert.deepEqual(a.tactics, {intent:'Attack', field:'Boundary', length:'Change-up'})
  assert.deepEqual(b.tactics, {...a.tactics, intent:'Anchor'})
})

test('the computer honours free-hit fields, opening extras and the active human tactics', () => {
  let g = setCaptaincy(game(), solo())
  const field = fieldFor(g).field
  const bowler = nextBowler(g).id
  for (const outcome of ['NB','NB','WD','0']) {
    g = force(g,outcome)
    assert.equal(nextBowler(g).id, bowler)
    assert.equal(current(g).events.at(-1).field, field)
    assert.deepEqual(options(g), [])
    if (outcome !== '0') assert.equal(fieldFor(g).field, field)
  }
  let human = setCaptaincy(game(), solo('B'))
  human = {...human, tactics:{...human.tactics, field:'Boundary', length:'Short'}}
  for (const outcome of ['NB','WD','0']) {
    human = force(human,outcome)
    assert.deepEqual(human.tactics, {field:'Boundary', length:'Short', intent:outcome === '0' ? 'Balanced' : 'Attack'})
  }
})

test('the toss determines who faces the computer and innings changes transfer controls and adjust to the target', () => {
  const m = {...quickSetup(), toss_decision:'bowl'}
  const opening = setCaptaincy(createGame(m,'toss',788), solo())
  assert.equal(current(opening).side,'B')
  assert.deepEqual(opening.tactics, defaults)
  const chase = startChase(advance(opening, 'innings'))
  assert.equal(current(chase).side,'A')
  assert.equal(chase.tactics.intent, defaults.intent)
  assert.equal(chase.tactics.field, 'Catching')
  assert.equal(setCaptaincy(chase), chase)
  for (const [run, intent] of [['0','Anchor'],['4','Attack']]) {
    let g = setCaptaincy(game(), solo())
    while (g.state === 'playing') g = force(g,run)
    assert.equal(setCaptaincy(g), g)
    const next = startChase(g)
    assert.deepEqual(next.tactics, {...defaults, intent})
    assert.equal(next.captaincy.side, 'A')
  }
})

test('a one-over chase uses an eligible bowler or an attacking computer batter', () => {
  const g = game('T5','daily')
  const cpu = setCaptaincy(g, solo())
  assert.equal(phaseOf(cpu), 'Final over')
  assert.ok(options(g).some(p => p.id === nextBowler(cpu).id))
  assert.equal(current(cpu).schedule.length, 1)
  assert.equal(cpu.tactics.field, 'Boundary')
  assert.equal(setCaptaincy(g, solo('B')).tactics.intent, 'Attack')
  assert.equal(advance(cpu,'innings').state, 'complete')
})

test('over skips, innings skips and ball-by-ball play agree on legal schedules across formats', () => {
  for (const format of Object.keys(formats)) {
    const g = game(format, 'tournament')
    const cpu = setCaptaincy(g, solo('A','Hard'))
    let live = cpu, skipped = cpu
    while (live.state === 'playing') {
      const endOfOver = current(live).balls + 6
      skipped = advance(skipped, 'over')
      while (live.state === 'playing' && current(live).balls < endOfOver) {
        const before = current(live)
        live = bowl(live)
        const f = current(live)
        if (live.state === 'playing' && f.balls % 6 === 0 && f.balls !== before.balls) {
          const original = {...live, innings:[{...f,schedule:before.schedule}]}
          assert.ok(options(original).some(p => p.id === nextBowler(live).id))
        }
      }
      assert.deepEqual(live, skipped)
    }
    assert.deepEqual(advance(cpu, 'innings'), live)
    const schedule = current(live).schedule
    assert.deepEqual([...schedule].sort(), [...current(g).schedule].sort())
    assert.ok(schedule.every((id,i) => id !== schedule[i-1]))
    assert.equal(live.state, 'break')
    const second = startChase(live)
    let finish = second
    while (finish.state === 'playing') finish = bowl(finish)
    assert.deepEqual(advance(second, 'innings').innings, finish.innings)
  }
})
