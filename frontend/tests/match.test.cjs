const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {
  createGame,quickSetup,bowl,legal,chances,current,formats,nextBowler,setBowler,options,
  startChase,advance,result,requiredRate,fieldFor
}=require('../src/game/engine')
const {snapshot}=require('../src/game/save')
const {newCup,finishFixture,gameFor}=require('../src/game/cup')
const {contact,release,finish,trajectory,field}=require('../src/game/flight')
const lines=require('../src/data/broadcast.json')
function start(format='T5',seed=100) {return createGame(quickSetup('MI','CSK',format),'test',seed)}
test('an appointed keeper stays behind the stumps in defaults, daily choices and explicit plans',()=>{
  const m=quickSetup()
  const keeper=m.team_b.find(p=>p.bowl_type)
  m.keeper_b=keeper
  for(const mode of ['match','daily']){
    const g=createGame(m,mode,123,mode)
    assert.ok(!current(g).schedule.includes(keeper.id))
    assert.ok(!options(g).some(p=>p.id===keeper.id))
    assert.equal(setBowler(g,keeper.id),g)
  }
  m.bowling_plan_b=[{player_id:keeper.id,overs:1}]
  assert.throws(()=>createGame(m,'plan',123),/designated wicketkeeper/)
})
function roll(game,target,rest=.5) {
  let n=0
  for(const [o,w] of chances(game)){
    if(target===o) {
      let first=true
      return bowl(game,()=>{if(first){first=false;return n+w*.5}return rest})
    }
    n+=w
  }
  throw Error(target)
}
test('consecutive extras preserve the free hit, separate legal balls, striker and charged runs',()=>{
  let g=start()
  for(const x of ['NB','WD','NB','WD'])g=roll(g,x)
  assert.equal(current(g).balls,0)
  assert.equal(current(g).striker,0)
  assert.equal(current(g).freeHit,true)
  assert.equal(current(g).batting[0].balls,2)
  g=roll(g,'LB')
  assert.equal(current(g).freeHit,false)
  assert.equal(current(g).striker,1)
  g=roll(g,'B')
  const f=current(g)
  assert.equal(f.score,6)
  assert.equal(f.bowling[0].runs,4)
  assert.equal(f.bowling[0].economy,12)
  assert.equal(f.overs,'0.2')
  assert.equal(f.batting[0].runs,0)
  assert.equal(f.striker,0)
})
test('free-hit run out never credits the bowler',()=>{
  const g=roll(roll(start(),'NB'),'W')
  const f=current(g)
  assert.equal(f.events.at(-1).wicket_type,'Run out')
  assert.equal(f.bowling[0].wickets,0)
  assert.equal(f.wickets,1)
  assert.equal(f.striker,2)
})
test('a queued field waits through a free hit including replacement deliveries',()=>{
  let game=roll(start(),'NB')
  const odds=chances(game)
  game={...game,tactics:{...game.tactics,field:'Boundary'}}
  assert.deepEqual(chances(game),odds)
  for(const result of ['WD','NB','WD','0']){
    assert.equal(fieldFor(game).field,'Balanced')
    game=roll(game,result)
    const event=current(game).events.at(-1)
    assert.equal(event.free_hit,true)
    assert.equal(event.field,'Balanced')
  }
  assert.equal(fieldFor(game).field,'Boundary')
  assert.equal(current(roll(game,'0')).events.at(-1).field,'Boundary')
})
test('running stops on the winning run, with the same outcomes in forecasts, commentary and the card',()=>{
  for(const need of [1,2]){
    let game=start()
    if(need===2)game=roll(game,'1')
    while(game.state==='playing')game=roll(game,'0')
    game=startChase(game)
    const odds=new Map(chances(game))
    assert.equal(odds.get('3'),0)
    if(need===1)assert.equal(odds.get('2'),0)
    assert.ok(Math.abs([...odds.values()].reduce((a,b)=>a+b,0)-1)<1e-12)
    // Sample the leading edge of the running outcomes where the old triple was.
    const draw=['WD','NB','B','LB','W','6','4'].reduce((n,o)=>n+odds.get(o),.0001)
    const win=bowl(game,()=>draw), f=current(win)
    assert.equal(result(win).side,'B')
    assert.equal(f.score,need)
    assert.equal(f.events[0].outcome,String(need))
    assert.equal(f.events[0].call,String(need))
    assert.equal(f.batting[0].runs,need)
    assert.equal(f.bowling[0].runs,need)
    assert.equal(snapshot(win).innings[1].score,need)
    for(const boundary of ['4','6'])assert.equal(current(roll(game,boundary)).score,Number(boundary))
    if(need===1)assert.doesNotMatch(current(roll(game,'WD')).events[0].commentary,/again/)
  }
})
test('a maiden excludes byes and leg byes but charges wides and no balls',()=>{
  for(const extra of ['B','LB','WD','NB']){
    let game=roll(start(),extra)
    game={...game,tactics:{...game.tactics,length:'Yorker'}}
    while(current(game).balls<6)game=roll(game,'0')
    const frame=current(game)
    assert.equal(frame.score,1)
    assert.equal(frame.events.at(-1).call,legal(extra)?'maiden':'yorker')
  }
})
test('all-out endings stop on ten wickets and count the full quota for tournament run rates',()=>{
  for(const format of Object.keys(formats)){
    const cup=newCup('Final',format,'League',['MI','CSK','RCB','RR'])
    const fixture=cup.fixtures[0]
    let game=roll(gameFor(cup,fixture),'1')
    for(let innings=0;innings<2;innings++){
      if(innings)game=startChase(game)
      for(let i=0;i<10;i++)game=roll(game,'W')
      const frame=current(game)
      assert.equal(frame.batting.length,11)
      assert.equal(frame.batting.filter(p=>p.out).length,10)
      assert.equal(frame.wickets,10)
      assert.equal(frame.balls,innings?10:11)
      assert.equal(bowl(game),game)
    }
    assert.equal(result(game).margin,'1 run')
    const score=finishFixture(cup,game).fixtures[0].score
    assert.deepEqual(score.map(f=>f.balls),[formats[format]*6,formats[format]*6])
  }
})
test('a winning boundary earns the bat raise in an unscripted chase, including on a replay',()=>{
  const {reaction}=require('../src/components/match/reactions')
  const {showcase}=require('../src/game/engine')
  for(const run of ['4','6']){
    let game={...showcase(),showcase:undefined}
    game=roll(game,run)
    const ordinary=current(game).events[0]
    assert.equal(reaction(ordinary,.96).lift,0)
    assert.equal(reaction({...ordinary,call:'fifty'},.96).lift,1)
    assert.equal(reaction({...ordinary,call:'hundred'},.96).lift,1)
    while(game.state==='playing')game=roll(game,run)
    const last=JSON.parse(JSON.stringify(current(game).events.at(-1)))
    assert.equal(last.cue,undefined)
    assert.equal(last.winningBoundary,true)
    assert.equal(reaction(last,finish),undefined)
    assert.equal(reaction(last,.96).lift,1)
  }
})
test('final ball tie, successful wide and partial chase end exactly once',()=>{
  let g=start()
  for(let i=0;i<30;i++)g=roll(g,'0')
  assert.equal(g.state,'break')
  g=startChase(g)
  const won=roll(g,'WD')
  assert.equal(result(won).side,'B')
  assert.equal(current(won).balls,0)
  assert.equal(current(won).events.length,1)
  assert.equal(bowl(won),won)
  assert.equal(requiredRate(won),undefined)
  for(let i=0;i<30;i++)g=roll(g,'0')
  assert.equal(result(g).winner,'Match tied')
  assert.equal(snapshot(g).margin,'')
})
test('both toss orders, custom openers and over rotations are honoured',()=>{
  const m=quickSetup('CSK','MI','T20')
  m.toss_decision='bowl'
  m.batting_order_b=m.team_b.slice().reverse()
  m.bowling_order_a=m.team_a.slice(4,9).reverse()
  m.bowling_plan_a=m.bowling_order_a.map(p=>({player_id:p.id,overs:4}))
  let g=createGame(m,'swapped',52)
  assert.equal(current(g).teamName,m.team_b_name)
  assert.equal(nextBowler(g).id,m.bowling_order_a[0].id)
  const chosen=options(g).at(-2)
  g=setBowler(g,chosen.id)
  const after=roll(g,'WD')
  assert.equal(current(after).events[0].batter,m.team_b.at(-1).name)
  assert.equal(current(after).events[0].bowler,chosen.name)
  assert.equal(options(after).length,0)
  for(let i=0;i<20;i++){
    g=setBowler(g,options(g).at(-1).id)
    for(let b=0;b<6;b++)g=roll(g,'1')
  }
  const {schedule}=current(g)
  assert.equal(new Set(schedule).size,5)
  assert.ok(schedule.every((id,i)=>id!==schedule[i-1] && schedule.filter(x=>x===id).length===4))
  g=startChase(g)
  assert.equal(current(g).side,'A')
  current(g).score=20
  current(g).balls=60
  assert.equal(requiredRate(g),10.1)
})
test('full seeded match reconciliation across formats, all squads and tactical choices',()=>{
  const {FRANCHISES}=require('../src/data/teams')
  for(const format of Object.keys(formats))for(const [i,team] of FRANCHISES.entries()){
    const away=FRANCHISES.find(f=>f.league===team.league && f!==team)
    const g=createGame(quickSetup(team.id,away.id,format),'run',i*34571)
    const breakTime=advance(g,'innings')
    const end=advance(startChase(breakTime),'innings')
    assert.ok(snapshot(end))
    for(const f of end.innings){
      assert.equal(f.balls,f.events.filter(e=>legal(e.outcome)).length)
      assert.equal(f.score,f.batting.reduce((n,p)=>n+p.runs,0)+Object.values(f.extras).reduce((x,y)=>x+y,0))
      assert.equal(f.score,f.bowling.reduce((n,p)=>n+p.runs,0)+f.extras.B+f.extras.LB)
      assert.equal(f.wickets,f.bowling.reduce((n,p)=>n+p.wickets,0)+f.events.filter(e=>e.wicket_type==='Run out').length)
      assert.ok(f.balls<=formats[format]*6)
      assert.ok(f.schedule.every((x,i)=>x!==f.schedule[i-1]))
      assert.ok(f.events.every(e=>!e.free_hit||!e.is_wicket||e.wicket_type==='Run out'))
    }
  }
})
test('tactics change odds, save and reload reproduce the exact next shot',()=>{
  const g=start()
  const attack=chances({...g,tactics:{...g.tactics,intent:'Attack'}})
  const base=chances(g)
  for(const key of ['6','W'])assert.ok(new Map(attack).get(key)>new Map(base).get(key))
  const once=bowl(g)
  const resume=JSON.parse(JSON.stringify(once))
  assert.deepEqual(current(bowl(resume)).events,current(bowl(once)).events)
  assert.equal(current(g).events.length,0)
})
test('all commentary files are available, with legal trajectories and ten field stations',()=>{
  for(const [k,pack] of Object.entries(lines))pack.forEach((text,i)=>{
    assert.ok(text.length)
    assert.ok(fs.statSync('public/commentary/'+k.replace(' ','-')+'-'+i+'.mp3').size>1500)
  })
  for(const [o] of chances(start())){
    const e=current(roll(start(),o)).events[0]
    assert.equal(field(e).length,10)
    for(let p=0;p<=1;p+=.01)assert.ok(trajectory(e,p).every(Number.isFinite))
    assert.equal(trajectory(e,release)[2],-8.1)
    assert.ok(Math.abs(trajectory(e,contact)[2]-8.15)<.001)
    if(o==='6')assert.ok(Math.abs(trajectory(e,finish)[0])>0)
  }
})
test('daily six-ball chase has a repeatable target and no fabricated first innings',()=>{
  const g=createGame(quickSetup(),'challenge',47,'daily')
  assert.equal(current(g).target,12)
  const win=roll(roll(g,'6'),'6')
  assert.equal(result(win).side,'A')
  assert.equal(snapshot(win),null)
  let fail=g
  for(let i=0;i<6;i++)fail=roll(fail,'0')
  assert.equal(result(fail).side,'B')
})
test('league, knockout and groups all advance to a decided final',()=>{
  for(const mode of ['League','Knockout','Groups']){
    let c=newCup('Season','T5',mode,['CSK','MI','RCB','RR','LSG','SRH','DC','KKR'].slice(0,mode==='League'?4:8))
    for(let i=0;i<35;i++){
      const f=c.fixtures.find(f=>!f.score)
      if(!f) break
      c=finishFixture(c,gameFor(c,f))
    }
    assert.equal(c.fixtures.at(-1).stage,'Final')
    assert.ok(c.fixtures.at(-1).winner)
  }
})


test('the English booth covers every squad, bowler and final-over equation',()=>{
  const {leadIn}=require('../src/game/audio')
  const {ALL_PLAYERS}=require('../src/data/players')
  function exists(key){assert.ok(fs.statSync('public/commentary/'+key+'-0.mp3').size>1500,key)}
  for(const p of ALL_PLAYERS){
    exists('bat-'+p.id)
    if(p.bowl_type)exists('bowl-'+p.id)
  }
  const first=advance(start(),'innings')
  const chase=startChase(first)
  let g=chase
  for(let i=0;i<24;i++)g=roll(g,'0')
  for(let n=1;n<=36;n++){
    current(g).target=n
    assert.equal(leadIn(g),'chase-'+n)
    exists(leadIn(g))
  }
  for(let i=0;i<5;i++)g=roll(g,'0')
  for(let n=1;n<=6;n++){
    current(g).target=n
    assert.equal(leadIn(g),'last-'+n)
    exists(leadIn(g))
  }
  assert.equal(leadIn(roll(g,'NB')),'free')
})

test('reactions allow enough time to finish a shot without shifting contact',()=>{
  const {actionTimes,playback}=require('../src/game/flight')
  for (const o of ['0','1','2','3','4','6','W','NB','WD']){
    const e=current(roll(start(),o)).events[0]
    const {approach,hit,outfield,total}=actionTimes(e)
    assert.ok(Math.abs(playback(e,approach/total)-release)<.0001)
    assert.ok(Math.abs(playback(e,hit/total)-contact)<.0001)
    assert.ok(Math.abs(playback(e,(hit+outfield)/total)-finish)<.0001)
    assert.equal(playback(e,0),0)
    assert.equal(playback(e,1),1)
    for(let i=1;i<=100;i++)assert.ok(playback(e,i/100)>playback(e,(i-1)/100))
    if(e.is_wicket||e.runs>=4)assert.ok(total-hit-outfield>=1.69)
  }
})

test('simulating a started fixture closes that exact match, including its existing deliveries',()=>{
  const cup=newCup('Season','T5','League',['CSK','MI','RCB','RR'])
  const game=bowl(gameFor(cup,cup.fixtures[0]))
  let finished
  const next=finishFixture(cup,game,end=>{finished=end})
  assert.equal(finished.id,game.id)
  assert.equal(finished.state,'complete')
  assert.deepEqual(finished.innings[0].events[0],current(game).events[0])
  assert.deepEqual(next.fixtures[0].score.map(f=>f.runs),finished.innings.map(f=>f.score))
})

test('three final-over takes score the rehearsed sequence and ten playable chases use the live engine',()=>{
  const {showcase}=require('../src/game/engine')
  const {leadIn}=require('../src/game/audio')
  const {takes}=require('../src/game/showcase')
  const cues=require('../src/data/showcase.json')
  for(const {id} of cues)assert.ok(fs.statSync('public/commentary/show-'+id+'-0.mp3').size>5000)
  for(const ending of takes){
    let g=showcase(ending)
    const intros=[]
    for(let i=0;i<6;i++){
      intros.push(leadIn(g))
      g=bowl(g)
    }
    const f=current(g)
    assert.equal(g.state,'complete')
    assert.equal(f.balls,6)
    assert.deepEqual(intros,['show-start',undefined,undefined,undefined,'show-pressure','show-last'])
    assert.deepEqual(f.events.map(e=>e.cue),['yorker','drive','single','bowled','square',ending])
    assert.deepEqual(f.events.map(e=>e.batter),[0,0,0,1,2,0].map(i=>f.batting[i].name))
    assert.deepEqual(f.events.map(e=>e.score),[0,4,5,5,6,{win:12,catch:6,saved:8}[ending]])
    assert.equal(f.wickets,ending==='catch'?2:1)
    assert.equal(result(g).side,ending==='win'?'A':'B')
  }
  const endings=new Set()
  for(let seed=201;seed<211;seed++){
    const end=advance({...showcase(),seed,initialSeed:seed,showcase:undefined},'innings')
    assert.equal(end.state,'complete')
    assert.ok(current(end).events.every(e=>!e.cue))
    endings.add(current(end).score)
  }
  assert.ok(endings.size>1)
})

test('release speed, bounce, bat and crossing the rope agree with the sampled path',()=>{
  const {showcase}=require('../src/game/engine')
  const {deliveryPhysics,deliveryTrace,decisionTime}=require('../src/game/flight')
  const balls=current(advance(showcase(),'innings')).events
  const base=balls[1]
  const slow=deliveryPhysics({...base,speed_kmh:85,spin:true})
  const fast=deliveryPhysics({...base,speed_kmh:145})
  assert.ok(slow.time>.65&&slow.time<.9)
  assert.ok(fast.time>.4&&fast.time<.5)
  assert.ok(slow.time>fast.time*1.5)
  for(const e of balls){
    const {landAt,height}=deliveryPhysics(e)
    assert.ok(Math.abs(trajectory(e,landAt)[1]-.036)<.00001)
    assert.ok(Math.abs(trajectory(e,contact)[1]-height)<.00001)
    const trace=deliveryTrace(e)
    assert.equal(deliveryTrace(e,release-.001).length,0)
    assert.deepEqual(trace.at(-1),trajectory(e,contact))
    if(e.runs>=4){
      const [x,,z]=trajectory(e,decisionTime(e))
      assert.ok(Math.abs(Math.hypot(x,z)-66)<1e-5)
    }
  }
})

test('WPL weights apply only to two tagged XIs in a full T20 and respect the winning run',()=>{
  for(const format of ['T5','T10','T20','ODI']){
    const game=createGame(quickSetup('MIW','DCW',format),'weights',71)
    const legacy=structuredClone(game)
    for(const p of [...legacy.setup.team_a,...legacy.setup.team_b])delete p.roster_league
    const mixed=structuredClone(game)
    mixed.setup.team_b[10].roster_league='IPL'
    assert.deepEqual(chances(mixed),chances(legacy))
    if(format!=='T20'){
      assert.deepEqual(chances(game),chances(legacy))
      continue
    }
    const w=Object.fromEntries(chances(game)), old=Object.fromEntries(chances(legacy))
    assert.ok(w['4']>old['4']&&w['6']<old['6']&&w['2']<old['2']&&w.WD<old.WD)
    const chase=startChase(advance(game,'innings'))
    current(chase).target=1
    const last=Object.fromEntries(chances(chase))
    assert.equal(last['2']+last['3'],0)
    assert.ok(Math.abs(Object.values(last).reduce((s,p)=>s+p,0)-1)<1e-10)
    assert.equal(current(roll(chase,'1')).score,1)
    assert.equal(current(roll(chase,'4')).score,4)
  }
})
