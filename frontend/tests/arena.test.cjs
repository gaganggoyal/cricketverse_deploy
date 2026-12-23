global.self=global
const test=require('node:test')
const assert=require('node:assert/strict')
global.React=require('react')
const {create,act}=require('react-test-renderer')
const {Arena}=require('../src/components/arena/Arena')
const {Picture}=require('../src/components/arena/Picture')
const {createGame,quickSetup,current,bowl,showcase}=require('../src/game/engine')
const {timing}=require('../src/game/flight')
const {persisted}=require('../src/game/save')
const memory=new Map()
test.beforeEach(()=>memory.clear())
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
  const monitoring=()=>view.root.findByType(Picture).props.monitor
  assert.equal(monitoring(),false)
  click('Tactics')
  click('Attack')
  assert.equal(get().tactics.intent,'Attack')
  click('Live')
  click('Play live')
  assert.equal(monitoring(),true)
  click('Pause')
  assert.equal(monitoring(),false)
  assert.equal(tick,null)
  click('Resume')
  act(()=>tick(performance.now()+9000))
  assert.equal(monitoring(),true,'include the automatic wait for the next ball')
  assert.equal(current(get()).events.length,1)
  const event=current(get()).events[0]
  assert.ok(sound[0].includes('/open-'))
  assert.ok(sound[1].includes('/'+event.call.replace(' ','-')+'-'+event.variant))
  click('Pause')
  assert.equal(monitoring(),false)
  click('Replay last ball')
  assert.equal(monitoring(),true)
  act(()=>tick(performance.now()+8000))
  assert.equal(monitoring(),false)
  assert.equal(current(get()).events.length,1)
  assert.equal(sound[1],sound[2])
  click('Mute audio')
  click('Next ball')
  assert.equal(monitoring(),true)
  act(()=>tick(performance.now()+9000))
  assert.equal(monitoring(),false,'exclude waiting for a manual delivery')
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

test('a newer interval stops stale autoplay and reloads without carrying a queued delivery into the chase',t=>{
  const {advance}=require('../src/game/engine')
  const g=createGame(quickSetup(),'shared-tab',287)
  const {view,click,unmount}=mount(g)
  t.after(unmount)
  click('Play live')
  const saved=advance(g,'innings')
  memory.set('quickcric.tv.'+g.id,JSON.stringify(saved))
  act(()=>tick(performance.now()+9000))
  assert.equal(tick,null)
  assert.match(view.root.findByProps({role:'alert'}).findByType('h1').children.join(''),/another tab/)
  assert.deepEqual(persisted(g.id),JSON.parse(JSON.stringify(saved)))
  click('Load saved match')
  click('Start chase')
  const chase=current(persisted(g.id))
  assert.equal(chase.balls,0)
  assert.equal(chase.target,current(saved).score+1)
})

test('a conflicting finish cannot publish another score to match history or the cup',async t=>{
  const {advance,startChase}=require('../src/game/engine')
  const {gameFor,newCup,storeCup,loadCup}=require('../src/game/cup')
  const cup=newCup('Test','T5','League',['MI','CSK','DC','GT'])
  const fixture=cup.fixtures[0]
  fixture.seed=123
  storeCup(cup)
  const chase=startChase(advance(gameFor(cup,fixture),'innings'))
  const {view,click,unmount}=mount(chase)
  t.after(unmount)
  const saved=advance(bowl(chase,()=>.999),'innings')
  assert.notDeepEqual(current(saved).events,current(advance(chase,'innings')).events)
  memory.set('quickcric.tv.'+chase.id,JSON.stringify(saved))
  click('Innings')
  await new Promise(r=>setImmediate(r))
  assert.equal(memory.has('quickcric_matches'),false)
  assert.deepEqual(loadCup(),cup)
  assert.deepEqual(persisted(chase.id),JSON.parse(JSON.stringify(saved)))
  click('Load saved match')
  assert.ok(view.root.findByProps({'aria-label':'Match summary'}))
  assert.equal(memory.has('quickcric_matches'),false)
})

test('retrying a tournament finish saves the replay before the result and publishes the scorecard only once',t=>{
  const {advance,startChase}=require('../src/game/engine')
  const {gameFor,newCup,storeCup,loadCup}=require('../src/game/cup')
  const cup=newCup('Retry','T5','League',['MI','CSK','DC','GT'])
  const fixture=cup.fixtures[0]
  storeCup(cup)
  const {view,click,unmount}=mount(startChase(advance(gameFor(cup,fixture),'innings')))
  t.after(unmount)
  const write=localStorage.setItem
  t.after(()=>{localStorage.setItem=write})
  const key='quickcric.tv.'+fixture.id
  let denied=key,historyWrites=0
  localStorage.setItem=(k,value)=>{
    if(k===denied)throw Error('Quota exceeded')
    if(k==='quickcric_matches')historyWrites++
    write(k,value)
  }
  click('Innings')
  assert.equal(JSON.parse(memory.get(key)).state,'playing')
  assert.deepEqual(loadCup(),cup)
  assert.equal(historyWrites,0)
  denied='quickcric.cup.v1'
  click('Retry save')
  assert.equal(JSON.parse(memory.get(key)).state,'complete')
  assert.deepEqual(loadCup(),cup)
  assert.equal(historyWrites,1)
  denied=null
  click('Retry save')
  assert.ok(loadCup().fixtures[0].score)
  assert.equal(historyWrites,1)
  assert.equal(view.root.findAllByProps({className:'qc-warning'}).length,0)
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

test('the interval reports the chasing side and rate, then the final recap matches both scorecards and award',t=>{
  const {advance,startChase,result}=require('../src/game/engine')
  const {snapshot}=require('../src/game/save')
  const setup={...quickSetup('MIW','DCW'),toss_decision:'bowl'}
  const interval=advance(createGame(setup,'recap',1),'innings')
  const {view,click,unmount}=mount(interval)
  t.after(unmount)
  const first=current(interval)
  const report=view.root.findByProps({'aria-label':'Innings summary'})
  assert.equal(report.findByType('h2').children.join(''),setup.team_a_name+' need '+(first.score+1)+' off 30')
  assert.equal(report.findByType('p').findByType('b').children.join(''),((first.score+1)/5).toFixed(2))
  assert.equal(report.findAllByType('button').length,1) // Wicketless innings
  click('Start chase')
  assert.equal(view.root.findAllByProps({className:'qc-report'}).length,0)
  click('Innings')
  const finished=advance(startChase(interval),'innings')
  const final=view.root.findByProps({'aria-label':'Match summary'})
  assert.equal(final.findByType('h2').children.join(''),result(finished).text)
  const award=final.findByProps({className:'qc-award'})
  assert.equal(award.findByType('strong').children[0],snapshot(finished).potm.name)
  assert.equal(award.findByType('b').children[0],snapshot(finished).potm.line)
  const cards=final.findAllByProps({className:'qc-report-score'})
  assert.deepEqual(cards.map(c=>c.findByType('strong').children[0]),finished.innings.map(f=>f.teamName))
  assert.deepEqual(cards.map(c=>c.findByType('b').children.join('')),finished.innings.map(f=>f.score+'/'+f.wickets))
})

test('performer replays use only that innings, exclude run-outs from bowling figures and preserve the result',t=>{
  const {advance,startChase}=require('../src/game/engine')
  const {Telecast}=require('../src/components/arena/Telecast')
  const setup={...quickSetup('MIW','DCW'),toss_decision:'bowl'}
  const g=advance(startChase(advance(createGame(setup,'performers',6143),'innings')),'innings')
  const before=JSON.parse(JSON.stringify(g))
  const {view,click,unmount}=mount(g)
  t.after(unmount)
  click('Mute audio')
  for(const [i,card] of view.root.findAllByProps({className:'qc-report-innings'}).entries()){
    const [bat,bowl]=card.findAllByType('button')
    const f=g.innings[i]
    const top=f.batting.slice().sort((a,b)=>b.runs-a.runs||a.balls-b.balls)[0]
    const leader=f.bowling.find(b=>b.wickets>0)
    assert.equal(bat.findByType('b').children[0],`${top.runs}${top.out?'':'*'} (${top.balls})`)
    assert.equal(bowl.findByType('b').children[0],`${leader.wickets}/${leader.runs} (${leader.overs})`)
    assert.ok(f.events.some(e=>e.bowler===leader.name&&e.wicket_type==='Run out'))
    for(const [button,expected] of [
      [bat,f.events.filter(e=>e.batter===top.name&&Number(e.outcome)>=4)],
      [bowl,f.events.filter(e=>e.bowler===leader.name&&e.is_wicket&&e.wicket_type!=='Run out')]
    ]){
      assert.ok(expected.length)
      act(()=>button.props.onClick())
      for(const event of expected){
        assert.equal(button.props.disabled,true)
        assert.equal(view.root.findByType(Telecast).props.clip.e,event)
        act(()=>tick(performance.now()+10000))
      }
      assert.equal(button.props.disabled,false)
      assert.deepEqual(persisted(g.id),before)
    }
  }
})

test('a tied recap names no winner and a one-over showcase cannot invent a second innings or an award',()=>{
  const {advance,startChase}=require('../src/game/engine')
  const setup={...quickSetup('MIW','DCW'),toss_decision:'bowl'}
  const tie=advance(startChase(advance(createGame(setup,'draw',14),'innings')),'innings')
  for(const g of [tie,advance(showcase(),'innings')]){
    const {view,unmount}=mount(g)
    try{
      const report=view.root.findByProps({'aria-label':'Match summary'})
      if(g===tie)assert.equal(report.findByType('h2').children.join(''),'Match tied')
      else assert.equal(report.findAllByProps({className:'qc-award'}).length,0)
      assert.equal(report.findAllByProps({className:'qc-report-innings'}).length,g.innings.length)
    }finally{unmount()}
  }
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

test('backgrounding a continuous broadcast pauses it without losing automatic playback or scoring twice',t=>{
  const original=global.document
  global.document=new EventTarget()
  const game=createGame(quickSetup(),'interrupted',2232)
  const {click,view,unmount}=mount(game)
  t.after(()=>{unmount();global.document=original})
  const visibility=hidden=>act(()=>{
    document.hidden=hidden
    document.dispatchEvent(new Event('visibilitychange'))
  })
  const events=()=>current(persisted(game.id)).events
  click('TV')
  click('Play live')
  act(()=>tick(performance.now()+timing(current(bowl(game)).events[0])-150))
  visibility(true)
  assert.equal(tick,null)
  assert.equal(events().length,1)
  visibility(false)
  assert.equal(tick,null)
  click('Resume')
  act(()=>tick(performance.now()+10000))
  assert.equal(view.root.findByProps({className:'qc-live replay'}).children.join(''),'Action replay')
  act(()=>tick(performance.now()+10000))
  assert.equal(events().length,1)
  // Interrupt the short gap before the next ball as well.
  visibility(true)
  visibility(false)
  click('Resume')
  assert.equal(typeof tick,'function')
  click('Skip')
  assert.deepEqual(events(),current(bowl(bowl(game))).events)
})

test('unmuting during playback waits for the current call and respects pause and silent second angles',t=>{
  const {click,unmount}=mount(bowl(showcase()))
  t.after(unmount)
  click('Mute audio')
  click('Next ball')
  click('Pause')
  const before=sound.length
  click('Enable audio')
  assert.equal(sound.length,before)
  click('Resume')
  click('Mute audio')
  click('Enable audio')
  assert.equal(sound.length,before)
  act(()=>tick(performance.now()+10000))
  assert.deepEqual(sound.slice(before),['/commentary/show-drive-0.mp3'])
})

test('tactics tracks the announced score through a paused reaction without changing the delivery',t=>{
  const game=createGame(quickSetup(),'tactics-reaction',2232)
  const expected=current(bowl(game)).events[0]
  const {click,view,unmount}=mount(game)
  t.after(unmount)
  const score=()=>view.root.findByProps({className:'qc-plan-title'}).findByType('span').children.join('')
  click('Tactics')
  click('Next ball')
  act(()=>tick(performance.now()+timing(expected)/3))
  assert.equal(score(),'0/0')
  act(()=>tick(performance.now()+timing(expected)-150))
  click('Pause')
  assert.equal(score(),'6/0')
  click('Attack')
  assert.equal(persisted(game.id).tactics.intent,'Attack')
  assert.deepEqual(current(persisted(game.id)).events,[expected])
  click('Skip')
  assert.deepEqual(current(persisted(game.id)).events,[expected])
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

test('turning audio back on announces the interval and the correct chase introduction',t=>{
  const {click,unmount}=mount(createGame(quickSetup(),'turn-sound-on',17))
  t.after(unmount)
  click('Mute audio')
  click('Innings')
  click('Enable audio')
  assert.match(sound.at(-1),/\/commentary\/innings-0\.mp3$/)
  click('Mute audio')
  click('Start chase')
  click('Enable audio')
  assert.match(sound.at(-1),/\/commentary\/startChase-1\.mp3$/)
})

test('live and skipped finishes describe the deciding shot and preserve the seeded English result clip',t=>{
  const spoken=[]
  global.SpeechSynthesisUtterance=class {constructor(text){this.text=text}}
  window.speechSynthesis={speak(line){spoken.push(line)},cancel(){}}
  t.after(()=>{
    delete global.SpeechSynthesisUtterance
    delete window.speechSynthesis
  })
  // This last-ball six has delivery variant zero, but the match seed picks
  // variant one of the result recording.
  let game=createGame(quickSetup(),'last-ball',41,'daily')
  while(game.state==='playing'&&current(game).balls<5)game=bowl(game)
  for(const [lang,action,expected] of [
    ['hi','Next ball',/छक्का.*आखिरी गेंद.*9 विकेट/],
    ['pa','Innings',/ਛੱਕਾ.*ਆਖਰੀ ਗੇਂਦ.*9 ਵਿਕਟਾਂ/],
    ['en','Next ball',/\/commentary\/finish-1\.mp3$/],
    ['en','Over',/\/commentary\/finish-1\.mp3$/]
  ]){
    const {click,view,unmount}=mount({...game,id:game.id+lang+action,setup:{...game.setup}})
    try{
      act(()=>view.root.findByProps({'aria-label':'Commentary language'}).props.onChange({target:{value:lang}}))
      const start=lang==='en'?sound.length:spoken.length
      click(action)
      if(action==='Next ball')act(()=>tick(performance.now()+15000))
      assert.equal((lang==='en'?sound.length:spoken.length)-start,action==='Next ball'?2:1)
      assert.match(lang==='en'?sound.at(-1):spoken.at(-1).text,expected)
      click('Mute audio')
      click('Enable audio')
      assert.equal((lang==='en'?sound.length:spoken.length)-start,action==='Next ball'?3:2)
      assert.match(lang==='en'?sound.at(-1):spoken.at(-1).text,expected)
    }finally{unmount()}
  }
})

test('Punjabi calls the actual last-ball play for each showcase finish',t=>{
  const spoken=[]
  global.SpeechSynthesisUtterance=class {constructor(text){this.text=text}}
  window.speechSynthesis={speak(line){spoken.push(line)},cancel(){}}
  t.after(()=>{
    delete global.SpeechSynthesisUtterance
    delete window.speechSynthesis
  })
  for(const [ending,line] of [['win',/ਛੱਕਾ/],['catch',/ਕੈਚ/],['saved',/ਬਾਊਂਡਰੀ ਬਚਾ ਲਈ/]]){
    let game=showcase(ending)
    for(let i=0;i<5;i++)game=bowl(game)
    const {click,view,unmount}=mount(game)
    try{
      act(()=>view.root.findByProps({'aria-label':'Commentary language'}).props.onChange({target:{value:'pa'}}))
      click('Next ball')
      act(()=>tick(performance.now()+15000))
      assert.equal(spoken.at(-1).lang,'pa-IN')
      assert.match(spoken.at(-1).text,line)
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

test('live and replay wait for the return before posting a single, including reverse seeks',t=>{
  const {secondsAt}=require('../src/game/flight')
  const {scoreTime}=require('../src/components/match/scoreTiming')
  const {fieldingPlan}=require('../src/components/match/fielding')
  let game=showcase()
  for(let i=0;i<4;i++)game=bowl(game)
  const e=current(bowl(game)).events.at(-1)
  const post=scoreTime(e)
  for(const power of [false,true]){
    const play=fieldingPlan(e,power)(post)
    assert.ok(play.elapsed>=play.arrival)
  }
  assert.ok(post>.89&&post<.97)
  const {view,click,unmount}=mount(game)
  t.after(unmount)
  function check(posted){
    const score=view.root.findByProps({className:'qc-total'}).findByType('strong')
    assert.equal(score.children.join(''),posted?'6/1':'5/1')
    assert.deepEqual(view.root.findAllByProps({className:'qc-splash '}).flatMap(n=>n.children),posted?['Single']:[])
  }
  click('Next ball')
  const start=performance.now()
  act(()=>tick(start+secondsAt(e,.89)*1000))
  check(false)
  act(()=>tick(start+secondsAt(e,.97)*1000))
  check(true)
  act(()=>tick(start+timing(e)+100))
  click('Replay last ball')
  click('Pause')
  for(const pose of [.89,post,.89]){
    act(()=>view.root.findByProps({'aria-label':'Seek replay'}).props.onChange({target:{value:pose}}))
    check(pose>=post)
  }
})

test('English calls a final wicket before playing the match result once',async t=>{
  const Audio=global.Audio
  let audio
  global.Audio=class extends Audio {async play(){audio=this;return super.play()}}
  t.after(()=>{global.Audio=Audio})
  let game=createGame(quickSetup(),'last-wicket',112,'daily')
  while(current(game).balls<5)game=bowl(game)
  const {click,unmount}=mount(game)
  t.after(unmount)
  click('Next ball')
  await act(async()=>tick(performance.now()+15000))
  assert.match(sound.at(-1),/\/Bowled-0\.mp3$/)
  const ended=audio.onended,count=sound.length
  await act(async()=>ended())
  assert.match(sound.at(-1),/\/(defend|tie)-\d+\.mp3$/)
  await act(async()=>ended())
  assert.equal(sound.length,count+1)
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

test('lost contexts recover on a fresh canvas or manual retry and preserve the delivery',()=>{
  const {Telecast}=require('../src/components/arena/Telecast')
  const {FrameMeter}=require('../src/components/arena/Picture')
  const game=createGame(quickSetup(),'restore',2232)
  const next=bowl(game)
  const clip={e:current(next).events[0],frame:current(game),next,duration:8000}
  const meter=new FrameMeter()
  const canvases=[]
  const props={game,clip,t:.93,camera:'Player',paused:true,meter,quality:'Full'}
  let view
  act(()=>{view=create(React.createElement(Telecast,props),{createNodeMock(el){
    if(el.type!=='canvas')return null
    const canvas=new EventTarget()
    canvases.push(canvas)
    return canvas
  }})})
  const score=()=>view.root.findByProps({className:'qc-total'}).findByType('strong').children.join('')
  function lose(canvas){
    const loss=new Event('webglcontextlost',{cancelable:true})
    act(()=>{canvas.dispatchEvent(loss)})
    assert.equal(loss.defaultPrevented,true)
    assert.equal(meter.source,'Fallback')
    assert.equal(score(),'6/0')
    assert.ok(view.root.findByProps({'aria-label':'Overhead shot tracker'}))
  }
  lose(canvases[0])
  act(()=>{canvases[0].dispatchEvent(new Event('webglcontextrestored'))})
  assert.equal(meter.source,'Loading')
  assert.equal(canvases.length,2)
  assert.equal(score(),'6/0')
  lose(canvases[1])
  act(()=>view.root.findByProps({'aria-label':'Retry 3D broadcast'}).props.onClick())
  assert.equal(canvases.length,3)
  assert.equal(meter.source,'Loading')
  act(()=>{canvases[1].dispatchEvent(new Event('webglcontextrestored'))})
  assert.equal(canvases.length,3)
  assert.equal(score(),'6/0')
  act(()=>view.unmount())
})

test('broadcast keys handle play, pause, sound and in-page full screen without hijacking controls',t=>{
  const game=createGame(quickSetup(),'keys',2232)
  const {view,click,unmount}=mount(game)
  t.after(unmount)
  const region=()=>view.root.findByProps({'aria-label':'Match broadcast'})
  const panel={matches:()=>false}
  const key=(key,target=panel,extra={})=>{
    let handled=false
    act(()=>region().props.onKeyDown({key,target,currentTarget:panel,preventDefault(){handled=true},...extra}))
    return handled
  }
  assert.equal(view.root.findAllByType('canvas').length,0)
  assert.equal(key(' ',{matches:()=>false}),false)
  assert.equal(key('m',{matches:()=>true}),false)
  assert.equal(key('r',panel,{metaKey:true}),false)
  assert.equal(key('f',panel,{repeat:true}),false)
  assert.ok(key('f'))
  assert.equal(region().props.className,'qc-panel wide')
  assert.ok(key('F'))
  assert.equal(region().props.className,'qc-panel')
  assert.ok(key('m'))
  assert.ok(view.root.findByProps({'aria-label':'Enable audio'}))
  assert.ok(key('n'))
  assert.equal(key('n'),false)
  assert.ok(key('k'))
  assert.equal(tick,null)
  assert.ok(key(' '))
  act(()=>tick(performance.now()+10000))
  assert.ok(key('r'))
  click('Skip')
  assert.equal(current(persisted(game.id)).events.length,1)
})

test('quick and custom T5 broadcasts finish both innings ball by ball, reload and play all highlights',()=>{
  const {fillLineups}=require('../src/components/setup/plan')
  const {result}=require('../src/game/engine')
  for(const setup of [quickSetup(),{...fillLineups(quickSetup('MIW','DCW')),team_b_name:'Challengers',toss_winner:'A',toss_decision:'bowl'}]){
    const id='match-'+setup.team_b_name
    let g=createGame(setup,id,421)
    let ui=mount(g)
    ui.click('Mute audio')
    assert.equal(current(g).side,setup.toss_decision==='bat'?'A':'B')
    for(let innings=0;innings<2;innings++){
      if(innings){
        ui.click('Start chase')
        g=persisted(id)
        assert.equal(current(g).target,g.innings[0].score+1)
      }
      for(let i=0;g.state==='playing'&&i<60;i++){
        ui.click('Next ball')
        act(()=>tick(performance.now()+20000))
        const expected=bowl(g)
        g=persisted(id)
        assert.deepEqual(current(g).events,current(expected).events)
        const score=ui.view.root.findByProps({className:'qc-total'}).findByType('strong')
        assert.equal(score.children.join(''),current(g).score+'/'+current(g).wickets)
      }
      assert.equal(g.state,innings?'complete':'break')
      ui.unmount()
      ui=mount(persisted(id))
    }
    assert.equal(ui.view.root.findByProps({className:'qc-banner'}).findByType('strong').children.join(''),result(g).text)
    ui.click('Scorecard')
    ui.click('Highlights')
    ui.click('Play highlights')
    let count=0
    while(tick&&count++<90)act(()=>tick(performance.now()+10000))
    assert.ok(count>1&&count<90)
    assert.deepEqual(persisted(id),g)
    ui.unmount()
  }
})

for(const [format,seed] of [['T10',91],['T20',72],['ODI',81]]){
  test(format+' keeps the same deliveries through over skips, reloads and a highlight review',t=>{
    const {advance,startChase,result}=require('../src/game/engine')
    const {fillLineups}=require('../src/components/setup/plan')
    const setup=format==='T20'
      ?{...fillLineups(quickSetup('MIW','DCW',format)),team_b_name:'Challengers',toss_decision:'bowl'}
      :quickSetup('MI','CSK',format)
    const initial=createGame(setup,'resume-'+format,seed)
    const interval=advance(initial,'innings')
    const finished=advance(startChase(interval),'innings')
    const read=()=>persisted(initial.id)
    let ui=mount(initial)
    t.after(()=>ui.unmount())
    const reload=()=>{
      ui.unmount()
      const saved=read()
      assert.ok(saved)
      ui=mount(saved)
      ui.click('Mute audio')
      const score=ui.view.root.findByProps({className:'qc-total'}).findByType('strong')
      assert.equal(score.children.join(''),current(saved).score+'/'+current(saved).wickets)
      return saved
    }
    ui.click('Mute audio')
    for(const [index,expected] of [interval,finished].entries()){
      if(index){
        ui.click('Start chase')
        assert.equal(current(read()).target,current(interval).score+1)
      }
      ui.click('Over')
      ui.click('Next ball')
      // Close before the result is announced. Only six legal balls are durable.
      const afterOver=reload()
      assert.equal(current(afterOver).balls,6)
      ui.click('Next ball')
      act(()=>tick(performance.now()+20000))
      assert.deepEqual(current(read()).events,current(bowl(afterOver)).events)
      ui.click('Innings')
      const saved=reload()
      assert.equal(saved.state,expected.state)
      assert.deepEqual(saved.innings,JSON.parse(JSON.stringify(expected.innings)))
    }
    const final=read()
    ui.click('Highlights')
    ui.click('Play highlights')
    ui.click('Pause')
    ui.click('At batter')
    ui.click('Skip')
    assert.equal(tick,null)
    assert.deepEqual(read(),final)
    assert.equal(ui.view.root.findByProps({className:'qc-banner'}).findByType('strong').children.join(''),result(finished).text)
  })
}

test('play, next ball and keyboard shortcuts wait for the first picture or field fallback',t=>{
  const {Telecast}=require('../src/components/arena/Telecast')
  const g=createGame(quickSetup(),'loading',918)
  const {view,click,unmount}=mount(g)
  t.after(unmount)
  const screen=()=>view.root.findByType(Telecast)
  act(()=>screen().props.onReady(false))
  const controls=view.root.findByProps({className:'qc-controls'}).findAllByType('button')
  assert.ok(controls[0].props.disabled && controls[1].props.disabled)
  const panel=view.root.findByProps({'aria-label':'Match broadcast'})
  for(const key of ['k','n']){
    act(()=>panel.props.onKeyDown({key,target:{matches:()=>false},preventDefault(){}}))
    assert.equal(screen().props.clip,undefined)
  }
  act(()=>screen().props.onReady(true))
  click('Play live')
  assert.equal(screen().props.clip.e.ball,1)
  click('Skip')
  assert.equal(current(persisted(g.id)).events.length,1)
})

test('skip while paused keeps the pending delivery and applies updated tactics to the remaining balls',t=>{
  const {advance}=require('../src/game/engine')
  const g=createGame(quickSetup(),'skip-paused',1972)
  const {click,unmount}=mount(g)
  t.after(unmount)
  click('Play live')
  click('Pause')
  click('Tactics')
  click('Attack')
  const next=bowl(g)
  assert.equal(current(next).balls,0) // The queued wide does not use a legal ball.
  const end=advance({...next,tactics:{...next.tactics,intent:'Attack'}},'over')
  click('Over')
  const saved=persisted(g.id)
  assert.equal(current(saved).balls,6)
  assert.deepEqual(current(saved).events,current(end).events)
  assert.equal(saved.tactics.intent,'Attack')
  assert.equal(tick,null)
  click('Next ball')
  click('Innings')
  assert.equal(persisted(g.id).state,'break')
  assert.deepEqual(current(persisted(g.id)).events,current(advance(saved,'innings')).events)
  assert.equal(tick,null)
})

test('skipping on ball six stops at the current over even during its automatic replay',()=>{
  for(const alternate of [false,true]){
    let g=createGame(quickSetup(),'over-end',2)
    while(current(g).balls<5)g=bowl(g)
    const expected=bowl(g)
    assert.equal(current(expected).events.at(-1).outcome,'6')
    assert.equal(current(expected).balls,6)
    const {click,view,unmount}=mount(g)
    try {
      click('TV')
      click('Play')
      if(alternate){
        act(()=>tick(performance.now()+10000))
        assert.ok(view.root.findByProps({className:'qc-live replay'}))
      }
      click('Over')
      assert.equal(tick,null)
      assert.deepEqual(current(persisted(g.id)).events,current(expected).events)
      click('Replay last ball')
      click('Over')
      assert.equal(current(persisted(g.id)).balls,12)
    } finally {unmount()}
    memory.clear()
  }
})

test('one captain keeps their own live controls, side and difficulty through a chase and rematch',t=>{
  const {setCaptaincy}=require('../src/game/engine')
  const game=createGame(quickSetup(),'captain-one',1)
  const {click,view,unmount,location}=mount(game)
  t.after(unmount)
  const has=label=>view.root.findAllByProps({'aria-label':label}).length>0
  const select=(label,value)=>act(()=>view.root.findByProps({'aria-label':label}).props.onChange({target:{value}}))
  const saved=()=>persisted(game.id)
  act(()=>view.root.findByProps({className:'qc-open-tactics'}).props.onClick())
  select('You captain','A')
  select('Computer difficulty','Hard')
  const captaincy={side:'A',difficulty:'Hard'}
  const start=setCaptaincy(game,captaincy)
  const next=bowl(start)
  assert.deepEqual(saved().captaincy,captaincy)
  assert.notDeepEqual(start.tactics,next.tactics)
  assert.ok(has('Batting intent')&&!has('Delivery')&&!has('Field placement'))
  assert.equal(view.root.findAllByProps({id:'qc-bowler'}).length,0)
  click('Next ball')
  assert.ok(!has('You captain'))
  click('Pause')
  click('Attack')
  click('Skip')
  assert.deepEqual(saved().tactics,{...next.tactics,intent:'Attack'})
  assert.deepEqual(current(saved()).events,current(next).events)
  assert.ok(!has('You captain'))
  click('Innings')
  click('Start chase')
  click('Tactics')
  assert.ok(!has('Batting intent')&&has('Delivery')&&has('Field placement'))
  assert.ok(!has('You captain'))
  assert.equal(view.root.findByProps({id:'qc-bowler'}).props.disabled,false)
  click('Yorker')
  assert.equal(saved().tactics.length,'Yorker')
  click('Innings')
  click('Rematch')
  assert.deepEqual(persisted(location().slice(7)).captaincy,captaincy)
})

test('a human bowler can queue a delivery without changing computer intent',t=>{
  const {setCaptaincy}=require('../src/game/engine')
  const g=setCaptaincy(createGame(quickSetup(),'captain-two',1),{side:'B',difficulty:'Hard'})
  const {click,view,unmount}=mount(g)
  t.after(unmount)
  click('Tactics')
  assert.equal(view.root.findAllByProps({'aria-label':'Batting intent'}).length,0)
  click('Next ball')
  click('Full')
  act(()=>tick(performance.now()+16000))
  assert.deepEqual(persisted(g.id).tactics,{...bowl(g).tactics,length:'Full'})
})

test('phone tactics pause playback in a modal, preserve the ball and return to the match',t=>{
  const game=createGame(quickSetup(),'phone-tactics',25)
  let view
  const sheet={
    open:false,
    showModal(){this.open=true},
    close(){this.open=false;view.root.findByType('dialog').props.onClose()},
  }
  act(()=>{view=create(React.createElement(Arena,{initial:game,navigate(){}}),{
    createNodeMock:el=>el.type==='dialog'?sheet:null,
  })})
  t.after(()=>act(()=>view.unmount()))
  const click=label=>act(()=>{
    const button=view.root.findAllByType('button').find(b=>b.props['aria-label']===label||b.children.filter(c=>typeof c==='string').join('').trim()===label)
    assert.ok(button&&!button.props.disabled,label)
    button.props.onClick()
  })
  click('Play live')
  assert.ok(tick)
  click('Match tactics')
  assert.equal(tick,null)
  assert.equal(sheet.open,true)
  assert.equal(view.root.findAllByProps({id:'qc-bowler'}).length,1)
  click('Attack')
  click('Done')
  assert.equal(sheet.open,false)
  assert.equal(view.root.findAllByProps({id:'qc-bowler'}).length,0)
  click('Resume')
  click('Skip')
  const saved=persisted(game.id)
  assert.deepEqual(current(saved).events,current(bowl(game)).events)
  assert.equal(saved.tactics.intent,'Attack')
  act(()=>view.root.findByProps({className:'qc-open-tactics'}).props.onClick())
  assert.equal(sheet.open,true)
  click('Done')
})
