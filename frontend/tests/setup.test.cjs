const test=require('node:test')
const assert=require('node:assert/strict')
global.self=global
global.React=require('react')
const h=React.createElement
const {create,act}=require('react-test-renderer')
const {AppRouterContext}=require('next/dist/shared/lib/app-router-context.shared-runtime')
const {PathnameContext}=require('next/dist/shared/lib/hooks-client-context.shared-runtime')
const memory=new Map()
global.sessionStorage=global.localStorage={
  getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)
}
global.window={matchMedia:()=>({matches:true}),addEventListener(){},removeEventListener(){}}
global.fetch=async()=>{throw Error('offline')}
const {useSetupStore:store}=require('../src/lib/store')
const {SetupGate}=require('../src/components/setup/WizardShell')
const {availableStage,fillLineups,squadIssue,stages}=require('../src/components/setup/plan')
const {formats,quickSetup,advance,current,createGame,startChase,nextBowler}=require('../src/game/engine')
const {kits,matchKits}=require('../src/game/kits')
const {teamRoles}=require('../src/game/roles')
const {persisted}=require('../src/game/save')
const draft=()=>store.getState().setup

test('format, side and order edits invalidate only the dependent stages',()=>{
  const s=fillLineups(quickSetup())
  assert.equal(availableStage({}),0)
  assert.equal(availableStage({...s,team_a:s.team_a.slice(1)}),1)
  assert.match(squadIssue({...s,team_b_name:'  '+s.team_a_name.toUpperCase()}),/different/)
  assert.match(squadIssue({...s,team_b:[...s.team_b.slice(1),{...s.team_a[0],id:'other'}]}),/once/)
  assert.equal(availableStage({...s,captain_b:s.team_a[1]}),2)
  assert.equal(availableStage({...s,batting_order_a:Array(11).fill(s.team_a[0])}),3)
  assert.equal(availableStage({...s,bowling_plan_b:[{player_id:s.team_b[0].id,overs:5}]}),4)
  assert.equal(availableStage({...s,bowling_order_a:[]}),5)
  assert.equal(availableStage(s),7)
  store.setState({setup:s})
  store.getState().setFormat('ODI',50)
  assert.equal(availableStage(draft()),4)
  assert.deepEqual(draft().bowling_order_b,[])
  assert.deepEqual(fillLineups(draft()).batting_order_a,s.batting_order_a)
  store.getState().setTeamB(s.team_b.slice(1))
  assert.equal(availableStage(draft()),1)
  assert.equal(draft().captain_b,null)
  assert.equal(draft().vice_captain_b,null)
  assert.equal(draft().keeper_b,null)
  assert.deepEqual(draft().captain_a,s.captain_a)
  assert.deepEqual(draft().vice_captain_a,s.vice_captain_a)
  assert.deepEqual(draft().keeper_a,s.keeper_a)
})

test('legacy XIs get distinct leaders and free keepers without changing a valid plan',()=>{
  const setup=fillLineups(quickSetup())
  const captain=setup.captain_a
  assert.equal(availableStage({...setup,vice_captain_a:captain}),2)
  assert.equal(availableStage({...setup,keeper_a:setup.team_b[0]}),2)
  const legacy={...setup,vice_captain_a:undefined,keeper_a:undefined}
  const specialist=setup.keeper_a
  const bowler=setup.bowling_order_a[0]
  legacy.bowling_plan_a=legacy.bowling_plan_a.map(x=>x.player_id===bowler.id?{...x,player_id:specialist.id}:x)
  legacy.bowling_order_a=legacy.bowling_order_a.map(p=>p===bowler?specialist:p)
  assert.equal(availableStage(legacy),7)
  const s=fillLineups(legacy)
  assert.notEqual(s.vice_captain_a.id,s.captain_a.id)
  assert.notEqual(s.keeper_a.id,specialist.id)
  assert.deepEqual(s.bowling_plan_a,legacy.bowling_plan_a)
  assert.deepEqual(s.bowling_order_a,legacy.bowling_order_a)
  assert.equal(availableStage({...s,keeper_a:specialist}),4)
})

test('every format supports two legal innings, including when only part-time bowlers are available',()=>{
  for(const format of Object.keys(formats))for(const [a,b] of [['MI','CSK'],['MIW','DCW']]){
    const setup=quickSetup(a,b,format)
    setup.team_a=setup.team_a.map(p=>({...p,role:'Batter'}))
    const s=fillLineups(setup)
    assert.equal(availableStage(s),7)
    for(const side of ['A','B']){
      const {captain,viceCaptain,keeper}=teamRoles(s,side)
      assert.notEqual(captain.id,viceCaptain.id)
      assert.equal(keeper.role,side==='A'?'Batter':'WK-Batter')
      assert.ok(!(side==='A'?s.bowling_plan_a:s.bowling_plan_b).some(p=>p.player_id===keeper.id))
    }
    const game=createGame(s,'setup',123)
    const chase=startChase(advance(game,'innings'))
    for(const [g,plan] of [[game,s.bowling_plan_b],[chase,s.bowling_plan_a]]){
      const {schedule}=current(g)
      assert.equal(schedule.length,formats[format])
      assert.ok(schedule.every((id,i)=>id!==schedule[i-1]))
      for(const {player_id,overs} of plan)assert.equal(schedule.filter(id=>id===player_id).length,overs)
    }
    assert.equal(advance(chase,'innings').state,'complete')
  }
})

test('similar shirts get a change strip and custom kits follow the team through the chase',()=>{
  const fixture=quickSetup('PBKS','RCB')
  const clash=matchKits(fixture)
  assert.equal(clash.changed,true)
  assert.notEqual(clash.A,clash.B)
  assert.deepEqual(matchKits({...fixture,kit_a:'Jade',kit_b:'Pink'}),{A:kits.Jade,B:kits.Pink,changed:false})
  const home=createGame({...fixture,kit_a:'Gold',kit_b:'Gold'},'kits',219)
  const chase=startChase(advance(home,'innings'))
  assert.equal(matchKits(home.setup)[current(home).side],kits.Gold)
  assert.equal(matchKits(chase.setup)[current(chase).side],kits.Royal)
})

function wizard(t){
  store.getState().reset()
  let view,route
  const router={push:link=>{route=link},replace:link=>{route=link},prefetch(){}}
  const render=step=>{
    const path=stages[step][1]
    assert.equal(route,path)
    const Page=require('../src/app'+path+'/page').default
    const content=h(AppRouterContext.Provider,{value:router},
      h(PathnameContext.Provider,{value:path},h(SetupGate,null,h(Page))))
    act(()=>{if(view)view.update(content);else view=create(content)})
  }
  t.after(()=>act(()=>view?.unmount()))
  const button=label=>view.root.findAllByType('button').find(b=>b.props['aria-label']===label||
    b.children.filter(x=>typeof x==='string').join('').trim()===label)
  const click=label=>{
    const el=button(label)
    assert.ok(el,'Missing button '+label)
    assert.ok(!el.props.disabled,label+' disabled')
    act(()=>el.props.onClick())
  }
  const change=(element,value)=>act(()=>element.props.onChange({target:{value,checked:value}}))
  const find=props=>view.root.findByProps(props)
  const next=(label,step)=>{ click(label); render(step) }
  const flip=async(wins)=>{
    const rng=Math.random
    Math.random=()=>wins?.1:.9
    try {
      click('Heads')
      await act(async()=>{await new Promise(resolve=>setTimeout(resolve,10))})
    } finally {Math.random=rng}
  }
  const launch=()=>{
    click('Start match')
    assert.match(route,/^\/match\//)
    return persisted(route.slice(7))
  }
  router.push('/setup/toss')
  render(7)
  assert.equal(route,'/setup')
  render(0)
  return {render,find,button,click,change,next,flip,launch,root:()=>view.root}
}

test('offline fixture to review, camera, winning toss, launch and first over',async t=>{
  const {click,next,find,change,flip,launch,root}=wizard(t)
  change(find({id:'setup-ground'}),'s3')
  assert.equal(draft().pitch,'seam')
  change(find({id:'setup-pitch'}),'dusty')
  next('Build teams',1)
  click('WPL · MI-W vs DC-W')
  const profiles=root().findAllByProps({'aria-label':'In-game player statistics'})
  assert.equal(profiles.length,22)
  assert.equal(profiles[0].findAllByType('dd')[0].children[0],String(draft().team_a[0].bat_avg))
  change(root().findAllByType('select')[0],'Jade')
  next('Auto-fill & review',6)
  click('Player')
  change(find({type:'checkbox'}),true)
  next('Go to toss',7)
  await flip(true)
  click('Bowl first')
  const g=launch()
  assert.equal(current(g).side,'B')
  assert.equal(g.setup.pitch,'dusty')
  assert.equal(g.setup.opening_camera,'Player')
  assert.equal(g.setup.pause_after_over,true)
  assert.equal(g.setup.keeper_a.role,'WK-Batter')
  assert.equal(g.setup.keeper_b.role,'WK-Batter')
  assert.notEqual(g.setup.captain_b.id,g.setup.vice_captain_b.id)
  assert.equal(matchKits(g.setup).A,kits.Jade)
  assert.equal(nextBowler(g).id,g.setup.bowling_order_a[0].id)
  assert.equal(current(advance(g,'over')).balls,6)
})

test('a full tab store keeps the previous draft and allows setup, toss and match launch in memory',async t=>{
  const {next,click,find,flip,launch,root}=wizard(t)
  const before=memory.get('quickcric-setup')
  const write=sessionStorage.setItem
  t.after(()=>{sessionStorage.setItem=write})
  sessionStorage.setItem=(key,value)=>{
    if(key==='quickcric-setup')throw new DOMException('Full','QuotaExceededError')
    write(key,value)
  }
  act(()=>find({children:'T5'}).parent.props.onClick())
  next('Build teams',1)
  assert.match(find({className:'setup-unsaved'}).children.join(''),/refresh/)
  click('IPL · MI vs CSK')
  next('Auto-fill & review',6)
  next('Go to toss',7)
  await flip(true)
  click('Bat first')
  const game=launch()
  assert.equal(game.setup.total_overs,5)
  assert.equal(current(game).side,'A')
  assert.equal(memory.get('quickcric-setup'),before)
  sessionStorage.setItem=write
  act(()=>store.getState().setToss('A','bowl'))
  assert.equal(root().findAllByProps({className:'setup-unsaved'}).length,0)
  assert.deepEqual(JSON.parse(memory.get('quickcric-setup')).state.setup,JSON.parse(JSON.stringify(draft())))
})

test('private browsing can deny session storage at hydration and through a lost toss',async t=>{
  const {next,click,find,flip,launch}=wizard(t)
  const original=Object.getOwnPropertyDescriptor(global,'sessionStorage')
  Object.defineProperty(global,'sessionStorage',{configurable:true,get(){throw new DOMException('Blocked','SecurityError')}})
  t.after(()=>Object.defineProperty(global,'sessionStorage',original))
  await act(async()=>{await store.persist.rehydrate()})
  next('Build teams',1)
  click('WPL · MI-W vs DC-W')
  next('Auto-fill & review',6)
  next('Go to toss',7)
  await flip(false)
  assert.equal(find({className:'setup-unsaved'}).props.role,'status')
  assert.equal(launch().setup.toss_winner,'B')
})

test('manual setup retains both orders, adjusts allocations and lets the opposition win the toss',async t=>{
  const {click,next,change,find,root,button,flip,launch}=wizard(t)
  next('Build teams',1)
  assert.equal(button('Choose roles').props.disabled,true)
  click('IPL · MI vs CSK')
  next('Choose roles',2)
  const {team_a:a,team_b:b}=draft()
  change(find({id:'captain-A'}),a[1].id)
  assert.equal(find({id:'viceCaptain-A'}).props.value,a[0].id)
  assert.equal(find({id:'viceCaptain-A'}).findAllByType('option')[1].props.disabled,true)
  change(find({id:'captain-A'}),a[2].id)
  change(find({id:'captain-B'}),b[3].id)
  change(find({id:'viceCaptain-B'}),b[1].id)
  change(find({id:'keeper-B'}),b[1].id)
  next('Batting order',3)
  change(find({'aria-label':a[2].name+' position'}),'0')
  next('Allocate overs',4)
  const [from]=draft().bowling_plan_b
  assert.equal(button('Add over to '+b[1].name),undefined)
  const to=b.find(p=>p!==draft().keeper_b&&!draft().bowling_plan_b.some(x=>p.id===x.player_id))
  click('Remove over from '+b.find(p=>p.id===from.player_id).name)
  assert.equal(button('Bowling order').props.disabled,true)
  click('Add over to '+to.name)
  next('Bowling order',5)
  change(find({'aria-label':to.name+' position'}),'0')
  next('Review match',6)
  const badges=root().findAllByType('b').map(x=>x.children.join('').trim())
  for(const role of ['(C)','(VC)','(WK)'])assert.equal(badges.filter(x=>x===role).length,2)
  next('Go to toss',7)
  await flip(false)
  assert.equal(button('Bat first'),undefined)
  const g=launch()
  assert.equal(g.setup.toss_winner,'B')
  assert.equal(g.setup.toss_decision,'bowl')
  assert.equal(g.setup.captain_a.id,a[2].id)
  assert.equal(g.setup.captain_b.id,b[3].id)
  assert.equal(g.setup.keeper_a.id,a[2].id)
  assert.equal(g.setup.vice_captain_b.id,b[1].id)
  assert.equal(g.setup.keeper_b.id,b[1].id)
  assert.equal(current(g).batting[0].name,a[2].name)
  assert.equal(nextBowler(g).id,to.id)
})

test('keyboard team search blocks overlapping squads and supports replacing a single player',t=>{
  const {next,root,button,click,change}=wizard(t)
  next('Build teams',1)
  const search=(box,term)=>{
    change(box,term)
    const press=key=>act(()=>box.props.onKeyDown({key,preventDefault(){}}))
    press('ArrowDown')
    press('Enter')
  }
  const boxes=()=>root().findAllByProps({role:'combobox'})
  search(boxes()[0],'Chennai')
  assert.equal(draft().team_a.length,11)
  search(boxes()[1],'Chennai')
  assert.equal(draft().team_b,undefined)
  assert.equal(root().findByProps({role:'option'}).props.disabled,true)
  search(boxes()[1],'Kolkata')
  assert.equal(draft().team_b.length,11)
  const original=draft().team_a[0]
  click('Remove '+original.name)
  assert.equal(button('Choose roles').props.disabled,true)
  search(boxes()[0],original.name)
  assert.equal(draft().team_a.at(-1).id,original.id)
  assert.equal(button('Choose roles').props.disabled,false)
})

test('phone Enter selects an unambiguous team and respects overlapping squads and composition',t=>{
  const {next,find,change}=wizard(t)
  next('Build teams',1)
  const home=find({'aria-label':'Your XI team search'})
  const away=find({'aria-label':'Opposition team search'})
  const enter=(box,isComposing=false)=>act(()=>box.props.onKeyDown({key:'Enter',nativeEvent:{isComposing},preventDefault(){}}))
  change(home,'IPL')
  enter(home)
  assert.equal(draft().team_a,undefined)
  change(home,'Chennai')
  enter(home,true)
  assert.equal(draft().team_a,undefined)
  enter(home)
  assert.equal(draft().team_a.length,11)
  change(away,'Chennai')
  enter(away)
  assert.equal(draft().team_b,undefined)
  change(away,'Kolkata')
  enter(away)
  assert.equal(draft().team_b.length,11)
})
