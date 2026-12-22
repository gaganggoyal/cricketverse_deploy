global.self=global
const test=require('node:test')
const assert=require('node:assert/strict')
global.React=require('react')
const {create,act}=require('react-test-renderer')
const {Arena}=require('../src/components/arena/Arena')
const {createGame,quickSetup,current,bowl,showcase}=require('../src/game/engine')
const {timing}=require('../src/game/flight')
const {persisted}=require('../src/game/save')
const memory=new Map()
const sound=[]
let tick
global.requestAnimationFrame=fn=>{tick=fn;return 1}
global.cancelAnimationFrame=()=>{tick=null}
global.localStorage={setItem:(key,value)=>memory.set(key,value),getItem:key=>memory.get(key),removeItem:key=>memory.delete(key)}
global.window={matchMedia:()=>({matches:true}),addEventListener(){},removeEventListener(){}}
global.document={addEventListener(){}, removeEventListener(){}}
global.Audio=class {pause(){} async play(){sound.push(this.src)}}
global.fetch=async()=>({ok:true,json:async()=>({user:null})})
function mount(g){
  let view,url
  act(()=>{view=create(React.createElement(Arena,{initial:g,navigate(next){url=next}}))})
  const click=label=>act(()=>{
    const button=view.root.findAllByType('button').find(b=>b.props['aria-label']===label||b.children.filter(c=>typeof c==='string').join('').trim()===label)
    assert.ok(button,'Missing '+label)
    assert.ok(!button.props.disabled,label+' was disabled')
    button.props.onClick()
  })
  return {click,view,location:()=>url,unmount:()=>act(()=>{view.unmount()})}
}

test('playback, pause, tactics, replay, mute, skipping and restart use a single saved event stream',async()=>{
  const g=createGame(quickSetup(),'control',18)
  const {click,view,unmount}=mount(g)
  const get=()=>persisted(g.id)
  click('Tactics')
  click('Attack')
  assert.equal(get().tactics.intent,'Attack')
  click('Live')
  click('Play live')
  click('Pause')
  assert.equal(tick,null)
  click('Resume')
  act(()=>tick(performance.now()+9000))
  assert.equal(current(get()).events.length,1)
  const event=current(get()).events[0]
  assert.ok(sound[0].includes('/open-'))
  assert.ok(sound[1].includes('/'+event.call.replace(' ','-')+'-'+event.variant))
  click('Pause')
  click('Replay last ball')
  act(()=>tick(performance.now()+8000))
  assert.equal(current(get()).events.length,1)
  assert.equal(sound[1],sound[2])
  click('Mute audio')
  click('Next ball')
  act(()=>tick(performance.now()+9000))
  assert.equal(sound.length,3)
  click('Over')
  assert.equal(current(get()).balls,6)
  click('Innings')
  assert.equal(get().state,'break')
  click('Start chase')
  click('Innings')
  assert.equal(get().state,'complete')
  assert.equal(get().innings.length,2)
  click('Scorecard')
  click('Stats')
  const bar=view.root.findAllByType('button').find(b=>b.props['aria-label']?.startsWith('Over 1,'))
  act(()=>{bar.props.onClick()})
  const selected=view.root.findAllByType('button').find(b=>b.children.join('').startsWith('Replay selection'))
  assert.equal(Number(selected.children[1]),current(get()).events.filter(e=>e.over===0).length)
  act(()=>{selected.props.onClick()})
  click('Skip')
  click('Highlights')
  click('Play highlights')
  click('Skip')
  assert.equal(get().state,'complete')
  unmount()
  await new Promise(r=>setImmediate(r))
  assert.equal(JSON.parse(memory.get('quickcric_matches'))[0].id,g.id)
})

test('TV introduces the venue, both ordered team sheets, and the chase without bowling a ball',()=>{
  const m=quickSetup()
  m.batting_order_b=m.team_b.slice().reverse()
  m.vice_captain_b=m.team_b[4]
  const g=createGame(m,'xi',183)
  const {click,view,unmount}=mount(g)
  click('TV')
  const venue=()=>view.root.findByProps({className:'qc-introduction qc-venue'})
  assert.ok(venue().findByType('small').children.join('').includes(m.stadium.name))
  click('XI')
  for(const side of ['a','b']){
    const sheet=view.root.findByProps({className:'qc-xi'})
    const button=sheet.findAllByType('button')[side==='a'?0:1]
    act(()=>button.props.onClick())
    const rows=sheet.findAllByType('li')
    assert.deepEqual(rows.map(row=>row.findByType('b').children[0]),m['batting_order_'+side].map(p=>p.name))
    assert.deepEqual(sheet.findAllByType('abbr').map(b=>b.children[0]).sort(),['C','VC','WK'])
    if(side==='b')assert.equal(rows[6].findByProps({title:'Vice-captain'}).children[0],'VC')
  }
  assert.equal(current(persisted(g.id)).balls,0)
  click('Innings')
  click('Start chase')
  const chase=current(persisted(g.id))
  assert.equal(chase.balls,0)
  assert.ok(venue().findByType('strong').children.join('').includes('need '+chase.target+' to win'))
  assert.ok(venue().findByType('span').children.join('').includes(m.batting_order_b[0].name))
  unmount()
})

test('WebGL loss during startup keeps the field tracker available and cleans up its listener',async()=>{
  const {Telecast}=require('../src/components/arena/Telecast')
  const {FrameMeter}=require('../src/components/arena/Picture')
  const game=createGame(quickSetup(),'context',97)
  const meter=new FrameMeter()
  let lost,view
  const canvas={
    addEventListener(name,fn){if(name==='webglcontextlost')lost=fn},
    removeEventListener(name,fn){if(name==='webglcontextlost'&&fn===lost)lost=null}
  }
  act(()=>{view=create(React.createElement(Telecast,{game,t:0,camera:'TV',paused:false,meter,quality:'Auto'}),
    {createNodeMock:el=>el.type==='canvas'?canvas:null})})
  assert.equal(meter.source,'Loading')
  await act(async()=>{lost();await new Promise(r=>setImmediate(r))})
  assert.equal(meter.source,'Fallback')
  assert.equal(view.root.findAllByProps({'aria-label':'Overhead shot tracker'}).length,1)
  act(()=>view.unmount())
  assert.equal(lost,null)
})

test('manual skip commits one ball and cancels queued animation',()=>{
  const g=createGame(quickSetup(),'step',125)
  const {click,unmount}=mount(g)
  click('Next ball')
  click('Skip')
  assert.equal(current(persisted(g.id)).events.length,1)
  assert.equal(tick,null)
  unmount()
})


test('a live six gets a second angle with no extra ball or repeated spoken call',()=>{
  const g=createGame(quickSetup(),'second-angle',2232)
  const {click,view,unmount}=mount(g)
  click('TV')
  const before=sound.length
  click('Play live')
  act(()=>tick(performance.now()+timing(current(bowl(g)).events[0])+100))
  const f=current(persisted(g.id))
  assert.equal(f.score,6)
  assert.equal(f.balls,1)
  assert.equal(view.root.findByProps({className:'qc-live replay'}).children[0],'Action replay')
  act(()=>tick(performance.now()+7500))
  assert.equal(sound.length-before,2)
  assert.equal(current(persisted(g.id)).events.length,1)
  click('Pause')
  unmount()
})

test('the score strip keeps a wide at 0.0 and rolls the sixth legal ball over to 1.0',()=>{
  const g=createGame(quickSetup(),'wide',1972)
  const {click,view,unmount}=mount(g)
  const over=()=>view.root.findByProps({className:'qc-total'}).findByType('small').children.join('')
  click('Next ball')
  act(()=>tick(performance.now()+timing(current(bowl(g)).events[0])-150))
  assert.equal(over(),'0.0 ov')
  click('Skip')
  click('Over')
  assert.equal(over(),'1.0 ov')
  click('Replay last ball')
  assert.equal(over(),'0.5 ov')
  act(()=>tick(performance.now()+7250))
  assert.equal(over(),'1.0 ov')
  click('Skip')
  unmount()
})

test('a paused handoff keeps the displayed score, never saves the scripted match, and releases the next outcome',()=>{
  for (const announced of [false,true]){
    const g=bowl(showcase())
    const {click,location,unmount}=mount(g)
    click('Next ball')
    const duration=timing(current(bowl(g)).events[1])
    act(()=>tick(performance.now()+(announced?duration-100:duration/3)))
    click('Pause')
    click('Take control')
    const takeover=persisted(location().split('/').at(-1))
    assert.equal(takeover.showcase,undefined)
    assert.equal(current(takeover).balls,announced?2:1)
    assert.equal(current(takeover).score,announced?4:0)
    assert.equal(current(bowl(takeover)).events.at(-1).cue,undefined)
    assert.equal(memory.has('quickcric.tv.showcase'),false)
    unmount()
  }
})


test('Stats tracks a specific ball and a paused replay seeks to release, bounce and contact without rescoring',()=>{
  const g=bowl(bowl(showcase()))
  const {click,view,unmount}=mount(g)
  const {contact,release,deliveryPhysics}=require('../src/game/flight')
  click('Stats')
  const tracker=view.root.findByProps({'aria-label':'Track a delivery'})
  act(()=>tracker.props.onChange({target:{value:'0'}}))
  click('Replay ball 0.1')
  click('Pause')
  const slider=()=>view.root.findByProps({'aria-label':'Seek replay'})
  click('Release')
  assert.equal(slider().props.value,release)
  click('Bounce')
  assert.equal(slider().props.value,deliveryPhysics(current(g).events[0]).landAt)
  click('At batter')
  assert.equal(slider().props.value,contact)
  act(()=>slider().props.onChange({target:{value:'.95'}}))
  click('Resume')
  act(()=>tick(performance.now()+7400))
  assert.equal(view.root.findByProps({className:'qc-total'}).findByType('strong').children.join(''),'4/0')
  assert.equal(current(g).balls,2)
  unmount()
})


test('the Player reaction shortcut seeks through the result without scoring or announcing twice',()=>{
  const game=bowl(bowl(showcase()))
  const {click,view,unmount}=mount(game)
  click('Player')
  click('Replay last ball')
  click('Pause')
  const calls=sound.length
  const score=()=>view.root.findByProps({className:'qc-total'}).findByType('strong').children.join('')
  click('Reaction')
  assert.equal(view.root.findByProps({'aria-label':'Seek replay'}).props.value,.96)
  assert.equal(score(),'4/0')
  click('At batter')
  assert.equal(score(),'0/0')
  click('Reaction')
  assert.equal(sound.length,calls)
  click('Resume')
  act(()=>tick(performance.now()+7400))
  assert.equal(score(),'4/0')
  assert.equal(current(game).events.length,2)
  unmount()
})

test('only the Player close-up moves the result below the face and offers a reaction marker',()=>{
  for(const ending of ['win','catch','saved']){
    let game=showcase(ending)
    for(let i=0;i<6;i++)game=bowl(game)
    const {click,view,unmount}=mount(game)
    try{
      const close=ending!=='saved'
      const compact=()=>view.root.findAllByProps({className:'qc-banner qc-portrait-result'}).length===1
      const button=()=>view.root.findAllByType('button').some(b=>b.children[0]==='Reaction')
      click('Player')
      assert.equal(compact(),close)
      click('TV')
      assert.equal(compact(),false)
      click('Replay last ball')
      click('Pause')
      assert.equal(button(),false)
      click('Player')
      assert.equal(button(),close)
      click('Skip')
      assert.equal(compact(),close)
    }finally{unmount()}
  }
})

test('TV plays each final-over ending to completion and the extra angle never duplicates a call',()=>{
  const realTimer=global.setTimeout
  let between
  global.setTimeout=(fn,delay,...args)=>{
    if(delay!==650)return realTimer(fn,delay,...args)
    between=fn
    return 1
  }
  try{
    for(const ending of ['win','catch','saved']){
      const start=sound.length
      const {view,click,unmount}=mount(showcase(ending))
      click('TV')
      click('Watch over')
      let replays=0
      for(let ball=0;ball<6;ball++){
        if(ball>0){
          assert.equal(typeof between,'function')
          act(()=>{const fn=between;between=undefined;fn()})
        }
        act(()=>tick(performance.now()+15000))
        if(view.root.findAllByProps({className:'qc-live replay'}).length){
          replays++
          act(()=>tick(performance.now()+8000))
        }
      }
      assert.equal(replays,ending==='saved'?1:2)
      const expected=['start','yorker','drive','single','bowled','pressure','square','last']
      if(ending!=='saved')expected.push('high')
      expected.push(ending)
      assert.deepEqual(sound.slice(start),expected.map(key=>'/commentary/show-'+key+'-0.mp3'))
      assert.equal(view.root.findByProps({className:'qc-total'}).findByType('strong').children.join(''),
        {win:'12/1',catch:'6/2',saved:'8/1'}[ending])
      assert.equal(between,undefined)
      click('Restart')
      assert.equal(view.root.findByProps({className:'qc-total'}).findByType('strong').children.join(''),'0/0')
      unmount()
    }
  }finally{global.setTimeout=realTimer}
})

test('picture meter samples active playback, ignores gaps and clears when the picture changes',()=>{
  const {FrameMeter}=require('../src/components/arena/Picture')
  const meter=new FrameMeter(),a={},b={}
  meter.setup('3D',3312)
  const draw=(segment,time)=>meter.draw(segment,time,960,540)
  for(let i=0;i<=30;i++)draw(a,i*1000/60)
  assert.deepEqual(meter.read(),{source:'3D',fans:3312,width:960,height:540,frames:30,slow:0,seconds:.5,fps:60})
  meter.pause()
  draw(a,5000)
  draw(b,7100)
  assert.equal(meter.read().frames,30)
  draw(b,7200)
  assert.equal(meter.read().slow,1)
  assert.equal(meter.read().fps,51.7)
  meter.draw(b,7220,640,360)
  assert.equal(meter.read().fps,undefined)
  assert.equal(meter.read().slow,0)
  meter.setup('Field')
  assert.equal(meter.read().fans,0)
  assert.equal(meter.read().width,0)
})

test('the player preview opens in Full, respects reduced motion and leaves other matches alone',t=>{
  const original=window.matchMedia, location=window.location
  t.after(()=>{window.matchMedia=original;window.location=location})
  window.location={search:'?view=players'}
  for(const [reduced,game,camera,quality] of [
    [false,showcase(),'Player','Full'],[true,showcase(),'Field','Full'],
    [false,createGame(quickSetup(),'control',18),'TV','Auto']
  ]){
    window.matchMedia=()=>({matches:reduced})
    const {view,unmount}=mount(game)
    try{
      act(()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}))
      const selected=label=>view.root.findByProps({'aria-label':label}).findByProps({'aria-pressed':true}).children.join('')
      assert.equal(selected('Camera angle'),camera)
      assert.equal(selected('3D picture quality'),quality)
    }finally{unmount()}
  }
})

test('quality can change while paused and camera selection survives stepping through a wicket',t=>{
  let g=showcase()
  for(let i=0;i<4;i++)g=bowl(g)
  const {view,click,unmount}=mount(g)
  t.after(unmount)
  act(()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}))
  const option=label=>view.root.findByProps({'aria-label':'3D picture quality'}).findAllByType('button').find(b=>b.children[0]===label)
  assert.ok(option('Auto').props['aria-pressed'])
  click('Compact')
  assert.ok(option('Compact').props['aria-pressed'])
  click('Replay last ball')
  assert.equal(option('Full').props.disabled,true)
  click('Pause')
  click('Full')
  assert.ok(option('Full').props['aria-pressed'])
  const {decisionTime,secondsAt}=require('../src/game/flight')
  const e=current(g).events[3]
  const pose=()=>view.root.findByProps({'aria-label':'Seek replay'}).props.value
  click('Wicket')
  assert.equal(pose(),decisionTime(e))
  click('Back one frame')
  assert.ok(Math.abs(secondsAt(e,decisionTime(e))-secondsAt(e,pose())-1/60)<1e-8)
  click('Forward one frame')
  assert.ok(Math.abs(pose()-decisionTime(e))<1e-8)
  const selected=view.root.findByProps({className:'qc-options qc-cameras'}).findByProps({'aria-pressed':true})
  assert.equal(selected.children.join(''),'Field')
  click('Player')
  click('Back one frame')
  const cameras=view.root.findByProps({'aria-label':'Camera angle'})
  assert.equal(cameras.findByProps({'aria-pressed':true}).children.join(''),'Player')
  click('Skip')
  assert.equal(current(g).wickets,1)
})

test('review choices initialise the broadcast camera and over pauses',t=>{
  const original=window.matchMedia
  window.matchMedia=()=>({matches:false})
  t.after(()=>{window.matchMedia=original})
  const setup={...quickSetup(),opening_camera:'Player',pause_after_over:true}
  const {view,click,unmount}=mount(createGame(setup,'from-setup',61))
  t.after(unmount)
  const group=view.root.findByProps({'aria-label':'Camera angle'})
  assert.equal(group.findByProps({'aria-pressed':true}).children.join(''),'Player')
  click('Tactics')
  assert.equal(view.root.findByProps({type:'checkbox'}).props.checked,true)
})

test('the first announced score survives a refresh during the reaction and replay never rescores it',()=>{
  const g=createGame(quickSetup(),'announced',2232)
  const {click,view,unmount}=mount(g)
  const read=()=>current(JSON.parse(memory.get('quickcric.tv.'+g.id)))
  const duration=timing(current(bowl(g)).events[0])
  click('Next ball')
  act(()=>tick(performance.now()+duration/3))
  assert.equal(read().events.length,0)
  act(()=>tick(performance.now()+duration-100))
  click('Pause')
  assert.equal(view.root.findByProps({className:'qc-total'}).findByType('strong').children.join(''),'6/0')
  assert.equal(read().score,6)
  assert.equal(read().events.length,1)
  unmount()
  const again=mount(persisted(g.id))
  again.click('Replay last ball')
  act(()=>tick(performance.now()+7300))
  again.click('Skip')
  assert.equal(read().events.length,1)
  again.unmount()
})
