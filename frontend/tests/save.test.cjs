const test = require('node:test')
const assert = require('node:assert/strict')
const { createGame, quickSetup, advance, bowl, current, startChase, options, setBowler } = require('../src/game/engine')
const { persisted, remember, saveGame } = require('../src/game/save')
const data = new Map()
const prefix = 'quickcric.tv.'
const index = prefix+'recent'
const game = id => createGame(quickSetup(),id,83)
let blocked=false
test.beforeEach(()=>{blocked=false})
global.localStorage = {
  get length(){return data.size},
  key:i=>[...data.keys()][i],
  getItem:key=>data.get(key)??null,
  setItem(key,value){if(blocked===true||blocked===key)throw Error('Quota exceeded');data.set(key,value)},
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

test('a stale tab cannot rewrite extras, the interval, a new chase or a result even after skipping ahead',()=>{
  data.clear()
  const first=game('stale')
  assert.ok(remember(first))
  const finish=g=>advance(g,'innings')
  for(const play of [g=>bowl(g,()=>.001),finish,startChase,bowl,finish]){
    const stale=persisted(first.id)
    const next=play(persisted(first.id))
    assert.equal(saveGame(next),'saved')
    const before=new Map(data)
    assert.equal(saveGame(stale),'conflict')
    assert.equal(remember(stale),false)
    assert.equal(saveGame(finish(startChase(finish(stale)))),'conflict')
    assert.deepEqual(data,before)
    assert.deepEqual(persisted(first.id),JSON.parse(JSON.stringify(next)))
  }
  assert.equal(persisted(),null)
})

test('tactics and opening bowler changes persist between deliveries and defeat stale play',()=>{
  data.clear()
  const opening=game('captain')
  assert.ok(remember(opening))
  const stale=persisted(opening.id)
  const attacking={...opening,tactics:{...opening.tactics,intent:'Attack'}}
  assert.ok(remember(attacking))
  const alternative=options(attacking).find(p=>p.id!==current(attacking).schedule[0])
  const switched=setBowler(attacking,alternative.id)
  assert.ok(remember(switched))
  assert.equal(saveGame(bowl(stale)),'conflict')
  const loaded=persisted(opening.id)
  assert.equal(loaded.tactics.intent,'Attack')
  assert.equal(current(loaded).schedule[0],alternative.id)
  const over=advance(loaded,'over')
  assert.ok(remember(over))
  assert.equal(remember(loaded),false)
  assert.ok(remember(over))
  assert.ok(remember(advance(over,'innings')))
  assert.equal(persisted(opening.id).state,'break')
})

test('an unsaved score stays playable until the saved match changes in another tab',()=>{
  data.clear()
  const other=game('earlier')
  assert.ok(remember(other))
  const first=game('quota')
  assert.ok(remember(first))
  const pending=bowl(first)
  blocked=true
  assert.equal(saveGame(pending),'unavailable')
  assert.deepEqual(persisted(),pending)
  assert.deepEqual(persisted(first.id),pending)
  const end=advance(startChase(advance(first,'innings')),'innings')
  data.set(prefix+first.id,JSON.stringify(end))
  assert.equal(persisted().id,other.id)
  assert.equal(persisted(first.id).state,'complete')
  blocked=false
  assert.equal(saveGame(bowl(pending)),'conflict')
  assert.equal(persisted(first.id).state,'complete')
})

test('a pending result hides its own older score from Resume while storage is full',()=>{
  data.clear()
  const other=game('older')
  const chase=startChase(advance(game('unfinished'),'innings'))
  assert.ok(remember(other))
  assert.ok(remember(chase))
  blocked=true
  assert.equal(remember(advance(chase,'innings')),false)
  assert.equal(persisted().id,other.id)
  assert.equal(persisted(chase.id).state,'complete')
  blocked=false
  assert.ok(remember(persisted(chase.id)))
})

test('an index failure leaves no orphan or eviction, reports failure and permits retry',()=>{
  data.clear()
  for(let i=0;i<8;i++)assert.ok(remember(game('g'+i)))
  const before=new Map(data)
  const ninth=bowl(game('ninth'))
  blocked=index
  assert.equal(saveGame(ninth),'unavailable')
  assert.deepEqual(data,before)
  assert.deepEqual(persisted(),ninth)
  blocked=false
  assert.ok(remember(persisted(ninth.id)))
  assert.equal(JSON.parse(data.get(index))[0],ninth.id)
  assert.equal(persisted('g0'),null)

  // This game is already in the index. Keep the new delivery even if
  // moving the match to the top of the list fails.
  const updated=bowl(persisted('g1'))
  blocked=index
  assert.equal(remember(updated),false)
  assert.equal(JSON.parse(data.get(prefix+'g1')).innings[0].events.length,1)
  assert.deepEqual(persisted(),updated)
  blocked=false
  assert.ok(remember(persisted('g1')))
  assert.equal(JSON.parse(data.get(index))[0],'g1')
})

test('an overlapping save cannot evict a match just promoted in another tab',t=>{
  data.clear()
  for(let i=0;i<8;i++)assert.ok(remember(game('g'+i)))
  const promoted=bowl(persisted('g0'))
  const setItem=localStorage.setItem
  t.mock.method(localStorage,'setItem',(key,value)=>{
    setItem(key,value)
    if(key===prefix+'ninth')assert.ok(remember(promoted))
  })
  assert.ok(remember(game('ninth')))
  assert.deepEqual(JSON.parse(data.get(index)),['ninth','g0','g7','g6','g5','g4','g3','g2'])
  assert.equal(current(persisted('g0')).events.length,1)
  assert.equal(persisted('g1'),null)
})

test('a dropped index write cannot report success or leave an orphan',t=>{
  data.clear()
  const first=game('dropped')
  const setItem=localStorage.setItem
  const writer=t.mock.method(localStorage,'setItem',(key,value)=>{
    if(key!==index)setItem(key,value)
  })
  assert.equal(saveGame(first),'unavailable')
  assert.equal(data.size,0)
  assert.equal(persisted(),first)
  writer.mock.restore()
  assert.ok(remember(first))
})

test('a replacement during the index write is reported as a conflict even if the index write fails',t=>{
  data.clear()
  const first=game('race')
  const end=advance(startChase(advance(first,'innings')),'innings')
  const setItem=localStorage.setItem
  t.mock.method(localStorage,'setItem',(key,value)=>{
    if(key===index)data.set(prefix+first.id,JSON.stringify(end))
    setItem(key,value)
  })
  for(const failure of [false,index]){
    data.clear()
    blocked=failure
    assert.equal(saveGame(first),'conflict')
    assert.equal(saveGame(bowl(first)),'conflict')
    assert.equal(persisted(first.id).state,'complete')
    assert.equal(persisted(),null)
  }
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

function checkDamagedSave(cases){
  data.clear()
  const good=game('playable')
  assert.ok(remember(good))
  const source=bowl(game('damaged'))
  assert.ok(remember(source))
  const raw=data.get(prefix+source.id)
  for(const [label,damage] of Object.entries(cases)){
    // JSON storage separates the XI and batting order copies of each player.
    const g=JSON.parse(raw)
    damage(g)
    const damaged=JSON.stringify(g)
    data.set(prefix+g.id,damaged)
    assert.ok(persisted(g.id)===null,label)
    assert.equal(persisted().id,good.id,label)
    assert.equal(data.get(prefix+g.id),damaged,label)
  }
}

test('damaged replay metadata cannot break playback or hide a playable save',()=>{
  const cases={}
  for(const [key,value] of Object.entries({
    commentary:{text:'four'},speed_kmh:'fast',label:'12.7',delivery_type:{},
    call:'toString',cue:'missing',variant:-1,
  }))cases[key]=g=>{current(g).events[0][key]=value}
  checkDamagedSave(cases)
})

test('invalid tactics, conditions and player rates cannot poison the next delivery',()=>{
  checkDamagedSave({
    intent:g=>{g.tactics.intent='unknown'},
    length:g=>{g.tactics.length={}},
    field:g=>{g.tactics.field='unknown'},
    pitch:g=>{g.setup.pitch='constructor'},
    time:g=>{g.setup.time_of_play='unknown'},
    stadium:g=>{g.setup.stadium.name={}},
    strikeRate:g=>{g.setup.batting_order_a[current(g).striker].bat_sr=NaN},
    stamina:g=>{g.setup.team_b.find(p=>p.id===current(g).schedule[0]).stamina=0},
  })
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
    if(format==='ODI')Object.assign(setup,{stadium:null,pitch:'neutral'})
    const interval=advance(createGame(setup,format,4712),'innings')
    for(const e of current(interval).events){
      delete e.outsideLimit
      delete e.surface
      delete e.spin
      delete e.winningBoundary
    }
    const chase=startChase(interval)
    for(const g of [interval,chase,advance(chase,'innings')]){
      assert.ok(remember(g))
      assert.deepEqual(persisted(g.id),JSON.parse(JSON.stringify(g)))
    }
  }
})

test('resuming preserves the computer plan and rejects malformed captaincy while older games still load',()=>{
  const {setCaptaincy,showcase}=require('../src/game/engine')
  data.clear()
  const original=game('cpu-resume')
  const choice={side:'A',difficulty:'Standard'}
  let active=setCaptaincy(original,choice)
  for(let i=0;i<9;i++)active=bowl(active)
  data.set(prefix+active.id,JSON.stringify(active))
  const saved=persisted(active.id)
  assert.deepEqual(saved.captaincy,choice)
  assert.deepEqual(bowl(saved).tactics,bowl(active).tactics)
  assert.deepEqual(current(bowl(saved)).events.at(-1),current(bowl(active)).events.at(-1))
  for (const [i,captaincy] of [null,{},'A',{side:'C',difficulty:'Hard'},{side:'A',difficulty:'Auto'}].entries()){
    const id='broken-captain-'+i
    data.set(prefix+id,JSON.stringify({...active,id,captaincy}))
    assert.equal(persisted(id),null)
  }
  data.set(prefix+'script-cpu',JSON.stringify({...showcase(),id:'script-cpu',captaincy:choice}))
  assert.equal(persisted('script-cpu'),null)
  data.set(prefix+'manual',JSON.stringify({...original,id:'manual'}))
  assert.equal(persisted('manual').captaincy,undefined)
})
