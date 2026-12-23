const test = require('node:test')
const assert = require('node:assert/strict')
const { FRANCHISES } = require('../src/data/teams')
const { quickSetup, createGame, current, bowl, fieldFor } = require('../src/game/engine')
const { teamRoles } = require('../src/game/roles')
const { finishCost } = require('../src/lib/localSim')
const { fillLineups } = require('../src/components/setup/plan')
const { field } = require('../src/game/flight')
const { fieldingPlan } = require('../src/components/match/fielding')

test('quick games and the wizard reserve a leading finisher across all teams and formats', () => {
  for (const a of FRANCHISES) for (const format of ['T5','T10','T20','ODI']) {
    const b = FRANCHISES.find(t => t.league === a.league && t.id !== a.id)
    const m = quickSetup(b.id,a.id,format)
    const wizard = fillLineups(m)
    const {schedule} = current(createGame(m,'rotation',82))
    const attack = m.team_b.filter(p => schedule.includes(p.id))
    const last = attack.find(p => p.id === schedule.at(-1))
    assert.equal(finishCost(last),Math.min(...attack.map(finishCost)),a.id+' '+format)
    assert.ok(schedule.every((id,i) => id !== schedule[i-1]))
    assert.deepEqual(current(createGame(wizard,'wizard',82)).schedule,schedule)
    if (a.id === 'MI') assert.equal(last.name,'Jasprit Bumrah')
    if (a.id === 'CSK') assert.equal(last.name,'Matheesha Pathirana')
    if (format === 'T5') {
      const manual = wizard.bowling_order_b.slice().reverse()
      const game = createGame({...wizard,bowling_order_b:manual},'custom',82)
      assert.deepEqual(current(game).schedule,manual.map(p => p.id))
    }
  }
})

test('a balanced field spreads in the death overs, preserves a free hit and honours an attacking field', () => {
  for (const [format,over] of [['T5',4],['T10',8],['T20',15],['ODI',40]]) {
    let g = createGame(quickSetup('MI','CSK',format),'spread',10)
    const fielders = game => field(fieldFor(game)).filter(([x,,z]) => Math.hypot(x,z)>27).length
    assert.equal(fielders(g),2)
    while (current(g).balls < over*6) g = bowl(g,()=>.99)
    assert.equal(fielders(g),5)
    const nb = bowl(g,()=>.035)
    assert.equal(current(nb).freeHit,true)
    const catchers = {...nb,tactics:{...g.tactics,field:'Catching'}}
    assert.deepEqual(fieldFor(catchers),fieldFor(nb))
    assert.ok(fielders(bowl(catchers,()=>.99))<5)
  }
})

test('a named catch or run-out uses the same station as the televised pickup', () => {
  let seen = new Set()
  for (let seed=1;seed<=12;seed++) {
    let g = createGame(quickSetup('MI','CSK','T20'),'telecast',seed)
    const {keeper} = teamRoles(g.setup,'B')
    while (g.state === 'playing') {
      g = bowl(g)
      const e = current(g).events.at(-1)
      if (!['Caught','Run out'].includes(e.wicket_type)) continue
      const ring = g.setup.team_b.filter(p => p !== keeper && p.name !== e.bowler)
      const actor = fieldingPlan(e,e.outsideLimit === 2)(0)
      assert.equal(e.fielder,ring[actor.index-1].name)
      seen.add(e.wicket_type)
    }
  }
  assert.deepEqual(seen,new Set(['Caught','Run out']))
})
