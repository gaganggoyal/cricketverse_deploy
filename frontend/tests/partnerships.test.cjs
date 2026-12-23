const test=require('node:test')
const assert=require('node:assert/strict')
global.React=require('react')
const {create,act}=require('react-test-renderer')
const {advance,bowl,chances,createGame,current,overs,quickSetup,showcase,startChase}=require('../src/game/engine')
const {partnerships}=require('../src/game/partnerships')
const {Analysis}=require('../src/components/arena/Analysis')
const {Tracking}=require('../src/components/arena/Tracking')

function deliver(g,outcome){
  let p=0
  for(const [key,chance] of chances(g)){
    if(key===outcome){
      const next=bowl(g,()=>p+chance/2)
      assert.equal(current(next).events.at(-1).outcome,outcome)
      return next
    }
    p+=chance
  }
  assert.fail(outcome)
}

test('partnerships split wickets at over ends and retain repeated ball labels, legal balls and individual contributions',()=>{
  const game=createGame(quickSetup(),'score',754)
  assert.deepEqual(partnerships(current(game)),[])
  const f=current(['WD','NB','B','LB','1','4','0','W','W','WD'].reduce(deliver,game))
  const [open,duck,live]=partnerships(f)
  assert.deepEqual(open.events.map(e=>e.label),['0.1','0.1','0.1','0.2','0.3','0.4','0.5','0.6'])
  assert.deepEqual(open.pair.map(b=>[b.runs,b.balls]),[[1,3],[4,4]])
  assert.deepEqual([open.runs,open.balls,open.extras,open.end],[9,6,4,'9/1 · 1.0 ov'])
  assert.deepEqual([duck.runs,duck.balls,duck.end],[0,1,'9/2 · 1.1 ov'])
  assert.deepEqual([live.runs,live.balls,live.extras,live.end],[1,0,1,'10/2 · 1.1 ov'])
  assert.equal(live.pair[0].name,f.batting[f.striker].name)
  assert.equal(live.pair[1].name,f.batting[f.partner].name)
})

test('both innings reconcile with the batting card in every format, without an empty last stand after a wicket',()=>{
  for(const format of ['T5','T10','T20','ODI']){
    for(const seed of [1,9,101,974]){
      const game=createGame(quickSetup('MIW','DCW',format),'score',seed)
      const end=advance(startChase(advance(game,'innings')),'innings')
      const before=JSON.stringify(end)
      for(const f of end.innings){
        const stands=partnerships(f)
        assert.equal(stands.length,f.wickets+Number(!f.events.at(-1).is_wicket))
        assert.equal(stands.reduce((n,s)=>n+s.runs,0),f.score)
        assert.equal(stands.reduce((n,s)=>n+s.balls,0),f.balls)
        assert.equal(stands.reduce((n,s)=>n+s.extras,0),Object.values(f.extras).reduce((n,v)=>n+v,0))
        assert.equal(stands.at(-1).end,f.score+'/'+f.wickets+' · '+overs(f.balls)+' ov')
        assert.ok(stands.flatMap(s=>s.events).every((e,i)=>e===f.events[i]))
        for(const batter of f.batting){
          const rows=stands.flatMap(s=>s.pair).filter(b=>b.name===batter.name)
          for(const key of ['runs','balls'])assert.equal(rows.reduce((n,row)=>n+row[key],0),batter[key])
        }
      }
      assert.equal(JSON.stringify(end),before)
    }
  }
  const caught=current(advance(showcase('catch'),'innings'))
  assert.equal(partnerships(caught).length,2)
})

function mount(t,game){
  let view,played
  const render=(game,locked=false)=>React.createElement(Analysis,{game,locked,watch:entries=>{played=entries}})
  act(()=>{view=create(render(game))})
  t.after(()=>act(()=>view.unmount()))
  const find=label=>view.root.findByProps({'aria-label':label})
  const button=label=>view.root.findAllByType('button').find(b=>b.children.join('').startsWith(label))
  const change=(label,value)=>act(()=>find(label).props.onChange({target:{value}}))
  const click=label=>act(()=>button(label).props.onClick())
  const update=(game,locked)=>act(()=>view.update(render(game,locked)))
  const tracked=()=>view.root.findByType(Tracking).props.shots
  return {view,find,button,change,click,update,tracked,played:()=>played}
}

test('Stats distinguishes legal balls, batter balls and replay deliveries on no-balls and wides',t=>{
  const g=['WD','NB','1','0'].reduce(deliver,createGame(quickSetup(),'stats',754))
  const {view,button,change,click}=mount(t,g)
  const totals=()=>view.root.findAllByType('span').map(span=>span.children.join('')).find(text=>text.includes('off the bat'))
  change('Over','0')
  assert.equal(totals(),'1 run off the bat · 2 balls')
  click('Partnerships')
  assert.equal(totals(),'1 run off the bat · 2 balls')
  assert.equal(button('Replay selection').children.join(''),'Replay selection · 4 deliveries')
  change('Batter shot filter',current(g).events[0].batter)
  assert.equal(totals(),'1 run off the bat · 2 balls')
  change('Batter shot filter',current(g).events.at(-1).batter)
  assert.equal(totals(),'0 runs off the bat · 1 ball')
  assert.equal(button('Replay selection').children.join(''),'Replay selection · 1 delivery')
})

test('Stats follows a live partnership, replays both batters through the wicket and resets the tracker between selections',t=>{
  let g=showcase()
  const {view,find,button,change,click,update,tracked,played}=mount(t,g)
  click('Partnerships')
  assert.match(view.root.findByType('p').children.join(''),/first delivery/)
  for(let i=0;i<5;i++)update(g=bowl(g))
  assert.equal(find('Partnership').props.value,1)
  assert.equal(tracked().length,1)
  const f=current(g)
  change('Track a delivery','0')
  change('Partnership','0')
  assert.equal(find('Track a delivery').props.value,-1)
  assert.equal(find('Batter shot filter').findAllByType('option').length,3)
  assert.match(find('Partnership').findAllByType('option')[0].children.join(''),/1st wicket · 5 \(4\) · Best/)
  assert.ok(find('Partnership breakdown').findAllByType('span').some(s=>s.children.join('').includes('Bowled')))
  assert.deepEqual(tracked(),f.events.slice(0,4))
  click('Replay selection')
  assert.ok(played().every(({frame,e},i)=>frame===f&&e===f.events[i]))
  assert.equal(played().at(-1).e.is_wicket,true)
  change('Batter shot filter',f.events[0].batter)
  assert.deepEqual(tracked(),f.events.slice(0,3))
  update(g=bowl(g),true)
  assert.equal(button('Replay selection').props.disabled,true)
  assert.equal(find('Partnership').props.value,0)
  change('Partnership','1')
  assert.equal(find('Batter shot filter').props.value,'')
  assert.deepEqual(tracked(),current(g).events.slice(4))
})

test('switching innings and charts clears the previous pair, batter and over in a long match',t=>{
  const g=createGame(quickSetup('MI','CSK','ODI'),'stats',101)
  const end=advance(startChase(advance(g,'innings')),'innings')
  const {view,find,click,change,tracked}=mount(t,end)
  click('Partnerships')
  change('Partnership','0')
  change('Batter shot filter',current(end).events[0].batter)
  act(()=>view.root.findByProps({className:'qc-options'}).findAllByType('button')[0].props.onClick())
  assert.equal(find('Batter shot filter').props.value,'')
  assert.deepEqual(tracked(),partnerships(end.innings[0]).at(-1).events)
  click('Runs per over')
  const f=end.innings[0]
  assert.deepEqual(tracked(),f.events)
  const over=f.events.at(-1).over
  change('Over',String(over))
  assert.deepEqual(tracked(),f.events.filter(e=>e.over===over))
  click('Partnerships')
  click('Runs per over')
  assert.equal(find('Over').props.value,'')
})
