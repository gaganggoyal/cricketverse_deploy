const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Vector3:V}=require('@babylonjs/core/Maths/math.vector')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {direct}=require('../src/components/match/director')
const {fieldingPlan}=require('../src/components/match/fielding')
const {advance,current,showcase}=require('../src/game/engine')
const {actionTimes,contact,deliveryPhysics,keeperStation,playback,release,trajectory}=require('../src/game/flight')
const {keeperDepth,keeperRead,keeperStart,keeperTake}=require('../src/game/keeper')

const [dot,,single,,square,saved]=current(advance(showcase('saved'),'innings')).events
const spin={...dot,spin:true,speed_kmh:85,delivery_type:'Leg break'}
const quick={...dot,spin:false,speed_kmh:146}
const at=(e,elapsed)=>playback(e,(actionTimes(e).hit+elapsed)/actionTimes(e).total)
const world=mesh=>V.TransformCoordinates(V.Zero(),mesh.computeWorldMatrix(true))
const palms=player=>V.Center(...player.handsOnBall.map(world))
const near=(a,b)=>assert.ok(V.Distance(a,b)<.001,`${a} is not near ${b}`)

function scene(t){
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=()=>({getContext:()=>({clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}})})
  const game=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>game.dispose())
  return game
}

test('keeper stands up to spin and inside the ring to pace, including older deliveries',()=>{
  const medium={...quick,speed_kmh:118}
  assert.ok(keeperDepth(quick)-10.06>=15)
  assert.ok(keeperDepth(spin)-10.06<1.5)
  assert.ok(keeperDepth(quick)>keeperDepth(medium)&&keeperDepth(medium)>keeperDepth(spin))
  assert.equal(keeperDepth({...spin,spin:undefined}),keeperDepth(spin))
  assert.ok(Math.hypot(keeperStart,keeperDepth({...quick,speed_kmh:164}))<26)
  for(const e of [quick,spin,medium,single,square,saved]){
    const receive=fieldingPlan(e,false)?.(release).keeper
    if(receive)assert.equal(receive.z,keeperDepth(e))
    assert.deepEqual(keeperStation(e,release),[keeperStart,0,keeperDepth(e)])
  }
})

test('keeper rises even on dot balls and adjusts glove height to the bounce on a take',t=>{
  const game=scene(t),{keeper}=game
  for(const base of [quick,spin]){
    game.draw(base,release)
    const ready=palms(keeper),hip=keeper.joints[0].hip.y
    game.draw(base,at(base,.4))
    const risen=palms(keeper)
    assert.ok(keeper.joints[0].hip.y>hip+.2)
    assert.ok(risen.y>ready.y+.3)
    assert.ok(risen.x>ready.x+.15)
    game.draw(base,release)
    near(ready,palms(keeper))
  }
  const height=delivery_type=>{
    const e={...quick,outcome:'WD',runs:1,delivery_type}
    const {travel}=keeperTake(e,0,deliveryPhysics(e).height)
    game.draw(e,at(e,travel))
    near(game.ball.position,palms(keeper))
    return game.ball.position.y
  }
  assert.ok(height('Short')>height('Yorker')+.5)
})

test('keeper shifts weight onto a planted boot and cups wides and no balls at the actual depth',t=>{
  const game=scene(t),{keeper}=game
  for(const base of [quick,spin])for(const outcome of ['WD','NB']){
    const e={...base,outcome,runs:1}
    const {travel}=keeperTake(e,0,deliveryPhysics(e).height)
    const trail=keeper.feet[outcome==='WD'?0:1],lead=keeper.feet[outcome==='WD'?1:0]
    game.draw(e,release)
    const start=world(trail),crouch=keeper.joints[0].hip.y
    game.draw(e,at(e,-.12))
    near(start,world(trail))
    assert.ok(world(lead).y>start.y+.04)
    const later=at(e,travel+.6)
    game.draw(e,later)
    const end=game.ball.position.clone()
    assert.ok(keeper.joints[0].hip.y>crouch+.2)
    for(const delay of [0,.08,.6,0]){
      const pose=at(e,travel+delay)
      game.draw(e,pose)
      near(game.ball.position,palms(keeper))
      near(game.ball.position,V.FromArray(trajectory(e,pose)))
      near(keeper.node.position,V.FromArray(keeperStation(e,pose)))
      if(delay===0)assert.ok(V.Distance(end,game.ball.position)>.12)
      const camera=direct(e,pose,false,trajectory(e,pose),[0,0,0],false)
      assert.equal(camera.name,'keeper')
      assert.ok(Math.abs(camera.focus[2]-keeper.node.position.z)<1.5)
    }
    game.draw(e,at(e,travel+1.54))
    near(game.ball.position,palms(keeper))
    assert.ok(game.ball.position.y<end.y-.1)
    game.draw(e,contact)
    assert.ok(game.ball.position.z<keeper.node.position.z-2)
    assert.equal(keeper.node.position.x,keeperRead(e,0).x)
  }
})

test('keeper runs in at a bounded speed, braces for the throw and gives with both gloves after the take',t=>{
  const game=scene(t)
  for(const e of [single,square,saved,{...single,spin:true,speed_kmh:82}]){
    const plan=fieldingPlan(e,false)
    const {arrival}=plan(contact)
    let previous=plan(contact).keeper
    let running=false
    for(let i=1;i<=arrival*60;i++){
      const current=plan(at(e,i/60)).keeper
      const speed=Math.hypot(current.x-previous.x,current.z-previous.z)*60
      assert.ok(speed<7.1)
      if(current.run>.8)running=true
      previous=current
    }
    if(!e.spin)assert.ok(running)
    const draw=delay=>{
      const t=at(e,arrival+delay),{keeper,ball}=plan(t)
      game.draw(e,t)
      near(game.keeper.node.position,new V(keeper.x,0,keeper.z))
      near(game.ball.position,V.FromArray(ball))
      near(game.ball.position,palms(game.keeper))
      return game.ball.position.clone()
    }
    const take=draw(0),settled=draw(.58)
    assert.ok(V.Distance(take,settled)>.14)
    near(take,draw(0))
    near(settled,draw(.58))
    if(e===square)assert.ok(V.Distance(draw(1.48),settled)>.15)
  }
})
