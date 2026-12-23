global.self=global
const test=require('node:test')
const assert=require('node:assert/strict')
global.React=require('react')
const {create,act}=require('react-test-renderer')
const Studio=require('../src/app/studio/page').default
const {Booth}=require('../src/game/audio')
global.document={addEventListener(){},removeEventListener(){}}
global.window={addEventListener(){},removeEventListener(){}}
const database=new Map()
// A local transaction double exercises the real object store keys and Blob path.
global.indexedDB={
  open(){
    const req={result:{
      close(){},
      transaction(){
        const tx={objectStore:()=>({
          getAllKeys:()=>({result:[...database.keys()]}),
          get:id=>({result:database.get(id)}),
          put:r=>{database.set(r.id,r);return {result:r.id}},
          delete:id=>{database.delete(id);return {}}
        })}
        queueMicrotask(()=>tx.oncomplete())
        return tx
      }
    }}
    queueMicrotask(()=>req.onsuccess())
    return req
  }
}
let duration=1.8
global.OfflineAudioContext=class {async decodeAudioData(){return {duration}}}
const audio=[]
global.Audio=class {async play(){audio.push(this.src)} pause(){}}

test('studio previews, checks duration, saves locally, plays the override and restores the bundled call',async()=>{
  let page
  await act(async()=>{page=create(React.createElement(Studio))})
  const button=label=>page.root.findAllByType('button').find(b=>b.children.includes(label))
  const file=new Blob(['demo audio'],{type:'audio/wav'})
  const add=()=>act(async()=>page.root.findByProps({'aria-label':'Audio file'}).props.onChange({target:{files:[file]}}))
  duration=4
  await add()
  assert.equal(button('Use in showcase').props.disabled,true)
  await act(async()=>button('Discard preview').props.onClick())
  duration=1.8
  await add()
  assert.equal(database.size,0)
  await act(async()=>button('Use in showcase').props.onClick())
  assert.equal(database.get('start').audio,file)
  const play=async()=>{
    const booth=new Booth(assert.fail)
    await booth.loadVoices()
    booth.say('en','show-start')
    booth.dispose()
    return audio.at(-1)
  }
  assert.ok((await play()).startsWith('blob:'))
  await act(async()=>button('Remove saved take').props.onClick())
  assert.equal(await play(),'/commentary/show-start-0.mp3')
  await act(async()=>page.unmount())
})

test('microphone is requested on demand and all tracks stop when the studio closes',async()=>{
  let page,requested=0,stopped=0
  Object.defineProperty(global,'navigator',{configurable:true,value:{mediaDevices:{
    async getUserMedia(){requested++;return {getTracks:()=>[{stop(){stopped++}}]}}
  }}})
  global.MediaRecorder=class {
    constructor(stream){this.stream=stream}
    start(){this.state='recording'}
    stop(){this.state='inactive';queueMicrotask(()=>this.onstop())}
  }
  await act(async()=>{page=create(React.createElement(Studio))})
  assert.equal(requested,0)
  const record=page.root.findAllByType('button').find(b=>b.children.includes('Record'))
  await act(async()=>record.props.onClick())
  assert.equal(requested,1)
  await act(async()=>page.unmount())
  assert.ok(stopped>=1)
  assert.equal(database.size,0)
})


test('catalog matches the recording session and every bundled English file',()=>{
  const {catalog,sheet}=require('../src/app/studio/catalog')
  const fs=require('node:fs')
  const rows=fs.readFileSync('../docs/quickcric-audit/commentary-session.csv','utf8').trim().split(/\r?\n/).slice(1)
  const files=fs.readdirSync('public/commentary').filter(f=>f.endsWith('.mp3'))
  const calls=new Map(catalog.map(cue=>[cue.stem,cue]))
  assert.equal(calls.size,606)
  assert.equal(calls.size,rows.length)
  assert.ok(decodeURIComponent(sheet).includes('show-start-0.wav,caller,3,'))
  assert.deepEqual(Array.from(calls.keys(),key=>key+'.mp3').sort(),files.sort())
  for(const row of rows){
    const [,stem,speaker,seconds,text]=row.match(/^(.+)\.wav,([^,]+),([.\d]*),(.*)$/)
    const line=calls.get(stem)
    assert.equal(line.speaker,speaker,stem)
    assert.equal(line.seconds,Number(seconds)||4,stem)
    assert.equal(line.text,text.replace(/^"|"$/g,'').replace(/""/g,'"'),stem)
  }
})

test('studio searches the full script, saves match calls and confirms only validated batch files',async()=>{
  const file=name=>Object.assign(new Blob(['audio'],{type:'audio/wav'}),{name})
  let page
  duration=1.7
  database.clear()
  await act(async()=>{page=create(React.createElement(Studio))})
  const button=label=>page.root.findAllByType('button').find(b=>b.children.includes(label))
  const input=label=>page.root.findByProps({'aria-label':label})
  const filter=(label,value)=>act(async()=>input(label).props.onChange({target:{value}}))
  const first=()=>page.root.findAllByType('audio')[0].props.src
  await filter('Call group','Match calls')
  await filter('Speaker','analyst')
  await filter('Search calls','open-1')
  assert.equal(first(),'/commentary/open-1.mp3')
  const open=file('ad-lib.wav')
  await act(async()=>input('Audio file').props.onChange({target:{files:[open]}}))
  assert.equal(input('Search calls').props.disabled,true)
  await act(async()=>button('Use in matches').props.onClick())
  assert.equal(database.get('open-1').audio,open)
  const replacement=file('open-1.wav')
  const submit=()=>act(async()=>input('Named audio files').props.onChange({currentTarget:{
    files:[replacement,file('show-start-0.mp3'),file('unknown.wav'),file('open-1.mp3'),new File([],'open-0.wav')]
  }}))
  await submit()
  assert.equal(database.size,1)
  assert.equal(page.root.findAllByType('li').length,3)
  await act(async()=>button('Cancel batch').props.onClick())
  assert.equal(database.get('open-1').audio,open)
  await submit()
  await act(async()=>button('Save accepted takes').props.onClick())
  assert.equal(database.size,2)
  assert.equal(database.get('open-1').audio,replacement)
  assert.equal(database.get('start').audio.name,'show-start-0.mp3')
  await filter('Call group','Saved')
  await filter('Speaker','Both voices')
  await filter('Search calls','')
  assert.equal(input('Matching calls').findAllByType('button').length,2)
  await act(async()=>page.unmount())
  database.clear()
})

test('batch validator rejects silent, oversized, broken and overlong cues',async()=>{
  const {checkPack}=require('../src/app/studio/catalog')
  const original=global.OfflineAudioContext
  global.OfflineAudioContext=class {
    async decodeAudioData(bytes){
      if(bytes.byteLength===3)throw Error('decode failure')
      return {duration:bytes.byteLength,numberOfChannels:1,getChannelData:()=>[bytes.byteLength===2?0:.8]}
    }
  }
  try{
    const files=[new File(['xx'],'open-0.wav'),new File(['xxx'],'last-0.wav'),
      new File(['xxxx'],'show-last-0.wav'),new File(['x'],'show-high-0.mp3'),{name:'show-start-0.wav',size:6000000}]
    const pack=await checkPack(files,()=>true)
    assert.deepEqual(pack.accepted.map(item=>item.id),['high'])
    assert.match(pack.issues[0],/sound/)
    assert.match(pack.issues[1],/play/)
    assert.match(pack.issues[2],/Longer/)
    assert.match(pack.issues[3],/5 MB/)
  }finally{global.OfflineAudioContext=original}
})
