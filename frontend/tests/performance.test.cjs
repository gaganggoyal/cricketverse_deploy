global.React=require('react')
const test=require('node:test')
const assert=require('node:assert/strict')
const {getEventListeners}=require('node:events')
const {act,create}=require('react-test-renderer')
const {FrameMeter,Picture}=require('../src/components/arena/Picture')

function play(meter,quality,ms,count){
  const clip={name:'private match data'}
  meter.setup('3D',1296,quality)
  for(let i=0;i<=count;i++)meter.draw(clip,i*ms,960,540)
  return clip
}

test('Auto retains slow frames across resizes without counting gaps as playback',()=>{
  const meter=new FrameMeter()
  const clip=play(meter,'Auto',60,34)
  assert.equal(meter.draw(clip,5000,768,432),0)
  assert.equal(meter.read().frames,0)
  meter.draw(clip,5020,768,432)
  meter.pause()
  meter.draw(clip,9000,768,432)
  meter.draw(clip,9050,768,432)
  meter.draw(clip,9200,0,0)
  meter.draw(clip,9800,768,432)
  meter.draw({},9999,768,432)
  assert.deepEqual(meter.comparison(),{fallbacks:0,rows:[{
    quality:'Auto',width:768,height:432,frames:36,slow:34,longest:60,
    seconds:2.11,changes:1,fps:17.1,
  }]})
  assert.equal(meter.read().frames,2)
})

test('switches, field view and renderer retries preserve a separate weighted average per mode',()=>{
  const meter=new FrameMeter()
  play(meter,'Full',50,10)
  meter.setup('Fallback')
  meter.setup('Fallback')
  meter.setup('Loading')
  play(meter,'Compact',20,40)
  meter.setup('Field')
  const clip={}
  meter.draw(clip,0,100,50)
  meter.draw(clip,1000,100,50)
  play(meter,'Full',100,10)
  assert.deepEqual(meter.comparison().rows.map(r=>[r.quality,r.fps,r.slow,r.changes]),[
    ['Compact',50,0,0],['Full',13.3,10,0],
  ])
  assert.equal(meter.comparison().fallbacks,1)
  meter.reset()
  assert.deepEqual(meter.comparison(),{fallbacks:0,rows:[]})
  assert.equal(meter.read().frames,0)
  assert.equal(meter.read().width,960)
  assert.equal(meter.draw(clip,6000,960,540),0)
})

function mount(t,writeText){
  const previous=Object.getOwnPropertyDescriptor(global,'navigator')
  Object.defineProperty(global,'navigator',{configurable:true,value:{clipboard:{writeText}}})
  const meter=new FrameMeter()
  play(meter,'Compact',20,50)
  meter.setup('Fallback')
  let view,selected=false
  act(()=>{view=create(React.createElement(Picture,{meter,quality:'Compact'}),{
    createNodeMock:el=>el.type==='textarea'?{select(){selected=true}}:null,
  })})
  t.after(()=>{
    act(()=>view.unmount())
    if(previous)Object.defineProperty(global,'navigator',previous)
    else delete global.navigator
  })
  act(()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}))
  const click=label=>act(async()=>view.root.findAllByType('button').find(b=>b.children[0]===label).props.onClick())
  return {meter,view,click,selected:()=>selected}
}

test('copy is opt-in and contains only the playback measurements, even during fallback',async t=>{
  const reports=[]
  const {meter,view,click}=mount(t,text=>reports.push(text))
  assert.equal(reports.length,0)
  assert.equal(view.root.findAllByType('tbody').length,1)
  await click('Copy report')
  assert.deepEqual(reports,[meter.report()])
  assert.match(reports[0],/Compact · 1.0 s · 50 fps · 0\/50 over 50 ms/)
  assert.match(reports[0],/3D fallbacks · 1/)
  assert.doesNotMatch(reports[0],/private/)
  assert.match(view.root.findByProps({role:'status'}).children.join(''),/copied/)
  await click('Reset')
  assert.equal(view.root.findAllByType('tbody').length,0)
  assert.equal(meter.comparison().fallbacks,0)
})

test('a denied clipboard leaves a selectable snapshot that will not shift during play',async t=>{
  const {meter,view,click,selected}=mount(t,()=>Promise.reject(Error('denied')))
  const report=meter.report()
  await click('Copy report')
  play(meter,'Full',25,40)
  assert.equal(selected(),true)
  const field=view.root.findByType('textarea')
  assert.equal(field.props.readOnly,true)
  assert.equal(field.props.value,report)
})

function browserPlayback(t){
  const meter=new FrameMeter()
  const pending=new Map()
  let id=0,view
  global.document=Object.assign(new EventTarget(),{hidden:false})
  global.window={
    requestAnimationFrame(callback){pending.set(++id,callback);return id},
    cancelAnimationFrame(handle){pending.delete(handle)},
  }
  t.after(()=>{
    act(()=>view?.unmount())
    delete global.window
    delete global.document
  })
  function monitor(enabled,quality='Auto'){
    const picture=React.createElement(Picture,{meter,quality,monitor:enabled})
    act(()=>{if(view)view.update(picture);else view=create(picture)})
    assert.equal(pending.size,enabled?1:0)
  }
  function frame(now){
    assert.equal(pending.size,1)
    const [run]=pending.values()
    pending.clear()
    act(()=>run(now))
  }
  function visibility(hidden){
    document.hidden=hidden
    act(()=>document.dispatchEvent(new Event('visibilitychange')))
  }
  monitor(true)
  return {meter,view,monitor,frame,visibility,pending}
}

test('browser frames include gaps between deliveries, resizes and quality modes while the panel is closed',t=>{
  const {meter,monitor,frame}=browserPlayback(t)
  const clip={}
  meter.setup('3D',3312,'Auto')
  frame(0)
  meter.draw(clip,0,960,540)
  frame(50)
  meter.draw(clip,50,960,540)
  frame(100)
  meter.draw(clip,100,768,432)
  meter.pause() // The renderer stops drawing between deliveries.
  frame(340.75)
  assert.equal(meter.session().fps,undefined)
  meter.setup('3D',1296,'Compact')
  monitor(true,'Compact')
  frame(500)
  meter.draw({},500,480,270)
  assert.deepEqual(meter.session(),{frames:4,slow:2,seconds:.5,longest:241,fps:8})
  assert.match(meter.report(),/Active 3D playback including replays/)
  assert.match(meter.report(),/Browser frames · 0.5 s · 2\/4 over 50 ms · 241 ms longest/)
  assert.match(meter.report(),/Includes camera changes and time between balls/)
  assert.deepEqual(meter.comparison().rows.map(r=>[r.quality,r.frames,r.slow]),[['Auto',1,0]])
})

test('hidden tabs and pauses break the browser sample and unmount removes the clock and listener',t=>{
  const {meter,view,monitor,frame,visibility,pending}=browserPlayback(t)
  frame(300)
  frame(316)
  visibility(true)
  assert.equal(pending.size,0)
  visibility(false)
  frame(1500)
  frame(1520)
  monitor(false)
  monitor(true)
  frame(10000)
  frame(10050)
  assert.deepEqual(meter.session(),{frames:3,slow:0,seconds:.086,longest:50,fps:undefined})
  assert.doesNotMatch(meter.report(),/Active 3D playback/)
  act(()=>view.unmount())
  assert.equal(pending.size,0)
  assert.equal(getEventListeners(document,'visibilitychange').length,0)
})

test('Reset clears both measurements and the next browser frame starts a fresh interval',t=>{
  const {meter,view,frame}=browserPlayback(t)
  play(meter,'Auto',20,30)
  frame(0)
  frame(600)
  act(()=>view.root.findByType('details').props.onToggle({currentTarget:{open:true}}))
  act(()=>view.root.findAllByType('button').find(b=>b.children[0]==='Reset').props.onClick())
  assert.deepEqual(meter.comparison().rows,[])
  assert.deepEqual(meter.session(),{frames:0,slow:0,seconds:0,longest:0,fps:undefined})
  assert.doesNotMatch(meter.report(),/Browser frames/)
  frame(1800)
  frame(1825)
  assert.deepEqual(meter.session(),{frames:1,slow:0,seconds:.025,longest:25,fps:undefined})
})
