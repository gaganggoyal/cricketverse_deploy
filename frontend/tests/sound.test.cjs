const test=require('node:test')
const assert=require('node:assert/strict')
const {Booth}=require('../src/game/audio')
const {playContact,playBounce,playCrowdReaction,quietCrowd,endCrowd}=require('../src/lib/crowdSound')
const settle=()=>new Promise(resolve=>setImmediate(resolve))

function setup(t){
  const urls=[],voice=[],sources=[],effects=[],gains=[]
  global.fetch=async url=>{
    urls.push(url)
    return {ok:true,arrayBuffer:async()=>url}
  }
  global.Audio=class {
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
      return {context:this,gain,connect(){},disconnect(){}}
    }
    createBufferSource(){
      const source={connect(){},disconnect(){},start(_,offset){this.offset=offset},
        stop(when){this.until=when}}
      sources.push(source)
      return source
    }
    createOscillator(){
      return {frequency:{setValueAtTime(f){effects.push(f)},exponentialRampToValueAtTime(){}},
        connect(){},start(){},stop(){}}
    }
  }
  const booth=new Booth(assert.fail)
  t.after(()=>booth.dispose())
  return {booth,voice,urls,sources,effects,gains}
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
