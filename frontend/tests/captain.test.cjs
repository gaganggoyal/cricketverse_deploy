global.self=global
const test=require('node:test')
const assert=require('node:assert/strict')
global.React=require('react')
const {create,act}=require('react-test-renderer')
const {Arena}=require('../src/components/arena/Arena')
const {createGame,quickSetup,current,bowl,chances,nextBowler,phaseOf,fieldFor}=require('../src/game/engine')
const {fieldingPlan}=require('../src/components/match/fielding')
const {field}=require('../src/game/flight')
const {persisted}=require('../src/game/save')
const memory=new Map()
test.beforeEach(()=>memory.clear())
let tick
global.requestAnimationFrame=fn=>{tick=fn;return 1}
global.cancelAnimationFrame=()=>{tick=null}
global.localStorage={setItem:(key,value)=>memory.set(key,value),getItem:key=>memory.get(key),removeItem:key=>memory.delete(key)}
global.window={matchMedia:()=>({matches:true}),addEventListener(){},removeEventListener(){}}
global.document={addEventListener(){},removeEventListener(){}}
global.Audio=class {pause(){} async play(){}}
global.fetch=async()=>({ok:true,json:async()=>({user:null})})

function mount(t,game){
  let view
  act(()=>{view=create(React.createElement(Arena,{initial:game,navigate(){}}))})
  t.after(()=>act(()=>{view.unmount()}))
  const find=props=>view.root.findByProps(props)
  const click=(label,group)=>act(()=>{
    const area=group?find({'aria-label':group}):view.root
    const button=area.findAllByType('button').find(b=>b.props['aria-label']===label||b.children.filter(c=>typeof c==='string').join('').trim()===label)
    assert.ok(button,'Missing '+label)
    assert.ok(!button.props.disabled,label+' was disabled')
    button.props.onClick()
  })
  click('Tactics')
  const bowler=()=>find({id:'qc-bowler'})
  const hold=()=>act(()=>find({type:'checkbox'}).props.onChange({target:{checked:true}}))
  const finish=()=>act(()=>tick(performance.now()+20000))
  return {click,find,bowler,hold,finish,read:()=>persisted(game.id)}
}
function dots(count,seed=198){
  let game=createGame(quickSetup(),'captain',seed)
  for(let i=0;i<count;i++)game=bowl(game,()=>.99)
  return game
}

test('the preset preview follows the same field and powerplay as the match without drawing a result',t=>{
  const game=dots(0)
  const {read,click,find,bowler}=mount(t,game)
  for(let i=0;i<2;i++){
    for(const label of ['Boundary','Balanced','Catching']){
      click(label,'Field placement')
      const state=read()
      assert.equal(state.tactics.field,label)
      const expected=field(state.tactics,phaseOf(state)==='Powerplay')
      const outside=expected.filter(([x,,z])=>Math.hypot(x,z)>27).length
      const map=find({'aria-label':label+' field, '+outside+' outside the circle'})
      assert.deepEqual(map.findAllByProps({className:'qc-plan-fielder'}).map(x=>x.props.style.transform),
        expected.map(([x,,z])=>'translate('+x+'px,'+-z+'px)'))
      if(!i)assert.equal(outside,2)
    }
    if(!i){
      assert.equal(read().seed,game.seed)
      assert.deepEqual(current(read()).events,[])
      const alternative=bowler().findAllByType('option').find(o=>o.props.value!==nextBowler(game).id)
      act(()=>bowler().props.onChange({target:{value:alternative.props.value}}))
      assert.equal(nextBowler(read()).id,alternative.props.value)
      click('Over')
      click('Over')
      assert.equal(phaseOf(read()),'Middle overs')
      click('Tactics')
    }
  }
})

test('the striker overlay shows only scoring shots and the estimates follow the engine including free hits',t=>{
  const game=bowl(bowl(dots(0),()=>.24),()=>.033)
  assert.equal(current(game).freeHit,true)
  const {read,click,find,bowler}=mount(t,game)
  assert.equal(bowler().props.disabled,true)
  const lines=()=>find({className:'qc-plan-map'}).findAllByType('line')
  assert.equal(lines().length,1)
  click('Show striker’s recent scoring shots')
  assert.equal(lines().length,0)
  assert.equal(find({className:'qc-plan-pressure'}).findByType('b').children[0],'Free hit · ')
  for(const label of ['Attack','Yorker','Catching']){
    click(label)
    const odds=new Map(chances(read()))
    const expected=[odds.get('4')+odds.get('6'),odds.get('1'),odds.get('W'),odds.get('WD')]
    assert.deepEqual(find({className:'qc-plan-odds'}).findAllByType('dd').map(n=>n.children.join('')),
      expected.map(n=>(100*n).toFixed(1)+'%'))
  }
  assert.equal(read().seed,game.seed)
  assert.deepEqual(current(read()).events,current(game).events)
  assert.equal(read().tactics.field,'Catching')
  assert.equal(find({'aria-label':'Balanced field, 2 outside the circle'}).type,'svg')
  assert.match(find({className:'qc-plan-field'}).findByProps({role:'status'}).children.join(''),/Balanced stays for the free hit/)
})

test('ODI and short-format fields respect the phase limit, including adjusted sweeper positions',()=>{
  const outside=points=>points.filter(([x,,z])=>Math.hypot(x,z)>27).length
  for(const [format,over,limit] of [['T5',0,2],['T10',3,5],['T20',5,2],['T20',6,5],
    ['ODI',9,2],['ODI',10,4],['ODI',39,4],['ODI',40,5]]){
    let game=createGame(quickSetup('MI','CSK',format),'limits',182)
    for(let i=0;i<over*6;i++)game=bowl(game,()=>.99)
    for(const preset of ['Boundary','Catching','Balanced']){
      const state={...game,tactics:{...game.tactics,field:preset}}
      const plan=fieldFor(state)
      assert.equal(plan.outsideLimit,limit)
      if(preset==='Boundary')assert.equal(outside(field(plan)),limit)
      const e=current(bowl(state)).events.at(-1)
      assert.deepEqual(field(e),field(plan))
      for(let i=0;i<16;i++){
        const angle=i*Math.PI/8
        const caught={...e,outcome:'W',wicket_type:'Caught',is_wicket:true,runs:0,landing:{x:56*Math.sin(angle),z:56*Math.cos(angle)}}
        const play=fieldingPlan(caught,phaseOf(game)==='Powerplay')(0)
        const before=field(caught)
        before[play.index]=play.position.asArray()
        assert.ok(outside(before)<=limit,format+' over '+(over+1)+' '+preset)
      }
    }
  }
})

test('an over pause survives a sixth-ball six and automatic replay, then unlocks the next bowler',t=>{
  const game=dots(5,2350)
  const {read,click,find,bowler,hold,finish}=mount(t,game)
  click('TV')
  hold()
  click('Live')
  click('Play')
  finish()
  assert.equal(current(read()).score,6)
  assert.equal(find({className:'qc-live replay'}).children[0],'Action replay')
  assert.equal(bowler().props.disabled,true)
  finish()
  assert.equal(current(read()).balls,6)
  assert.equal(bowler().props.disabled,false)
  assert.ok(bowler().findAllByType('option').every(o=>o.props.value!==nextBowler(game).id))
  click('Play')
  click('Skip')
  assert.equal(current(read()).events.length,7)
})

test('a sixth-ball wide keeps autoplay running and a mid-ball change only applies to the following delivery',t=>{
  const {read,click,bowler,hold,finish}=mount(t,dots(5,1972))
  hold()
  click('Play')
  click('Boundary','Field placement')
  finish()
  const sixth=current(read()).events.at(-1)
  assert.equal(sixth.outcome,'WD')
  assert.equal(sixth.field,'Balanced')
  assert.equal(bowler().props.disabled,true)
  click('Pause')
  click('Next ball')
  click('Skip')
  assert.equal(current(read()).events.at(-1).field,'Boundary')
})

test('the innings break takes priority over over-end pauses and the chase starts with the right target',t=>{
  const {click,find,hold,read,finish}=mount(t,dots(29,2350))
  hold()
  click('Play')
  finish()
  assert.equal(read().state,'break')
  assert.equal(tick,null)
  click('Start chase')
  click('Tactics')
  assert.equal(find({className:'qc-plan-pressure'}).children.join(''),`Need ${read().innings[0].score+1} off 30`)
})
