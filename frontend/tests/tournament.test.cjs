global.self=global
global.React=require('react')
const test=require('node:test')
const assert=require('node:assert/strict')
const {create,act}=require('react-test-renderer')
const {AppRouterContext}=require('next/dist/shared/lib/app-router-context.shared-runtime')
const Tournament=require('../src/app/tournament/page').default
const {finishFixture,gameFor,loadCup,newCup,storeCup}=require('../src/game/cup')
const {persisted,remember}=require('../src/game/save')
const {bowl,current}=require('../src/game/engine')

const data=new Map()
const storage={getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)}
test.beforeEach(()=>{data.clear();global.localStorage={...storage}})
const createCup=()=>newCup('County Cup','T5','League',['CSK','MI','DC','GT'])

function mount(t){
  let view,route
  const router={push:url=>{route=url}}
  act(()=>{view=create(React.createElement(AppRouterContext.Provider,{value:router},React.createElement(Tournament)))})
  t.after(()=>act(()=>view.unmount()))
  const click=label=>act(()=>view.root.findAllByType('button').find(b=>b.children.join('')===label).props.onClick())
  return {click,view,route:()=>route}
}

test('a stale tournament page reloads a newly scored fixture before allowing further simulation',t=>{
  const cup=createCup()
  storeCup(cup)
  const {click,view}=mount(t)
  const scored=finishFixture(cup,gameFor(cup,cup.fixtures[0]))
  storeCup(scored)
  click('Simulate round')
  assert.match(view.root.findByProps({role:'alert'}).children.join(''),/changed in another tab/)
  assert.deepEqual(loadCup(),scored)
  click('Simulate round')
  const updated=loadCup()
  assert.deepEqual(updated.fixtures[0],scored.fixtures[0])
  assert.equal(updated.fixtures.filter(f=>f.score).length,6)
  assert.equal(updated.fixtures.at(-1).stage,'Final')
  assert.equal(view.root.findAllByProps({role:'alert'}).length,0)
})

test('an older bracket cannot reopen or overwrite a replacement cup',t=>{
  storeCup(createCup())
  const {click,route}=mount(t)
  const fresh={...createCup(),name:'New Cup'}
  storeCup(fresh)
  click('Play')
  assert.equal(route(),undefined)
  assert.deepEqual(loadCup(),fresh)
  click('Play')
  assert.equal(route(),'/match/'+fresh.fixtures[0].id)
})

test('a saved delivery arriving during simulation prevents publishing a conflicting result',t=>{
  const cup=createCup()
  storeCup(cup)
  const fixture=cup.fixtures[0]
  const game=gameFor(cup,fixture)
  assert.ok(remember(game))
  const {click,view}=mount(t)
  const key='quickcric.tv.'+fixture.id
  let reads=0
  localStorage.getItem=k=>{
    if(k===key&&++reads===2)storage.setItem(k,JSON.stringify(bowl(game)))
    return storage.getItem(k)
  }
  click('Simulate')
  assert.match(view.root.findByProps({role:'alert'}).children.join(''),/changed in another tab/)
  assert.deepEqual(loadCup(),cup)
  assert.equal(current(persisted(game.id)).events.length,1)
  click('Simulate')
  assert.equal(persisted(game.id).state,'complete')
  assert.ok(loadCup().fixtures[0].score)
})

test('a cup created without writable storage can still simulate the round in memory',t=>{
  localStorage.setItem=()=>{throw Error('Storage disabled')}
  const {view,click,route}=mount(t)
  click('Create fixtures')
  click('Play')
  assert.equal(route(),undefined)
  click('Simulate round')
  assert.equal(loadCup(),null)
  assert.match(view.root.findByProps({role:'alert'}).children.join(''),/storage unavailable/)
  assert.equal(view.root.findAllByType('button').filter(b=>b.children.join('')==='Play').length,1)
})

test('temporary loss of storage access keeps the current cup on screen for retry',t=>{
  const cup=createCup()
  storeCup(cup)
  const {click,view}=mount(t)
  localStorage.getItem=()=>{throw Error('Denied')}
  click('Simulate')
  assert.equal(view.root.findByType('h1').children.join(''),cup.name)
  assert.match(view.root.findByProps({role:'alert'}).children.join(''),/read the saved cup/)
  localStorage.getItem=storage.getItem
  assert.deepEqual(loadCup(),cup)
  click('Simulate')
  assert.ok(loadCup().fixtures[0].score)
})

test('simulation refuses to score a fresh fixture opened by another tab during the round',t=>{
  const cup=createCup()
  storeCup(cup)
  const {click,view}=mount(t)
  const fixture=cup.fixtures[0]
  const key='quickcric.tv.'+fixture.id
  let reads=0
  localStorage.getItem=k=>{
    if(k===key&&++reads===2)storage.setItem(k,JSON.stringify(bowl(gameFor(cup,fixture))))
    return storage.getItem(k)
  }
  click('Simulate round')
  assert.match(view.root.findByProps({role:'alert'}).children.join(''),/changed in another tab/)
  assert.deepEqual(loadCup(),cup)
  assert.equal(current(persisted(fixture.id)).events.length,1)
})

test('a failed replay write cannot publish a simulated result even when the smaller cup would fit',t=>{
  const cup=createCup()
  storeCup(cup)
  const fixture=cup.fixtures[0]
  const key='quickcric.tv.'+fixture.id
  assert.ok(remember(bowl(gameFor(cup,fixture))))
  const {view,click}=mount(t)
  localStorage.setItem=(k,value)=>{
    if(k===key)throw Error('Quota exceeded')
    storage.setItem(k,value)
  }
  click('Simulate')
  assert.match(view.root.findByProps({role:'alert'}).children.join(''),/Could not save the match result/)
  assert.deepEqual(loadCup(),cup)
  assert.equal(JSON.parse(data.get(key)).state,'playing')
  localStorage.setItem=storage.setItem
  click('Simulate')
  assert.equal(JSON.parse(data.get(key)).state,'complete')
  assert.ok(loadCup().fixtures[0].score)
  assert.equal(view.root.findAllByProps({role:'alert'}).length,0)
})
