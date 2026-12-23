const test=require('node:test')
const assert=require('node:assert/strict')
const {Booth}=require('../src/game/audio')
const {playContact,playBounce,playCrowdReaction,quietCrowd,endCrowd}=require('../src/lib/crowdSound')
const settle=()=>new Promise(resolve=>setImmediate(resolve))

function setup(t,onError=assert.fail){
  const urls=[],voice=[],sources=[],effects=[],gains=[],effectBuses=[]
  global.fetch=async url=>{
    urls.push(url)
    return {ok:true,arrayBuffer:async()=>url}
  }
  global.Audio=class {
    constructor(){global.Audio.instance=this}
    pause(){}
    async play(){voice.push([this.src,this.volume])}
  }
  global.AudioContext=class {
    constructor(){global.AudioContext.instance=this}
    currentTime=1
    destination={}
    state='running'
    async resume(){}
    async close(){this.state='closed'}
    async decodeAudioData(url){
      const duration=url.includes('surge')?5.4:18
      const data=new Float32Array(duration*100)
      return {url,length:data.length,sampleRate:100,duration,numberOfChannels:1,getChannelData:()=>data}
    }
    createGain(){
      const gain={value:1,cancelScheduledValues(){},setValueAtTime(v){this.value=v},
        linearRampToValueAtTime(v){this.value=v},exponentialRampToValueAtTime(v){this.value=v}}
      gains.push(gain)
      return {context:this,gain,connect(bus){this.bus=bus},disconnect(){}}
    }
    createBufferSource(){
      const source={connect(bus){this.bus=bus},disconnect(){},start(_,offset){this.offset=offset},
        stop(when){this.until=when}}
      sources.push(source)
      return source
    }
    createOscillator(){
      return {frequency:{setValueAtTime(f){effects.push(f)},exponentialRampToValueAtTime(){}},
        connect(bus){effectBuses.push(bus)},start(){},stop(){}}
    }
  }
  const booth=new Booth(onError)
  t.after(()=>booth.dispose())
  return {booth,voice,urls,sources,effects,gains,effectBuses}
}

test('stadium audio loops, saves get a reaction, close cheers crossfade and auto replays skip the second roar',async t=>{
  const {booth,urls,sources,effects}=setup(t)
  booth.unlock()
  await settle()
  assert.deepEqual(urls,['/arena/terrace.mp3','/arena/surge.mp3'])
  assert.equal(sources.length,1)
  const bed=sources[0]
  assert.equal(bed.loop,true)
  assert.ok(bed.loopStart<bed.loopEnd&&bed.loopEnd<bed.buffer.duration)
  playBounce(140,'bouncy')
  playContact('4')
  assert.equal(effects.length,2)
  playCrowdReaction('2')
  assert.equal(sources.length,1)
  playCrowdReaction('2',undefined,.9,'saved')
  assert.equal(sources.length,2)
  const saved=sources[1]
  assert.ok(saved.until>4)
  playCrowdReaction('W','Bowled',1,'bowled',true)
  assert.equal(effects.length,5)
  assert.equal(sources.length,2)
  playCrowdReaction('6',undefined,1,'win')
  assert.equal(saved.until,1.1)
  const win=sources[2]
  assert.ok(win.until-1+win.offset<=win.buffer.duration)
  assert.notEqual(saved.offset,win.offset)
  endCrowd()
  playContact('6')
  assert.equal(effects.length,5)
  booth.unlock()
  await settle()
  assert.equal(sources.length,3)
  assert.equal(urls.length,2)
  quietCrowd()
  playCrowdReaction('6')
  assert.equal(sources.length,3)
})

test('voice and stadium levels stay independent and survive pause and resume',async t=>{
  const {booth,voice,gains}=setup(t)
  booth.levels(.64,.2)
  booth.unlock()
  await settle()
  booth.say('en','open')
  assert.equal(voice[0][1],.64)
  assert.equal(gains[0].value,.2)
  booth.levels(0,1)
  booth.say('en','finish')
  assert.equal(voice.length,1)
  assert.equal(gains[0].value,1)
  booth.mute()
  const count=gains.length
  booth.unlock()
  await settle()
  booth.say('en','open')
  assert.equal(voice.length,1)
  assert.equal(gains[count].value,1)
  booth.levels(1,0)
  booth.say('en','finish')
  assert.equal(voice[1][1],1)
  assert.equal(gains[count].value,0)
})

test('suspended audio does not queue old bounces, contacts, wickets or roars to play on resume',async t=>{
  const {booth,sources,effects}=setup(t)
  booth.unlock()
  await settle()
  const ctx=AudioContext.instance
  const before=sources.length
  for(const state of ['suspended','interrupted']){
    ctx.state=state
    playBounce(132)
    playContact('6')
    playCrowdReaction('W','Bowled')
  }
  assert.deepEqual(effects,[])
  assert.equal(sources.length,before)
  ctx.state='running'
  playBounce(132)
  playContact('6')
  playCrowdReaction('6')
  assert.equal(effects.length,2)
  assert.equal(sources.length,before+1)
})

test('drop stalled English calls at the next play without cutting off one already speaking',async t=>{
  const errors=[],starts=[]
  let pauses=0
  global.Audio=class {
    play(){return new Promise((resolve,reject)=>starts.push({resolve,reject}))}
    pause(){pauses++}
  }
  const booth=new Booth(error=>errors.push(error))
  t.after(()=>booth.dispose())
  booth.say('en','open')
  booth.dropPending()
  assert.equal(pauses,1)
  booth.say('en','free')
  starts[0].reject(Error('Late abort'))
  await settle()
  booth.dropPending()
  assert.equal(pauses,3)
  booth.say('en','level')
  starts[2].resolve()
  await settle()
  const count=pauses
  booth.dropPending()
  assert.equal(pauses,count)
  assert.deepEqual(errors,[])
})

test('the voice slider caps major calls, scales routine calls and leaves lead-ins and fast play intact',async t=>{
  const {booth}=setup(t)
  booth.levels(.8,.3)
  for(const [call,gain,rate,event] of [
    ['open',1,1], ['0',.68,1], ['1',.68,1], ['4',.88,1], ['6',1,1.04],
    ['Bowled',1,1.04], ['hat',1,1.04], ['tie',1,1.04], ['finish',1,1.04],
    ['2',1,1.04,{variant:0,outcome:'2',cue:'saved'}],
  ]){
    booth.say('en',call,event)
    assert.equal(Audio.instance.volume,.8*gain)
    assert.equal(Audio.instance.playbackRate,rate)
    assert.equal(Audio.instance.preservesPitch,rate===1)
  }
  booth.say('en','1',undefined,2)
  assert.equal(Audio.instance.playbackRate,1.22)
  booth.levels(.5,.3)
  assert.equal(Audio.instance.volume,.5*.68)
  booth.say('en','Bowled',undefined,3)
  assert.equal(Audio.instance.playbackRate,1.22)
  assert.equal(Audio.instance.preservesPitch,true)
  assert.equal(Audio.instance.volume,.5)
})

test('studio overrides retain the recorded pitch and pace after a big bundled call',async t=>{
  const {booth}=setup(t)
  const take=new Blob(['studio recording'])
  global.indexedDB={open(){
    const request={result:{
      close(){},
      transaction(){
        const tx={objectStore:()=>({
          getAllKeys:()=>({result:['Bowled-0']}),
          get:()=>({result:{audio:take}}),
        })}
        queueMicrotask(()=>tx.oncomplete())
        return tx
      },
    }}
    queueMicrotask(()=>request.onsuccess())
    return request
  }}
  t.after(()=>{delete global.indexedDB})
  await booth.loadVoices('Bowled')
  booth.say('en','6')
  assert.equal(Audio.instance.preservesPitch,false)
  booth.say('en','Bowled')
  assert.match(Audio.instance.src,/^blob:/)
  assert.equal(Audio.instance.playbackRate,1)
  assert.equal(Audio.instance.preservesPitch,true)
})

test('a buffering call releases the crowd and can resume until the next ball',async t=>{
  const {booth,gains}=setup(t)
  booth.unlock()
  booth.say('en','Bowled',undefined,1,assert.fail)
  await settle()
  const recordings=gains[1], audio=Audio.instance
  const {onplaying,onwaiting,onended}=audio
  audio.HAVE_FUTURE_DATA=3
  audio.readyState=2
  onwaiting()
  assert.equal(recordings.value,1)
  audio.readyState=4
  onplaying()
  onwaiting() // delayed waiting event after buffering already finished
  booth.dropPending()
  assert.equal(recordings.value,.54)
  audio.ended=false
  onended()
  assert.equal(recordings.value,.54)
  audio.readyState=2
  onwaiting()
  booth.dropPending()
  audio.ended=true
  onplaying()
  onended()
  assert.equal(recordings.value,1)
})

test('only recorded crowd tracks dip during speech and a natural ending chains once',async t=>{
  const {booth,sources,gains,effectBuses}=setup(t)
  booth.levels(.75,.34)
  booth.unlock()
  await settle()
  const [output,recordings]=gains
  let endings=0
  booth.say('en','Bowled',undefined,1,()=>{endings++;booth.say('en','defend')})
  assert.equal(recordings.value,1)
  await settle()
  assert.equal(recordings.value,.54)
  assert.equal(output.value,.34)
  playCrowdReaction('W','Bowled')
  assert.equal(sources.length,2)
  for(const source of sources)assert.equal(source.bus.bus.gain,recordings)
  assert.equal(effectBuses.length,3)
  for(const level of effectBuses)assert.equal(level.bus.gain,output)
  const {onpause,onplaying,onended,onerror}=Audio.instance
  onpause()
  assert.equal(recordings.value,1)
  assert.equal(endings,0)
  onplaying()
  assert.equal(recordings.value,.54)
  booth.levels(.5,.2)
  assert.equal(output.value,.2)
  onended()
  await settle()
  assert.match(Audio.instance.src,/defend-/)
  for(const stale of [onended,onpause,onerror])stale()
  assert.equal(endings,1)
  assert.equal(recordings.value,.54)
  Audio.instance.onended()
  onplaying()
  assert.equal(recordings.value,1)
  assert.equal(output.value,.2)
})

test('failed playback, muting, replacement and late completion cannot start an old result or strand a quiet crowd',async t=>{
  const errors=[]
  const {booth,gains}=setup(t,message=>errors.push(message))
  booth.unlock()
  await settle()
  const recordings=gains[1]
  let endings=0
  const wicket=()=>booth.say('en','Bowled',undefined,1,()=>{endings++})
  for(const interrupt of [()=>booth.stopCall(),()=>booth.levels(0,.6),()=>Audio.instance.onerror(),()=>booth.say('en','open')]){
    booth.levels(1,.6)
    wicket()
    await settle()
    const stale=Audio.instance.onended
    assert.equal(recordings.value,.54)
    interrupt()
    stale()
    assert.equal(recordings.value,1)
    assert.equal(endings,0)
  }
  await settle()
  assert.equal(recordings.value,.54)
  Audio.instance.play=async()=>{throw Error('offline')}
  wicket()
  await settle()
  assert.equal(errors.length,2)
  assert.equal(recordings.value,1)
  Audio.instance.play=async()=>{}
  wicket()
  await settle()
  const stale=Audio.instance.onended
  booth.mute()
  stale()
  assert.equal(recordings.value,1)
  assert.equal(endings,0)
})

test('Hindi and Punjabi lower the crowd only while audible and release it through failure and cancellation',async t=>{
  const errors=[],calls=[]
  const {booth,gains}=setup(t,message=>errors.push(message))
  global.window={speechSynthesis:{speak(line){calls.push(line)},cancel(){calls.at(-1).onerror()}}}
  global.SpeechSynthesisUtterance=class {constructor(text){this.text=text}}
  t.after(()=>{delete global.window;delete global.SpeechSynthesisUtterance})
  booth.levels(.6,.8)
  booth.unlock()
  await settle()
  const recordings=gains[1]
  booth.say('hi','1')
  const one=calls[0]
  assert.equal(one.volume,.6*.68)
  assert.equal(one.rate,1)
  assert.equal(recordings.value,1)
  one.onstart()
  assert.equal(recordings.value,.54)
  one.onpause()
  assert.equal(recordings.value,1)
  one.onresume()
  assert.equal(recordings.value,.54)
  booth.say('pa','Bowled')
  assert.equal(recordings.value,1)
  const wicket=calls[1]
  assert.equal(wicket.volume,.6)
  assert.equal(wicket.rate,1.04)
  wicket.onstart()
  one.onend()
  assert.equal(recordings.value,.54)
  wicket.onerror()
  assert.equal(recordings.value,1)
  wicket.onstart()
  assert.equal(recordings.value,1)
  assert.equal(errors.length,1)
  booth.say('hi','finish')
  calls.at(-1).onstart()
  assert.equal(recordings.value,.54)
  calls.at(-1).onend()
  assert.equal(recordings.value,1)
})
