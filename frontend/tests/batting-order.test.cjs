const test = require('node:test')
const assert = require('node:assert/strict')
const { FRANCHISES } = require('../src/data/teams')
const { suggestedBattingOrder } = require('../src/game/battingOrder')
const { fillLineups } = require('../src/components/setup/plan')
const { quickSetup, createGame, current } = require('../src/game/engine')

const openingPairs = {
  MI: ['Rohit Sharma', 'Ishan Kishan'],
  CSK: ['Ruturaj Gaikwad', 'Devon Conway'],
  RCB: ['Virat Kohli', 'Cameron Green'],
  KKR: ['Rahmanullah Gurbaz', 'Sunil Narine'],
  SRH: ['Travis Head', 'Abhishek Sharma'],
  DC: ['Mitchell Marsh', 'Abishek Porel'],
  PBKS: ['Prabhsimran Singh', 'Sam Curran'],
  RR: ['Yashasvi Jaiswal', 'Sanju Samson'],
  GT: ['Shubman Gill', 'Sai Sudharsan'],
  LSG: ['Quinton de Kock', 'Marcus Stoinis'],
  MIW: ['Hayley Matthews', 'Yastika Bhatia'],
  DCW: ['Meg Lanning', 'Shafali Verma'],
  UPW: ['Alyssa Healy', 'Kiran Navgire'],
  GGW: ['Beth Mooney', 'Phoebe Litchfield'],
  RCBW: ['Smriti Mandhana', 'Sophie Devine'],
}
const names = players => players.map(p => p.name)

test('quick match and setup agree on openers and keep specialist bowlers last for every side', () => {
  for (const team of FRANCHISES) {
    const opponent = FRANCHISES.find(f => f.league === team.league && f !== team)
    const quick = quickSetup(team.id, opponent.id)
    const xi = Object.freeze(quick.team_a.slice())
    const order = suggestedBattingOrder(xi)
    assert.deepEqual(xi.map(p => p.id), team.playerIds.slice(0, 11))
    assert.deepEqual(new Set(order), new Set(xi))
    assert.equal(order.length, 11)
    assert.deepEqual(names(order.slice(0, 2)), openingPairs[team.id])
    const firstBowler = xi.filter(p => p.role !== 'Bowler').length
    assert.ok(order.slice(firstBowler).every(p => p.role === 'Bowler'), team.id)
    assert.deepEqual(quick.batting_order_a, order)
    const draft = { ...quick, batting_order_a: [], batting_order_b: undefined }
    const filled = fillLineups(draft)
    assert.deepEqual(filled.batting_order_a, order)
    assert.deepEqual(filled.batting_order_b, quick.batting_order_b)
  }
})

test('the default fixture promotes Brevis, Rahane and Ravindra and holds Dhoni back to finish', () => {
  const match = quickSetup()
  assert.ok(names(match.batting_order_a.slice(0, 6)).includes('Dewald Brevis'))
  const top = names(match.batting_order_b.slice(0, 5))
  assert.ok(top.includes('Ajinkya Rahane') && top.includes('Rachin Ravindra'))
  assert.ok(names(match.batting_order_b.slice(5, 8)).includes('MS Dhoni'))
})

test('custom XIs without opening hints use batting skill, then the tail', () => {
  const players = quickSetup().team_a.map((p, i) => ({
    ...p, id: String(i), role: i === 0 ? 'Bowler' : 'Batter',
    bat_avg: i === 0 ? 50 : i < 8 ? 20 : 35,
    bat_sr: i === 9 ? 155 : 120,
  }))
  const order = suggestedBattingOrder(players)
  assert.deepEqual(order.slice(0, 3).map(p => p.id), ['9', '8', '10'])
  assert.equal(order.at(-1).id, '0')
})

test('setup and match launch preserve manual orders and recover only the invalid side', () => {
  const quick = quickSetup()
  const manual = Object.freeze(quick.team_b.slice().reverse())
  const draft = { ...quick, batting_order_a: Array(11).fill(quick.team_a[0]), batting_order_b: manual, toss_decision: 'bowl' }
  const filled = fillLineups(draft)
  assert.deepEqual(filled.batting_order_a, quick.batting_order_a)
  assert.deepEqual(filled.batting_order_b, manual)
  const game = createGame(draft, 'order', 42)
  assert.deepEqual(game.setup.batting_order_a, quick.batting_order_a)
  assert.deepEqual(game.setup.batting_order_b, manual)
  assert.deepEqual(names(current(game).batting), names(manual.slice(0, 2)))
})
