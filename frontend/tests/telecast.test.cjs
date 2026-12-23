const test=require('node:test')
const assert=require('node:assert/strict')
const {register}=require('node:module')
const {EventEmitter,once}=require('node:events')
global.React=require('react')
const {create,act}=require('react-test-renderer')
const {Telecast,short}=require('../src/components/arena/Telecast')
const {FrameMeter}=require('../src/components/arena/Picture')
const {createGame,quickSetup,current,bowl}=require('../src/game/engine')
const {contact,finish}=require('../src/game/flight')
const {betweenWickets,crossed,sprintProgress}=require('../src/components/match/running')

// Keep the real lazy import and React lifecycle. Only replace the browser
// renderer in this test process, so a WebGL device is not needed.
const moduleURL=source=>'data:text/javascript,'+encodeURIComponent(source)
register(moduleURL(`
  export function resolve(id,context,next){
    if(id!=='@/components/match/MatchEngine3D')return next(id,context)
    return {shortCircuit:true,url:"data:text/javascript,export const CricketEngine=globalThis.TestRenderer"}
  }
`))
const scenes=[]
const created=new EventEmitter()
global.TestRenderer=class {
  constructor(canvas,bat,bowl,night,engine,women,quality,cast,fallback){
    this.canvas=canvas
    this.fallback=fallback
    this.disposals=0
    scenes.push(this)
    created.emit('scene',this)
  }
  lineup(){}
  setPitch(){}
  setScore(...score){this.score=score}
  frameInterval(ms){this.interval=ms}
  draw(event,progress){this.event=event;this.progress=progress}
  dispose(){this.disposals++}
}

function mount(t){
  const game=createGame(quickSetup(),'retry',2232)
  const next=bowl(game)
  const clip={e:current(next).events[0],frame:current(game),next,duration:8000}
  const meter=new FrameMeter()
  const props={game,clip,t:.99,camera:'TV',paused:false,meter,quality:'Auto'}
  const canvases=[]
  scenes.length=0
  let view
  const render=()=>React.createElement(Telecast,props)
  act(()=>{view=create(render(),{createNodeMock(el){
    if(el.type!=='canvas')return null
    const canvas=Object.assign(new EventTarget(),{width:960,height:540})
    canvases.push(canvas)
    return canvas
  }})})
  t.after(()=>act(()=>view.unmount()))
  const update=changes=>act(()=>{Object.assign(props,changes);view.update(render())})
  const ready=async()=>{
    await act(async()=>{
      if(scenes.at(-1)?.canvas!==canvases.at(-1))
        await once(created,'scene',{signal:AbortSignal.timeout(10000)})
    })
    assert.equal(meter.source,'3D')
    return scenes.at(-1)
  }
  const tracker=()=>{
    assert.equal(view.root.findAllByProps({'aria-label':'Overhead shot tracker'}).length,1)
    assert.equal(view.root.findByProps({className:'qc-total'}).findByType('strong').children.join(''),'6/0')
  }
  const retry=()=>act(()=>view.root.findByProps({'aria-label':'Retry 3D broadcast'}).props.onClick())
  return {update,ready,tracker,retry,meter,canvases,clip,view}
}

test('only an active, visible broadcast animates the crowd between deliveries',async t=>{
  const timers=new Map()
  let reduced=false,id=0
  global.document={hidden:false}
  global.window={
    matchMedia:()=>({matches:reduced}),
    requestAnimationFrame(){},
    setTimeout(fn,ms){assert.equal(ms,200);timers.set(++id,fn);return id},
    clearTimeout(id){timers.delete(id)}
  }
  t.after(()=>{delete global.window;delete global.document})
  const {update,ready,clip,meter}=mount(t)
  const scene=await ready(),ticks=[]
  scene.idle=s=>ticks.push(s)
  assert.equal(timers.size,0)
  const step=()=>{
    assert.equal(timers.size,1)
    const timer=timers.get(id)
    timers.delete(id)
    act(()=>timer())
  }
  update({game:clip.next,clip:undefined,t:0})
  const score=scene.score
  step()
  assert.equal(ticks.length,1)
  assert.equal(scene.progress,1)
  assert.equal(scene.score,score)
  global.document.hidden=true
  step()
  assert.equal(ticks.length,1)
  global.document.hidden=false
  update({paused:true})
  assert.equal(timers.size,0)
  reduced=true
  update({paused:false})
  assert.equal(timers.size,0)
  reduced=false
  update({camera:'Side'})
  step()
  assert.equal(ticks.length,2)
  update({clip})
  assert.equal(timers.size,0)
  update({clip:undefined})
  scene.idle=()=>{throw Error('lost graphics context')}
  step()
  assert.equal(meter.source,'Fallback')
  assert.equal(timers.size,0)
  assert.equal(scene.disposals,1)
})

test('the stadium score follows the TV total when seeking or replaying an extra',async t=>{
  const {update,ready,clip,view}=mount(t)
  const scene=await ready()
  function check(runs,wickets,balls){
    assert.deepEqual(scene.score,[short(clip.frame.teamName),runs,wickets,balls])
    const total=view.root.findByProps({className:'qc-total'})
    assert.equal(total.findByType('strong').children.join(''),runs+'/'+wickets)
    assert.equal(total.findByType('small').children.join(''),'0.'+balls+' ov')
  }
  check(6,0,1)
  update({t:.88,paused:true})
  check(0,0,0)
  update({t:.89})
  check(6,0,1)
  update({clip:{...clip,next:undefined,e:{...clip.e,outcome:'WD',runs:1,score:1}}})
  check(1,0,0)
  update({t:.2})
  check(0,0,0)
})

test('the tracker brakes and turns at the crease on the same frame as the 3D runners',t=>{
  const {clip,update,view}=mount(t)
  const two={...clip,e:{...clip.e,runs:2,outcome:'2'}}
  for(const phase of [.46,.5,.54,.46]){
    const time=contact+(finish-contact)*(.095+phase/1.12)
    update({camera:'Field',clip:two,t:time})
    const runners=view.root.findAllByProps({fill:'#629cff'})
    const position=18*crossed(betweenWickets(sprintProgress(time),2).distance)-9
    assert.equal(runners.length,2)
    assert.ok(Math.abs(runners[0].props.cy-position)<1e-6)
    assert.ok(Math.abs(runners[1].props.cy+position)<1e-6)
  }
})

test('switching to Field during startup cancels the stale renderer and ignores its events',async t=>{
  const {update,ready,tracker,meter,canvases}=mount(t)
  update({camera:'Field'})
  await act(async()=>{await import('@/components/match/MatchEngine3D')})
  assert.equal(scenes.length,0)
  assert.equal(meter.source,'Field')
  tracker()
  update({camera:'Player'})
  const scene=await ready()
  assert.equal(scene.canvas,canvases[1])
  assert.equal(scene.progress,.99)
  update({t:1})
  assert.equal(meter.read().frames,1)
  scene.canvas.width=640
  update({t:.98})
  assert.equal(meter.read().frames,0)
  assert.equal(scene.interval,0)
  update({camera:'Field'})
  act(()=>{scene.fallback();scene.canvas.dispatchEvent(new Event('webglcontextlost'))})
  tracker()
  assert.equal(meter.source,'Field')
  assert.equal(scene.disposals,1)
})

test('context recovery keeps the tracker visible while the replacement renderer loads',async t=>{
  const {ready,tracker,meter,clip}=mount(t)
  const scene=await ready()
  const loss=new Event('webglcontextlost',{cancelable:true})
  act(()=>{scene.canvas.dispatchEvent(loss)})
  assert.equal(loss.defaultPrevented,true)
  assert.equal(scene.disposals,1)
  tracker()
  act(()=>{scene.canvas.dispatchEvent(new Event('webglcontextrestored'))})
  assert.equal(meter.source,'Loading')
  tracker()
  const restored=await ready()
  assert.notEqual(restored.canvas,scene.canvas)
  assert.equal(restored.event,clip.e)
  assert.equal(restored.progress,.99)
  assert.deepEqual(restored.score,[short(clip.frame.teamName),6,0,1])
  assert.equal(meter.comparison().fallbacks,1)
})

test('a quality change in the broadcast starts a new sample and retains the earlier mode',async t=>{
  const {ready,update,meter}=mount(t)
  await ready()
  update({t:1})
  update({paused:true,quality:'Full'})
  await ready()
  update({paused:false,t:.1})
  update({t:.2})
  assert.deepEqual(meter.comparison().rows.map(r=>[r.quality,r.frames]),[['Auto',1],['Full',1]])
})

test('a failed draw still allows manual retry if the damaged renderer also throws on disposal',async t=>{
  const {ready,update,tracker,retry,meter}=mount(t)
  const scene=await ready()
  scene.draw=()=>{throw Error('render failed')}
  scene.dispose=()=>{scene.disposals++;throw Error('device unavailable')}
  update({t:1})
  tracker()
  assert.equal(scene.disposals,1)
  assert.equal(meter.source,'Fallback')
  retry()
  tracker()
  const restored=await ready()
  assert.equal(restored.progress,1)
  assert.equal(scene.disposals,1)
})
