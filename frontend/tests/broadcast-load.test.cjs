const test=require('node:test')
const assert=require('node:assert/strict')
const {register}=require('node:module')
const {EventEmitter,once}=require('node:events')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {matchPortrait,portraitSkin}=require('../src/components/match/portrait')
const {skinTone}=require('../src/components/match/athlete')

// Keep Babylon's texture, scene and material lifecycle intact. Delay only the
// image callbacks and model its "ready" checkerboard after a failed download.
function delayedImages(engine){
  const requests=[]
  const load=engine.createTexture.bind(engine)
  engine.createTexture=(url,mip,invert,scene,sampling,loaded,error)=>{
    const texture=load(url,mip,invert,scene,sampling)
    texture.isReady=false
    scene.addPendingData(texture)
    requests.push({url,finish(failed=false){
      scene.removePendingData(texture)
      if(failed)error('Image blocked')
      texture.isReady=true
      loaded()
    }})
    return texture
  }
  return requests
}

test('shared faces use skin colour until a real map arrives and retry once per scene',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const requests=delayedImages(engine)
  const scene=new Scene(engine)
  const face=()=>matchPortrait(scene,2,true,'Full').mesh.material
  const first=face(),second=face(),retired=face()
  const plain=m=>{
    assert.equal(m.diffuseTexture,null)
    assert.equal(m.bumpTexture,null)
    assert.equal(m.diffuseColor.toHexString().toLowerCase(),portraitSkin(2).toLowerCase())
  }
  plain(first)
  retired.dispose()
  assert.equal(requests.length,2)
  for(const r of requests.slice())r.finish(true)
  assert.equal(requests.length,4)
  plain(second)
  for(const r of requests.slice(2)){
    assert.match(r.url,/\?retry=1$/)
    r.finish(r.url.includes('normal'))
  }
  assert.equal(requests.length,4)
  assert.match(first.diffuseTexture.name,/portrait-2-hd\.webp\?retry=1$/)
  assert.equal(first.diffuseTexture,second.diffuseTexture)
  assert.equal(first.bumpTexture,null)
  assert.equal(face().diffuseTexture,first.diffuseTexture)
  assert.equal(requests.length,4)
  plain(retired)
  const fitted=matchPortrait(scene,2,true,'Compact',true).mesh.material
  requests.at(-1).finish(true)
  requests.at(-1).finish(true)
  assert.equal(requests.length,6)
  assert.equal(fitted.diffuseTexture,null)
  assert.equal(fitted.diffuseColor.toHexString().toLowerCase(),skinTone(2,true).toLowerCase())
})

test('the opening render waits for stadium and face maps and paints after failures settle',{timeout:10000},async t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  // NullEngine skips both canvas uploads and the synchronous raw lamp
  // upload. Only network image callbacks below should hold readiness.
  engine.updateDynamicTexture=texture=>{texture.isReady=true}
  const raw=engine.createRawTexture.bind(engine)
  engine.createRawTexture=(pixels,...options)=>{
    assert.ok(pixels?.byteLength)
    return Object.assign(raw(pixels,...options),{isReady:true})
  }
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const requests=delayedImages(engine)
  const cast={striker:'One',partner:'Two',bowler:'Three',keeper:'Four',women:new Set(['One'])}
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine,false,'Compact',cast)
  t.after(()=>tv.dispose())
  let paints=0,ready=false
  tv.scene.onAfterRenderObservable.add(()=>paints++)
  const done=tv.ready.then(()=>{ready=true})
  const stadium=requests.find(r=>r.url==='/arena/stadium.webp')
  assert.ok(stadium)
  assert.ok(requests.some(r=>r.url.includes('/face-f')))
  const portraits=requests.filter(r=>r.url.includes('/portrait-'))
  assert.ok(portraits.length)
  for(const r of requests.slice())if(r!==stadium)r.finish(portraits.includes(r))
  const retries=requests.filter(r=>r.url.includes('?retry='))
  assert.equal(retries.length,portraits.length)
  for(const r of retries)r.finish(true)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(ready,false)
  assert.equal(paints,0)
  stadium.finish()
  await done
  assert.ok(paints>0)
  assert.equal(tv.bowler.portrait.mesh.material.diffuseTexture,null)
  assert.ok(tv.batsman.portrait.mesh.material.diffuseTexture.isReady())
})

global.React=require('react')
const {create,act}=require('react-test-renderer')
const {Telecast,short}=require('../src/components/arena/Telecast')
const {FrameMeter}=require('../src/components/arena/Picture')
const {createGame,quickSetup,bowl,current,advance,startChase,requiredRate,showcase}=require('../src/game/engine')

// Hold the dynamically imported renderer's first draw independently of the
// module download, just as a loaded scene waits for its last asset.
register('data:text/javascript,'+encodeURIComponent(`
  export function resolve(id,context,next){
    if(id!=='@/components/match/MatchEngine3D')return next(id,context)
    return {shortCircuit:true,url:"data:text/javascript,export const CricketEngine=globalThis.SlowEngine"}
  }
`))
// A second import can resolve before the component's own import callback.
// Wait for its constructor, keeping readiness under the test's control.
const scenes=new EventEmitter()
const nextScene=()=>once(scenes,'created',{signal:AbortSignal.timeout(10000)})
global.SlowEngine=class {
  constructor(){
    this.ready=new Promise(resolve=>{this.finish=resolve})
    scenes.emit('created',this)
  }
  lineup(){}
  setPitch(){}
  setScore(...score){this.score=score}
  draw(){this.painted=true}
  dispose(){this.disposed=true}
}

test('automatic replays keep the posted score on both screens and the original batter figures',async t=>{
  const opening=createGame(quickSetup(),'action',2232)
  const game=bowl(opening)
  const frame=current(opening),e=current(game).events[0]
  assert.equal(e.outcome,'6')
  const clip={e,frame,duration:7200,alternate:true}
  const props={game,camera:'TV',quality:'Auto',paused:true,meter:new FrameMeter(),clip}
  let view
  const render=time=>React.createElement(Telecast,{...props,t:time})
  const created=nextScene()
  act(()=>{view=create(render(0),{createNodeMock:el=>el.type==='canvas'?new EventTarget():null})})
  t.after(()=>act(()=>view.unmount()))
  const [renderer]=await created
  await act(async()=>{renderer.finish()})
  for(const time of [0,.51,.99,.14]){
    act(()=>view.update(render(time)))
    assert.deepEqual(renderer.score,[short(frame.teamName),6,0,1])
    const total=view.root.findByProps({className:'qc-total'})
    assert.equal(total.findByType('strong').children.join(''),'6/0')
    assert.equal(total.findByType('small').children.join(''),'0.1 ov')
    assert.equal(view.root.findByProps({className:'qc-striker'}).findByType('b').children.join(''),e.batter+' 6 (1)')
    assert.equal(view.root.findByProps({className:'qc-equation'}).children.join(''),'Ball 0.1')
  }
})

test('cricket labels distinguish over, interval, chase and winning delivery',t=>{
  const game=createGame(quickSetup(),'labels',421)
  const interval=advance(game,'innings'),chase=advance(startChase(interval),'over')
  const props={camera:'TV',quality:'Auto',paused:true,meter:new FrameMeter(),t:1}
  let view
  const render=(game,clip)=>React.createElement(Telecast,{...props,game,clip})
  act(()=>{view=create(render(interval))})
  t.after(()=>act(()=>view.unmount()))
  const label=className=>view.root.findByProps({className}).children.join('')
  assert.equal(label('qc-equation'),'Target '+(current(interval).score+1))
  act(()=>view.update(render(chase)))
  const card=view.root.findByProps({className:'qc-introduction'})
  assert.equal(card.findByType('small').children.join(''),'Over 1 · '+current(chase).score+' runs')
  assert.equal(card.findByType('strong').children.join(''),current(chase).events.at(-1).bowler)
  assert.ok(card.findByType('span').children.join('').includes('Required '+requiredRate(chase).toFixed(2)+'/ov'))
  const penultimate=Array.from({length:5}).reduce(g=>bowl(g),showcase())
  const won=bowl(penultimate)
  const final={e:current(won).events.at(-1),frame:current(penultimate),next:won,duration:7200}
  act(()=>view.update(render(penultimate,final)))
  assert.equal(label('qc-equation'),'Result')
  act(()=>view.update(render(won)))
  assert.equal(label('qc-kicker'),'Result')
  assert.equal(short('Harbour Blues'),'HBL')
  assert.equal(short('Sun Kings'),'SKG')
  assert.equal(short('City Champions XI'),'CCX')
  assert.equal(short('Mumbai Indians (WPL)'),'MI-W')
})

for(const stalled of [false,true]){
  test(stalled?'a stalled scene releases play on the tracker and ignores late completion':
    'Play unlocks only after the stadium frame is drawn',async t=>{
    let expire,view,renderer
    const timer=global.setTimeout
    t.mock.method(global,'setTimeout',(fn,delay,...args)=>{
      if(delay===20000){expire=fn;return}
      return timer(fn,delay,...args)
    })
    const events=[]
    const meter=new FrameMeter()
    const props={game:showcase(),camera:'TV',quality:'Auto',t:0,paused:true,meter,
      onReady:value=>events.push([value,!!renderer?.painted])}
    const created=nextScene()
    act(()=>{view=create(React.createElement(Telecast,props),{
      createNodeMock:el=>el.type==='canvas'?new EventTarget():null,
    })})
    t.after(()=>act(()=>view.unmount()))
    ;[renderer]=await created
    assert.equal(meter.source,'Loading')
    const still=view.root.findByProps({'aria-label':'Loading 3D broadcast'})
    assert.match(still.props.style.backgroundImage,/stadium\.webp/)
    assert.deepEqual(events,[[false,false]])
    if(stalled){
      act(()=>expire())
      assert.ok(renderer.disposed)
      assert.ok(view.root.findByProps({'aria-label':'Overhead shot tracker'}))
    }
    await act(async()=>{renderer.finish()})
    assert.equal(meter.source,stalled?'Fallback':'3D')
    assert.deepEqual(events,[[false,false],[true,!stalled]])
  })
}
