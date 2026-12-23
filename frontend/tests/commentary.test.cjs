const { test } = require('node:test')
const assert = require('node:assert/strict')
const { resolveObjectURL } = require('node:buffer')
const { readdirSync } = require('node:fs')
const { Booth } = require('../src/game/audio')
const { advance, bowl, chances, createGame, current, quickSetup, startChase } = require('../src/game/engine')
const { recordingId, recordingKeys, readVoice, saveVoices, removeVoice } = require('../src/game/recordings')
const lines = require('../src/data/broadcast.json')
const settle = () => new Promise(resolve => setImmediate(resolve))
const take = id => ({ id, audio:new Blob([id], {type:'audio/wav'}) })

test('a saved T20 rotates the recorded takes across innings without repeating a skipped single',()=>{
  for(const seed of [2,9,34,68,77,91]){
    const first=advance(createGame(quickSetup('MI','CSK','T20'),'voice',seed),'innings')
    const game=advance(startChase(JSON.parse(JSON.stringify(first))),'innings')
    const calls=new Map(), counts=new Map()
    const all=game.innings.flatMap(frame=>frame.events)
    for(const e of all){
      const key=e.call+'-'+e.variant
      counts.set(key,(counts.get(key)??0)+1)
      if(!['0','1','2','4','6','yorker','fullFour','shortSix'].includes(e.call))continue
      const size=lines[e.call].length
      const next=calls.has(e.call)?(calls.get(e.call)+1)%size:seed%size
      const keepStrike=e.call==='1'&&(e.ball===6||e===all.at(-1))
      assert.equal(e.variant,keepStrike&&next===4?5:next)
      calls.set(e.call,e.variant)
    }
    assert.ok(counts.size>all.length*.5)
    assert.ok(Math.max(...counts.values())<=6)
  }
})

// Model IndexedDB's commit boundary and hold a read to exercise races with
// the next ball, a pause, or an unmount. No recordings are sent over HTTP.
function fixture() {
  const data = new Map(), reads = [], urls = [], errors = [], pending = []
  const control = { hold:false, failWrite:false, failPlay:false }
  global.indexedDB = {
    open() {
      const connection = {result:{
        close(){},
        transaction(name,mode) {
          assert.equal(name,'recordings')
          const writes = new Map(data)
          let pause = false, aborted = false
          const tx = {
            abort(){aborted=true},
            objectStore: () => ({
              getAllKeys: () => ({ result:[...data.keys()] }),
              get(id) {
                reads.push(id)
                pause=control.hold
                return {result:data.get(id)}
              },
              put(value) {writes.set(value.id,value);return {result:value.id}},
              delete(id) {writes.delete(id);return {}},
            })
          }
          const finish = () => {
            if(aborted)return
            if(mode==='readwrite'){
              if(control.failWrite){tx.error=new Error('Quota exceeded');tx.onabort();return}
              data.clear()
              writes.forEach((v,k)=>data.set(k,v))
            }
            tx.oncomplete()
          }
          queueMicrotask(()=>pause?pending.push(finish):finish())
          return tx
        }
      }}
      queueMicrotask(()=>connection.onsuccess())
      return connection
    }
  }
  global.Audio = class {
    pause(){}
    async play(){
      urls.push(this.src)
      if(control.failPlay==='all'||(control.failPlay==='local'&&this.src.startsWith('blob:')))throw Error('Unsupported')
    }
  }
  const booth=new Booth(error=>errors.push(error))
  return {booth,reads,urls,errors,control,pending}
}

test('each bundled filename maps to a unique local recording key and all match variants play',async()=>{
  const {booth,urls}=fixture()
  const stems=readdirSync('public/commentary').filter(name=>name.endsWith('.mp3')).map(name=>name.slice(0,-4))
  assert.equal(new Set(stems.map(recordingId)).size,stems.length)
  assert.equal(recordingId('show-start-0'),'start')
  assert.equal(recordingId('Run-out-1'),'Run-out-1')
  // A disabled IndexedDB must leave seeded lead-ins and scorecard calls intact.
  delete global.indexedDB
  for (const [call,variants] of Object.entries(lines)){
    for (let i=0;i<variants.length;i++){
      const stem=call.replace(' ','-')+'-'+i
      assert.ok(stems.includes(stem))
      await booth.loadVoices(call,i)
      booth.say('en',call)
      assert.equal(urls.at(-1),'/commentary/'+stem+'.mp3')
      booth.say('en',call,{variant:0})
      assert.equal(urls.at(-1),'/commentary/'+call.replace(' ','-')+'-0.mp3')
    }
  }
  for(const {id,bowl_type} of require('../src/data/players').ALL_PLAYERS){
    booth.say('en','bat-'+id)
    if(bowl_type)booth.say('en','bowl-'+id)
  }
  for(let i=1;i<=36;i++){
    booth.say('en','chase-'+i)
    if(i<=6)booth.say('en','last-'+i)
  }
  for(const {id} of require('../src/data/showcase.json'))booth.say('en','show-'+id)
  assert.deepEqual(new Set(urls),new Set(stems.map(stem=>'/commentary/'+stem+'.mp3')))
  booth.dispose()
})

test('preload just the opener, fetch exact saved variants and use legacy showcase IDs', async()=>{
  const {booth,urls,reads}=fixture()
  const ids=['open-1','Run-out-1','high','win','6-3','last-5-0']
  await saveVoices(ids.map(take))
  assert.deepEqual(await recordingKeys(),new Set(ids))
  await booth.loadVoices('open')
  assert.deepEqual(reads,['open-1'])
  booth.say('en','open')
  assert.equal(await resolveObjectURL(urls[0]).text(),'open-1')
  booth.say('en','Run out',{variant:0})
  assert.equal(urls[1],'/commentary/Run-out-0.mp3')
  assert.equal(resolveObjectURL(urls[0]),undefined)
  for(const [id,call,event] of [
    ['Run-out-1','Run out',{variant:1}],
    ['high','show-high'],
    ['6-3','6',{variant:3}],
    ['win','6',{variant:3,cue:'win'}],
    ['last-5-0','last-5'],
  ]){
    booth.say('en',call,event)
    await settle()
    assert.equal(await resolveObjectURL(urls.at(-1)).text(),id)
  }
  booth.dispose()
  assert.equal(resolveObjectURL(urls.at(-1)),undefined)
  await removeVoice('open-1')
  assert.equal(await readVoice('open-1'),undefined)
})

test('a late read cannot interrupt newer commentary or play after mute or dispose',async()=>{
  const {booth,control,pending,urls}=fixture()
  await saveVoices([take('Caught-1')])
  await booth.loadVoices()
  control.hold=true
  for(const cancel of [()=>booth.say('en','daily'),()=>booth.mute(),()=>booth.dispose()]){
    booth.say('en','Caught',{variant:1})
    await settle()
    cancel()
    pending.shift()()
    await settle()
  }
  booth.say('en','open')
  assert.deepEqual(urls,['/commentary/daily-0.mp3'])
})

test('a stalled take falls back once and ignores a late storage response',async()=>{
  const {booth,control,pending,urls}=fixture()
  await saveVoices([take('Caught-1')])
  await booth.loadVoices()
  control.hold=true
  const realTimer=global.setTimeout
  let timeout
  try {
    global.setTimeout=(callback,delay)=>{
      assert.equal(delay,250)
      timeout=callback
      return 0
    }
    booth.say('en','Caught',{variant:1})
  } finally {global.setTimeout=realTimer}
  await settle()
  timeout()
  await settle()
  assert.deepEqual(urls,['/commentary/Caught-1.mp3'])
  pending.shift()()
  await settle()
  assert.equal(urls.length,1)
  booth.dispose()
})

test('refreshing the voice pack discards stale preloads, missing or broken takes use the same bundled variant',async()=>{
  const {booth,control,pending,urls,errors}=fixture()
  await saveVoices([take('open-0'),take('Run-out-1')])
  control.hold=true
  const old=booth.loadVoices('open')
  await settle()
  await saveVoices([{id:'open-0',audio:new Blob(['new'])}])
  control.hold=false
  await booth.loadVoices('open')
  pending.shift()()
  await old
  booth.say('en','open')
  assert.equal(await resolveObjectURL(urls.at(-1)).text(),'new')
  control.failPlay='local'
  booth.say('en','Run out',{variant:1})
  await settle()
  assert.equal(urls.at(-1),'/commentary/Run-out-1.mp3')
  assert.equal(resolveObjectURL(urls.at(-2)),undefined)
  assert.deepEqual(errors,[])
  await booth.loadVoices()
  await removeVoice('Run-out-1')
  booth.say('en','Run out',{variant:1})
  await settle()
  assert.equal(urls.at(-1),'/commentary/Run-out-1.mp3')
  control.failPlay='all'
  booth.say('en','finish')
  await settle()
  assert.equal(errors.length,1)
  booth.dispose()
})

test('an aborted pack write leaves all previously stored recordings in place',async()=>{
  const {control}=fixture()
  await saveVoices([take('start')])
  control.failWrite=true
  await assert.rejects(saveVoices([]),/No takes/)
  await assert.rejects(saveVoices([{id:'start',audio:new Blob(['replacement'])},take('win')]),/Quota/)
  assert.deepEqual(await recordingKeys(),new Set(['start']))
  assert.equal(await (await readVoice('start')).text(),'start')
})

test('early breakthrough plays once for the first wicket, preserving the dismissal and hat-trick',async()=>{
  const {booth,urls}=fixture()
  function roll(g,target,rest=.53){
    let lo=0
    for(const [outcome,p] of chances(g)){
      if(outcome===target){
        const draws=[lo+p/2]
        return bowl(g,()=>draws.shift()??rest)
      }
      lo+=p
    }
    assert.fail('No probability for '+target)
  }
  const start=createGame(quickSetup(),'early',513)
  const one=roll(start,'W')
  const e=current(one).events[0]
  assert.equal(e.call,'first')
  assert.equal(e.wicket_type,'Bowled')
  assert.equal(e.variant,0)
  booth.say('en',e.call,e)
  assert.equal(urls.at(-1),'/commentary/first-0.mp3')
  await saveVoices([take('first-0')])
  await booth.loadVoices()
  booth.say('en',e.call,e)
  await settle()
  assert.equal(await resolveObjectURL(urls.at(-1)).text(),'first-0')
  const three=roll(roll(one,'W'),'W')
  assert.deepEqual(current(three).events.map(event=>event.call),['first','Bowled','hat'])
  const directHit=current(roll(start,'W',.95)).events[0]
  assert.equal(directHit.call,'first')
  assert.equal(directHit.wicket_type,'Run out')
  assert.equal(current(roll(roll(roll(roll(start,'0'),'0'),'0'),'W')).events.at(-1).call,'Bowled')
  assert.equal(current(roll(createGame(quickSetup(),'short',513,'daily'),'W')).events[0].call,'Bowled')
  booth.dispose()
})
