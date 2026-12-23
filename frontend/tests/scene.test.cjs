const test=require('node:test')
const assert=require('node:assert/strict')
const { NullEngine }=require('@babylonjs/core/Engines/nullEngine')
const { CricketEngine }=require('../src/components/match/MatchEngine3D')
const { stands }=require('../src/components/match/stands')
const { createGame, quickSetup, advance, current, showcase, startChase }=require('../src/game/engine')
const { release, contact }=require('../src/game/flight')
const { Vector3 }=require('@babylonjs/core/Maths/math.vector')

test('the two stadium screens face the pitch and repaint one shared texture only on score changes',t=>{
  const {Scene}=require('@babylonjs/core/scene')
  const {scoreboard}=require('../src/components/match/scoreboard')
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const labels=[]
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    fillRect(){},fillText(text){labels.push(text)},measureText(){return {width:150}}
  })})
  const scene=new Scene(engine)
  const show=scoreboard(scene,false)
  const [a,b]=scene.meshes
  assert.equal(a.material,b.material)
  for(const panel of [a,b]){
    const normal=Vector3.TransformNormal(Vector3.FromArray(panel.getVerticesData('normal')),panel.computeWorldMatrix(true))
    assert.ok(Vector3.Dot(normal,panel.position)<-73)
  }
  let uploads=0
  a.material.emissiveTexture.update=()=>uploads++
  show('BLUES',149,9,119)
  show('BLUES',149,9,119)
  assert.equal(uploads,1)
  assert.deepEqual(labels,['QUICKCRIC','BLUES','149/9','OVERS','19.5'])
  show('BLUES',149,10,120)
  assert.deepEqual(labels.slice(-3),['149/10','OVERS','20.0'])
  show('BLUES',149,9,119)
  show('KINGS',149,9,119)
  assert.equal(uploads,4)
  assert.deepEqual(labels.slice(-4),['KINGS','149/9','OVERS','19.5'])
})

test('Babylon staging, cameras and animated joints remain finite through a delivery',()=>{
  global.window={devicePixelRatio:1,addEventListener(){}, removeEventListener(){}}
  global.ResizeObserver=class { observe(){} disconnect(){} }
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}})})
  const scene=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  const ring=scene.scene.getMeshByName('inner ring')
  const turf=scene.scene.getMeshByName('outfield').position.y
  const points=ring.getVerticesData('position')
  for(let i=0;i<points.length;i+=3){
    assert.ok(points[i+1]>turf&&points[i+1]<0)
    assert.ok(Math.abs(Math.hypot(points[i],points[i+2])-27)<.07)
  }
  assert.ok(ring.getTotalIndices()<600)
  const balls=current(advance(createGame(quickSetup(),'tv',575),'innings')).events
  for(const outcome of ['4','6','W','1']){
    const ev=balls.find(e=>e.outcome===outcome)??{...balls[0],outcome}
    for(const t of [0,.16,.29,.39,.46,.59,.83,1]){
      scene.draw(ev,t,outcome==='W',true)
      assert.ok(scene.scene.meshes.every(mesh=>Array.from(mesh.getWorldMatrix().m).every(Number.isFinite)))
      assert.ok(scene.camera.position.asArray().every(Number.isFinite))
    }
  }
  assert.equal(scene.players.length,10)
  assert.ok(scene.umpire.node.isEnabled())
  for (const mat of scene.scene.materials) {
    if (mat.emissiveTexture) assert.equal(mat.emissiveColor.toLuminance(),0)
  }
  const two={...balls[0],runs:2,outcome:'2',is_wicket:false,wicket_type:undefined}
  scene.draw(two,.69)
  assert.ok(scene.batsman.node.position.z < -8)
  scene.draw(two,.9)
  assert.ok(scene.batsman.node.position.z > 8)
  const pilot=current(advance(showcase(),'innings')).events
  for(const e of pilot){
    scene.draw(e,release,'stumps')
    assert.ok(scene.bowler.node.position.add(scene.bowler.bowlingHand).subtract(scene.ball.position).length()<.001)
    if(e.is_wicket)continue
    scene.draw(e,contact,'aerial')
    const blade=scene.batsman.blade
    const local=Vector3.TransformCoordinates(scene.ball.position,blade.computeWorldMatrix(true).clone().invert())
    assert.ok(Math.abs(local.x)<.001&&Math.abs(local.z+.064)<.001&&Math.abs(local.y)<.26,e.cue)
  }
  const crowd=stands(scene.scene,'#004BA0','#FFCB05',true)
  crowd(pilot[5],.15)
  const heads=scene.scene.getMeshByName('fans-head')
  assert.equal(heads.thinInstanceCount,1296)
  assert.equal(scene.scene.getMeshByName('fans-arms').thinInstanceCount,2592)
  const buffer=heads._thinInstanceDataStorage.matrixData
  const before=buffer.slice()
  crowd(pilot[5],.95)
  assert.ok(buffer.every(Number.isFinite))
  const changes=Array.from({length:1296},(_,i)=>buffer[i*16+13]-before[i*16+13])
  assert.ok(new Set(changes).size>500)
  assert.ok(changes.some(y=>y>.3)&&changes.some(y=>y<0))
  scene.dispose()
})

test('replaying two mixed-team innings reuses Babylon resources after warming each cast',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  let disconnected=false
  global.ResizeObserver=class {observe(){} disconnect(){disconnected=true}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine,false,'Compact')
  t.after(()=>{if(!tv.scene.isDisposed)tv.dispose()})
  const setup=quickSetup('MI','CSK','T20')
  const women=new Set()
  for(const [side,players] of [['A',setup.team_a],['B',setup.team_b]]){
    players.forEach((p,i)=>{
      const name='Player '+side+i
      players[i]={...p,name}
      if(i%2===0)women.add(name)
    })
  }
  const interval=advance(createGame(setup,'scene-reuse',9821),'innings')
  const match=advance(startChase(interval),'innings')
  const resources=()=>['meshes','materials','textures','transformNodes','geometries']
    .map(key=>[key,tv.scene[key].length])
  const checkpoint=[]
  for(let pass=0;pass<2;pass++){
    let index=0
    for(const frame of match.innings){
      for(const e of frame.events){
        tv.lineup({striker:e.batter,partner:e.non_striker,bowler:e.bowler,
          keeper:frame.side==='A'?'Keeper One':'Keeper Two',women})
        tv.setPitch(setup.pitch,(frame.target?match.innings[0].balls:0)+6*e.over+e.ball-1)
        tv.setScore(frame.side,e.score,e.wickets,6*e.over+e.ball-1)
        tv.draw(e,index%2?release:contact,'player',e.over<6)
        assert.ok(tv.ball.position.asArray().every(Number.isFinite))
        index++
      }
    }
    assert.ok(index>120)
    checkpoint.push(resources())
  }
  assert.deepEqual(checkpoint[1],checkpoint[0])
  tv.dispose()
  assert.ok(disconnected&&tv.scene.isDisposed)
  assert.equal(engine.scenes.length,0)
})

test('a resize failure disposes the scene once and ignores callbacks after teardown',()=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  let resize,disconnects=0,failures=0
  global.ResizeObserver=class {
    constructor(fn){resize=fn}
    observe(){}
    disconnect(){disconnects++}
  }
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine,false,'Compact',undefined,()=>{failures++})
  engine.resize=()=>{throw Error('context unavailable')}
  resize()
  assert.equal(tv.scene.isDisposed,true)
  resize()
  tv.dispose()
  assert.equal(disconnects,1)
  assert.equal(failures,1)
})

test('a failed scene setup leaves no registered engine or observer before retry',()=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  let disconnects=0
  global.ResizeObserver=class {
    observe(){throw Error('canvas detached')}
    disconnect(){disconnects++}
  }
  const engine=new NullEngine({renderWidth:640,renderHeight:360,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  assert.throws(()=>new CricketEngine({},'#004BA0','#FFCB05',true,engine,false,'Compact'), /canvas detached/)
  assert.equal(disconnects,1)
  assert.equal(engine.scenes.length,0)
  assert.equal(engine.isDisposed,true)
})

test('a failed resize still hands off to the field when both scene and engine teardown throw',()=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  let resize,disconnects=0,failures=0
  global.ResizeObserver=class {
    constructor(fn){resize=fn}
    observe(){}
    disconnect(){disconnects++}
  }
  const engine=new NullEngine({renderWidth:640,renderHeight:360,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine,false,'Compact',undefined,()=>{failures++})
  const disposeScene=tv.scene.dispose.bind(tv.scene),disposeEngine=engine.dispose.bind(engine)
  tv.scene.dispose=()=>{disposeScene();throw Error('scene cleanup failed')}
  engine.dispose=()=>{disposeEngine();throw Error('engine cleanup failed')}
  engine.resize=()=>{throw Error('resize failed')}
  resize()
  resize()
  tv.dispose()
  assert.equal(failures,1)
  assert.equal(disconnects,1)
  assert.equal(engine.isDisposed,true)
})
