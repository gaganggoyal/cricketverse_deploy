const {test} = require('node:test')
const assert = require('node:assert/strict')
const {Booth, leadIn} = require('../src/game/audio')
const {endCrowd, playCrowdReaction} = require('../src/lib/crowdSound')
const {createGame, current, quickSetup, showcase, bowl, advance, result} = require('../src/game/engine')

function device(t) {
  const calls=[], errors=[]
  const synth={speak(line){calls.push(line)},cancel(){calls.at(-1)?.onerror()}}
  global.window={speechSynthesis:synth}
  global.SpeechSynthesisUtterance=class { constructor(text){this.text=text} }
  const booth=new Booth(issue=>errors.push(issue))
  t.after(()=>{
    booth.dispose()
    delete global.window
    delete global.SpeechSynthesisUtterance
  })
  const read=(lang,call,event,speed)=>{
    const start=calls.length
    booth.say(lang,call,event,speed)
    assert.equal(calls.length,start+1)
    assert.equal(calls.at(-1).lang,lang+'-IN')
    return calls.at(-1).text
  }
  return {booth,read,calls,errors}
}

test('device commentary prefers a matching voice and keeps playback alive when speech fails',t=>{
  const {booth,read,calls,errors}=device(t)
  const synth=window.speechSynthesis
  const hindi={lang:'hi_IN'}
  synth.getVoices=()=>[{lang:'en-US'},{lang:'hi'},hindi]
  read('hi','level')
  assert.equal(calls[0].voice,hindi)
  booth.say('pa','level')
  assert.match(errors.pop(),/Punjabi/)
  assert.equal(calls.length,1)
  synth.getVoices=()=>[]
  read('pa','level')
  synth.cancel=()=>{throw Error('Voice disconnected')}
  synth.speak=synth.cancel
  booth.say('hi','level')
  assert.match(errors.pop(),/Hindi/)
  assert.deepEqual(errors,[])
})

test('a queued device call expires on the next play, while an audible call can finish',t=>{
  const {booth,calls,errors,read}=device(t)
  let cancelled=0
  window.speechSynthesis.cancel=()=>{cancelled++;calls.at(-1).onerror()}
  read('hi','open')
  booth.dropPending()
  assert.equal(cancelled,1)
  read('pa','level')
  calls[0].onstart()
  booth.dropPending()
  assert.equal(cancelled,2)
  read('hi','free')
  calls.at(-1).onstart()
  booth.dropPending()
  assert.equal(cancelled,2)
  calls.at(-1).onend()
  booth.mute()
  assert.equal(cancelled,2)
  assert.deepEqual(errors,[])
})

test('unavailable speech and media services cannot abort match playback',t=>{
  const {booth,errors}=device(t)
  Object.defineProperty(window,'speechSynthesis',{get(){throw Error('Disabled')}})
  booth.say('hi','open')
  assert.match(errors.pop(),/Hindi|unavailable/)
  global.Audio=class {constructor(){throw Error('Disabled')}}
  t.after(()=>{delete global.Audio})
  booth.say('en','open')
  assert.match(errors.pop(),/unavailable/)
})

test('Hindi and Punjabi use the scored dismissal or milestone before the number of runs',t=>{
  const {read,errors}=device(t)
  const single={outcome:'1',variant:0}
  for(const [lang,fifty,hundred,runOut,caught] of [
    ['hi',/अर्धशतक/,/शतक/,/रन आउट/,/कैच/],
    ['pa',/ਅਰਧ ਸੈਂਕੜਾ/,/ਸੈਂਕੜਾ/,/ਰਨ ਆਊਟ/,/ਕੈਚ/]
  ]){
    assert.match(read(lang,'fifty',single),fifty)
    assert.match(read(lang,'hundred',single),hundred)
    assert.match(read(lang,'Run out',{outcome:'W',variant:0}),runOut)
    assert.match(read(lang,'Caught',{outcome:'W',variant:0}),caught)
    assert.notEqual(read(lang,'partnership',single),read(lang,'1',single))
    assert.notEqual(read(lang,'1',{...single,variant:1}),read(lang,'1',single))
    assert.match(read(lang,'chase-17'),/17/)
    assert.match(read(lang,'last-3'),/3/)
    assert.match(read(lang,'bat-mi1'),/Rohit Sharma/)
    assert.match(read(lang,'bowl-mi8'),/Jasprit Bumrah/)
  }
  assert.deepEqual(errors,[])
})

test('Hindi describes every scripted result, including the saved boundary',t=>{
  const {read,calls,booth,errors}=device(t)
  for(const [ending,expected] of [['win',/छक्का/],['catch',/कैच/],['saved',/बाउंड्री बचा ली/]]){
    let game=showcase(ending)
    for(let i=0;i<6;i++){
      game=bowl(game)
      const event=current(game).events.at(-1)
      const line=read('hi',event.call,event,2)
      if(i===5)assert.match(line,expected)
    }
    assert.equal(leadIn(game),undefined)
  }
  assert.equal(calls.at(-1).rate,1.22)
  booth.unlock()
  calls.at(-1).onerror()
  assert.deepEqual(errors,[])
  delete global.SpeechSynthesisUtterance
  booth.say('hi','level')
  assert.match(errors[0],/unavailable/)
})

test('update the final-over equation after a wide and prioritize a level score over a bowler introduction',()=>{
  const game=createGame(quickSetup(),'test',5)
  const f=current(game)
  f.target=10
  f.balls=24
  f.score=1
  f.events=[{over:4,outcome:'WD'}]
  assert.equal(leadIn(game),'chase-9')
  f.balls=6
  f.score=9
  f.events=[{over:0,outcome:'1'}]
  assert.equal(leadIn(game),'level')
})

test('chase calls use the current target and legal deliveries, even after a no-ball',t=>{
  const {read}=device(t)
  const game=createGame(quickSetup(),'chase',5)
  const f=current(game)
  f.target=49
  for(const lang of ['hi','pa'])assert.match(read(lang,leadIn(game),game),/30.*49/)
  f.score=42
  f.balls=27
  f.events=[{over:4,outcome:'0',commentary:'No run.'}]
  for(const lang of ['hi','pa'])assert.match(read(lang,leadIn(game),game),/3.*7/)
  const free=bowl(game,()=>.035)
  assert.equal(current(free).events.at(-1).outcome,'NB')
  assert.match(read('hi',leadIn(free),free),/फ्री हिट.*3.*6/)
  assert.match(read('pa',leadIn(free),free),/ਫ੍ਰੀ ਹਿੱਟ.*3.*6/)
  current(free).balls=29
  current(free).score=48
  assert.match(read('pa',leadIn(free),free),/ਆਖਰੀ ਗੇਂਦ.*1 ਦੌੜ ਚਾਹੀਦੀ ਹੈ/)
})

test('skipping to the end of an over or innings announces its settled score',t=>{
  const {read}=device(t)
  let game=createGame(quickSetup(),'skip',17)
  for(const unit of ['over','innings']){
    game=advance(game,unit)
    const {score,wickets}=current(game)
    assert.match(read('hi',unit,game),new RegExp(score+' पर '+wickets+' विकेट'))
    assert.match(read('pa',unit,game),new RegExp(score+' ਤੇ '+wickets+' ਵਿਕਟ'))
  }
})

test('device finishes distinguish extras, a tie, a narrow defence and a last-ball win',t=>{
  const {read}=device(t)
  for(const [seed,margin,hi,pa] of [
    [87,'10 wickets',/नो बॉल.*10 विकेट से जीत/,/ਨੋ ਬਾਲ.*10 ਵਿਕਟਾਂ ਨਾਲ ਜਿੱਤ/],
    [310,'10 wickets',/वाइड.*10 विकेट से जीत/,/ਵਾਈਡ.*10 ਵਿਕਟਾਂ ਨਾਲ ਜਿੱਤ/],
    [443,'',/चौका.*टाई/,/ਚੌਕਾ.*ਟਾਈ/],
    [134,'1 run',/चौका.*1 रन से हार/,/ਚੌਕਾ.*1 ਦੌੜ ਨਾਲ ਹਾਰ/],
    [112,'1 run',/बोल्ड.*1 रन से हार/,/ਬੋਲਡ.*1 ਦੌੜ ਨਾਲ ਹਾਰ/],
    [41,'9 wickets',/छक्का.*आखिरी गेंद.*9 विकेट से जीत/,/ਛੱਕਾ.*ਆਖਰੀ ਗੇਂਦ.*9 ਵਿਕਟਾਂ ਨਾਲ ਜਿੱਤ/]
  ]){
    const setup=quickSetup()
    const game=advance(createGame({...setup,batting_order_a:setup.team_a,batting_order_b:setup.team_b},'close',seed,'daily'),'innings')
    const r=result(game)
    assert.equal(r.margin,margin)
    const call=!r.side?'tie':r.side===current(game).side?'finish':'defend'
    assert.match(read('hi',call,game),hi)
    assert.match(read('pa',call,game),pa)
  }
})

test('recorded direction, pressure and free hits guide delivery calls without replacing milestones',t=>{
  const {read}=device(t)
  for(const [lang,direction,pressure,free,win,fifty] of [
    ['hi',/एक्स्ट्रा कवर.*चौका/,/दबाव/,/फ्री हिट.*चौका/,/चौका.*जीत/,/अर्धशतक/],
    ['pa',/ਐਕਸਟਰਾ ਕਵਰ.*ਚੌਕਾ/,/ਦਬਾਅ/,/ਫ੍ਰੀ ਹਿੱਟ.*ਚੌਕਾ/,/ਚੌਕਾ.*ਜਿੱਤ/,/ਅਰਧ ਸੈਂਕੜਾ/]
  ]){
    const event={outcome:'4',variant:0,sector:'extra cover',pressure_index:.95}
    assert.match(read(lang,'4',event),direction)
    assert.match(read(lang,'0',{...event,outcome:'0'}),pressure)
    assert.match(read(lang,'4',{...event,free_hit:true}),free)
    assert.match(read(lang,'4',{...event,winningBoundary:true}),win)
    assert.match(read(lang,'fifty',{...event,free_hit:true,winningBoundary:true}),fifty)
  }
})

test('a pressure dot gets a short response and a manual replay fades the previous roar',async t=>{
  const sources=[]
  const originalFetch=global.fetch
  global.fetch=async url=>({ok:url.includes('surge'),arrayBuffer:async()=>new ArrayBuffer(1)})
  global.AudioContext=class {
    currentTime=5
    state='running'
    async resume(){}
    async close(){}
    async decodeAudioData(){return {duration:5.4}}
    createGain(){
      return {context:this,gain:{setValueAtTime(){},cancelScheduledValues(){},linearRampToValueAtTime(){}},connect(){},disconnect(){}}
    }
    createBufferSource(){
      const source={connect(){},disconnect(){},start(){},stop(time){this.stopAt=time}}
      sources.push(source)
      return source
    }
  }
  const booth=new Booth(assert.fail)
  t.after(()=>{booth.dispose();delete global.AudioContext;global.fetch=originalFetch})
  booth.unlock()
  await new Promise(resolve=>setImmediate(resolve))
  playCrowdReaction('0',undefined,.3)
  assert.equal(sources.length,0)
  playCrowdReaction('0',undefined,.95)
  assert.equal(sources[0].stopAt,6.2)
  playCrowdReaction('6',undefined,1)
  assert.ok(sources[1].stopAt>8)
  endCrowd()
  booth.unlock()
  assert.equal(sources[1].stopAt,5.1)
  playCrowdReaction('0',undefined,1,undefined,true)
  assert.equal(sources.length,2)
})

test('Punjabi distinguishes the three finishes and both languages use the recorded end-of-over score',t=>{
  const {read}=device(t)
  for(const [ending,phrase] of [['win',/ਛੱਕਾ/],['saved',/ਬਾਊਂਡਰੀ ਬਚਾ ਲਈ/],['catch',/ਕੈਚ/]]){
    let game=showcase(ending)
    for(let i=0;i<6;i++)game=bowl(game)
    const event=current(game).events.at(-1)
    assert.match(read('pa',event.call,event),phrase)
  }
  for(const lang of ['hi','pa']){
    const event={ball:6,outcome:'1',score:94,wickets:3,variant:1}
    assert.match(read(lang,'1',event),/94.*3/)
    assert.doesNotMatch(read(lang,'fifty',event),/94/)
    assert.doesNotMatch(read(lang,'1',{...event,ball:5}),/94/)
    assert.match(read(lang,'0',{...event,outcome:'0',free_hit:true}),/फ्री हिट|ਫ੍ਰੀ ਹਿੱਟ/)
  }
})
