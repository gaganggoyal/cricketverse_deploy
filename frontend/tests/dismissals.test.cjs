const test = require('node:test')
const assert = require('node:assert/strict')
global.React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')
const { InningsScorecard } = require('../src/components/match/InningsScorecard')
const { advance, bowl, chances, createGame, current, options, quickSetup, setBowler, startChase } = require('../src/game/engine')
const { teamRoles } = require('../src/game/roles')
const { daily, inningsCard, persisted, snapshot } = require('../src/game/save')
const { rowToSaved, savedToRow, validMatch } = require('../src/lib/scorecard')

const storage = new Map()
global.localStorage = {
  getItem: key => storage.get(key) ?? null,
  setItem: (key, value) => storage.set(key, value),
  removeItem: key => storage.delete(key),
  get length() { return storage.size },
  key: i => [...storage.keys()][i],
}
function reload(g) {
  storage.set('quickcric.tv.' + g.id, JSON.stringify(g))
  return persisted(g.id)
}

function roll(g, target, choice = .5) {
  let sum = 0
  for (const [outcome, weight] of chances(g)) {
    if (target === outcome) {
      let draw = 0
      return bowl(g, () => draw++ === 0 ? sum + weight / 2 : choice)
    }
    sum += weight
  }
  assert.fail(target)
}

function fiveWickets() {
  let g = createGame(quickSetup(), 'five', 100)
  g = setBowler(g, options(g).find(p => p.bowl_type === 'Spin').id)
  // Rotate strike, then take the last wicket on a free hit on 0.6.
  for (const [outcome, draw] of [['WD'], ['1'], ['W', .1], ['W', .85], ['W', .55], ['W', .75], ['NB'], ['W']]) {
    g = roll(g, outcome, draw)
  }
  return g
}

function render(card) {
  return renderToStaticMarkup(React.createElement(InningsScorecard, { card }))
}

test('live and saved cards agree on dismissals, including keeper, free hit and the sixth legal delivery', () => {
  const g = fiveWickets()
  const card = inningsCard(current(g))
  assert.deepEqual(card.dismissals.map(d => d.type), ['Caught', 'Stumped', 'Bowled', 'LBW', 'Run out'])
  assert.equal(card.bowling[0].wickets, 4)
  const [caught, stumped, bowled, lbw, runOut] = card.dismissals
  assert.equal(stumped.fielder, teamRoles(g.setup, 'B').keeper.name)
  for (const d of [caught, stumped, runOut]) {
    assert.ok(g.setup.team_b.some(p => p.name === d.fielder))
    assert.notEqual(d.fielder, d.bowler)
  }
  const html = render(card)
  for (const line of [
    `c ${caught.fielder} b ${caught.bowler}`, `st ${stumped.fielder} b ${stumped.bowler}`,
    `b ${bowled.bowler}`, `lbw b ${lbw.bowler}`, `run out (${runOut.fielder})`, 'not out',
  ]) assert.ok(html.includes('>' + line + '<'), line)
  const falls = html.split('Fall of wickets')[1].split('</ol>')[0].replace(/<[^>]*>/g, '')
  assert.equal(falls, current(g).events.filter(e => e.is_wicket)
    .map(e => `${e.score}/${e.wickets}${e.batter}${e.label} ov`).join(''))
  assert.equal(runOut.label, '0.6')
  assert.equal(runOut.score, 3)

  const done = advance(startChase(advance(reload(g), 'innings')), 'innings')
  const match = snapshot(reload(done))
  const saved = rowToSaved(JSON.parse(JSON.stringify(savedToRow(match))))
  assert.equal(validMatch(saved), true)
  assert.deepEqual(saved.innings[0].dismissals.slice(0, 5), card.dismissals)
  for (const [i, innings] of saved.innings.entries()) {
    assert.ok(!('events' in innings))
    assert.deepEqual(innings, inningsCard(done.innings[i]))
  }
})

test('older replays keep recorded methods and scores, older summaries never invent details', () => {
  const game = fiveWickets()
  for (const e of current(game).events) delete e.fielder
  const restored = reload(game)
  const card = inningsCard(current(restored))
  const html = render(card)
  assert.ok(html.includes('caught b ' + card.bowling[0].name))
  assert.ok(html.includes('stumped b ' + card.bowling[0].name))
  assert.match(html, />run out</)
  assert.match(html, /Fall of wickets/)
  const match = snapshot(advance(startChase(advance(restored, 'innings')), 'innings'))
  assert.equal(validMatch(match), true)
  for (const innings of match.innings) delete innings.dismissals
  assert.equal(validMatch(match), true)
  const old = render(match.innings[0])
  assert.match(old, />out</)
  assert.doesNotMatch(old, /Fall of wickets|caught b|stumped b|run out/)
})

test('inconsistent dismissals cannot enter replay or account history', () => {
  const game = fiveWickets()
  const match = snapshot(advance(startChase(advance(game, 'innings')), 'innings'))
  for (const change of [
    ds => { ds[0].fielder = {} }, ds => { ds[0].fielder = ds[0].bowler },
    ds => { ds[2].fielder = ds[0].fielder }, ds => { ds[0].bowler = 'Unknown' },
    ds => { ds[0].type = 'Unknown' }, ds => { ds[4].type = 'Bowled' },
    ds => { ds[0].score = -1 }, ds => { ds[2].score = 0 },
    ds => { ds[0].batter = ds[1].batter }, ds => { ds[0].label = ds[1].label },
    ds => { ds[0].label = '9.7' }, ds => { ds.at(-1).label = '50.1' }, ds => ds.pop(),
  ]) {
    const bad = structuredClone(match)
    change(bad.innings[0].dismissals)
    assert.equal(validMatch(bad), false, change.toString())
  }
  for (const change of [
    es => { es[2].fielder = 'Unknown' }, es => { es[2].fielder = es[2].bowler },
    es => { es[4].fielder = es[2].fielder }, es => { es[0].fielder = es[2].fielder },
    es => { es[2].fielder = es[2].batter }, es => { es[2].deep = 'yes' },
  ]) {
    const bad = structuredClone(game)
    change(current(bad).events)
    assert.equal(reload(bad), null, change.toString())
  }
})

test('daily preserves the XI order and replays support only known venue models on eligible matches', () => {
  const g = persisted(daily().split('/').pop())
  assert.deepEqual(g.setup.batting_order_a, g.setup.team_a)
  assert.deepEqual(g.setup.batting_order_b, g.setup.team_b)
  assert.equal(reload({...g, venueModel: 1}), null)
  const t20 = createGame(quickSetup('MI', 'CSK', 'T20'), 'venue', 42)
  assert.equal(reload(t20).venueModel, 1)
  assert.equal(reload({...t20, venueModel: 2}), null)
  delete t20.venueModel
  assert.equal(reload(t20).venueModel, undefined)
})
