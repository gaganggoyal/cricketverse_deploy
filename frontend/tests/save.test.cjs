const test = require('node:test')
const assert = require('node:assert/strict')
const { createGame, quickSetup, advance, bowl, current, startChase, options, setBowler } = require('../src/game/engine')
const { persisted, remember } = require('../src/game/save')
const data = new Map()
const prefix = 'quickcric.tv.'
const index = prefix+'recent'
const game = id => createGame(quickSetup(),id,83)
let blocked=false
global.localStorage = {
  get length(){return data.size},
  key:i=>[...data.keys()][i],
  getItem:key=>data.get(key)??null,
  setItem(key,value){if(blocked)throw Error('Quota exceeded');data.set(key,value)},
  removeItem:key=>data.delete(key),
}
test('malformed JSON and incomplete games cannot hide an older match',()=>{
  data.clear()
  const good=bowl(game('valid'))
  assert.ok(remember(good))
  data.set(index, JSON.stringify(['bad','broken','valid']))
  data.set(prefix+'bad','{')
  const broken=game('broken')
  current(broken).schedule=[]
  data.set(prefix+'broken',JSON.stringify(broken))
  assert.equal(persisted('broken'),null)
  assert.equal(persisted('bad'),null)
  assert.equal(persisted().id,'valid')
  assert.deepEqual(bowl(persisted()),bowl(JSON.parse(JSON.stringify(good))))
  for(const damaged of ['[','{}','[null]']){
    data.set(index,damaged)
    assert.equal(persisted().id,'valid')
    assert.ok(remember(good))
    assert.ok(JSON.parse(data.get(index)).includes('valid'))
  }
})
test('failure to save a ninth game retains eight older matches and allows in-memory play',()=>{
  data.clear()
  for(let i=0;i<8;i++)assert.ok(remember(game('g'+i)))
  const before=new Map(data)
  blocked=true
  assert.equal(remember(game('new')),false)
  assert.deepEqual(data,before)
  assert.equal(persisted().id,'new')
  blocked=false
  assert.ok(remember(persisted()))
  assert.equal(JSON.parse(data.get(index)).length,8)
  assert.equal(persisted('g0'),null)
  assert.equal(persisted('g1').id,'g1')
})
test('renewed and completed saves from another tab take precedence over a stale score',()=>{
  data.clear()
  const g=game('tabs')
  remember(g)
  const interval=advance(g,'innings')
  data.set(prefix+g.id,JSON.stringify(interval))
  assert.equal(persisted(g.id).state,'break')
  const end=advance(startChase(interval),'innings')
  data.set(prefix+g.id,JSON.stringify(end))
  assert.equal(persisted(g.id).state,'complete')
  assert.equal(persisted(),null)
})

test('a broken replay, target or score is ignored without deleting the underlying record',()=>{
  data.clear()
  const good=game('earlier')
  remember(good)
  const chase=advance(startChase(advance(game('damaged'),'innings')),'over')
  for(const corrupt of [
    f=>{f.events[0].landing.x=null},
    f=>{f.events[0].score+=3},
    f=>{f.events[0].ball=7},
    f=>{f.target++},
    f=>{f.partner=f.striker},
    f=>{f.batting[0].runs+=100},
    f=>{f.bowling[0].wickets++},
    f=>{f.extras.NB++},
    f=>{f.freeHit=!f.freeHit},
    f=>{f.events[0].outcome='W';f.events[0].is_wicket=false},
    f=>{f.events[0].free_hit=true},
    f=>{f.events[0].bowler='Wrong bowler'},
    f=>{f.events[0].batter=f.events[0].non_striker},
    f=>{f.schedule[2]=f.schedule[1]},
    f=>{f.schedule.reverse()},
  ]){
    const g=JSON.parse(JSON.stringify(chase))
    corrupt(current(g))
    remember(g)
    assert.equal(persisted(g.id),null)
    assert.equal(persisted().id,good.id)
    assert.equal(data.get(prefix+g.id),JSON.stringify(g))
  }
})

test('an invalid second attack cannot strand the player at the innings break',()=>{
  data.clear()
  const good=game('usable')
  remember(good)
  const interval=advance(game('invalid'),'innings')
  for(const damage of [
    m=>{m.bowling_plan_a=[{player_id:m.team_a[0].id,overs:1}]},
    m=>{m.batting_order_b[1]=m.batting_order_b[0]},
    m=>{m.keeper_b=m.team_b.find(p=>p.id===current(interval).schedule[0])},
  ]){
    const bad=structuredClone(interval)
    damage(bad.setup)
    assert.ok(remember(bad))
    assert.equal(persisted(bad.id),null)
    assert.equal(persisted().id,good.id)
    assert.equal(data.get(prefix+bad.id),JSON.stringify(bad))
  }
})

test('a changed opening bowler and free hit through extras survive a reload without rolling again',()=>{
  data.clear()
  for(const mode of ['daily','match']){
    const g=createGame(quickSetup(),mode,83,mode)
    const alternative=options(g).find(p=>p.id!==current(g).schedule[0])
    const switched=setBowler(g,alternative.id)
    let saved=bowl(switched,()=>.033)
    saved=bowl(saved,()=>.001)
    assert.deepEqual(current(saved).events.map(e=>e.outcome),['NB','WD'])
    assert.equal(current(saved).freeHit,true)
    assert.ok(remember(saved))
    const loaded=persisted(saved.id)
    assert.deepEqual(loaded,JSON.parse(JSON.stringify(saved)))
    assert.deepEqual(bowl(loaded),bowl(JSON.parse(JSON.stringify(saved))))
  }
})

test('all formats round-trip across the interval, chase and result with legacy delivery fields',()=>{
  data.clear()
  for(const format of ['T5','T10','T20','ODI']){
    const setup=quickSetup('MI','CSK',format)
    const interval=advance(createGame(setup,format,4712),'innings')
    for(const e of current(interval).events)delete e.outsideLimit
    const chase=startChase(interval)
    for(const g of [interval,chase,advance(chase,'innings')]){
      assert.ok(remember(g))
      assert.deepEqual(persisted(g.id),JSON.parse(JSON.stringify(g)))
    }
  }
})
