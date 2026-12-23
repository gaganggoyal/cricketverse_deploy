const test=require('node:test')
const assert=require('node:assert/strict')
const {Vector3:V}=require('@babylonjs/core/Maths/math.vector')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {bowlingRun, bowlingPose}=require('../src/components/match/bowling')
const {runningPose}=require('../src/components/match/athlete')
const {advance,current,showcase}=require('../src/game/engine')
const {actionTimes,playback,release}=require('../src/game/flight')

const opening=current(advance(showcase('win'),'innings')).events[0]
const pace={...opening,cue:undefined,speed_kmh:144}
const spin={...pace,spin:true,speed_kmh:87,delivery_type:'Leg break'}
const at=(e,s)=>{
  const {approach,total}=actionTimes(e)
  return playback(e,(approach+s)/total)
}

test('pace builds speed towards the gather, passing the umpire wide on both run-up lengths',()=>{
  for(const e of [opening,pace,spin]){
    const {approach}=actionTimes(e)
    const point=s=>bowlingRun(e,at(e,s))
    const speed=s=>(point(s+.01).z-point(s).z)*100
    const length=-8.4-point(-approach).z
    assert.ok(length>(e.spin?4.7:e.cue?18:12))
    assert.ok(speed(-.68)>speed(-approach)*1.5)
    assert.ok(speed(-.68)>speed(-.09))
    assert.ok(Math.abs(speed(-.09)-speed(0))<.03)
    for(let i=0;i<=180;i++){
      const {x,z}=bowlingRun(e,i/180*release)
      assert.ok(Math.hypot(x-.16,z+11.55)>1.6,'too close to the umpire')
    }
    const {metres,running}=point(-1.1)
    const action=bowlingPose(e,at(e,-1.1),runningPose(metres),running,0)
    assert.ok(action.lean>(e.spin?.14:.2))
    assert.deepEqual(bowlingRun(e,release),bowlingRun(pace,release))
    const end=point(2.7)
    assert.ok(end.x< -1.9&&end.running===0)
    assert.equal(end.yaw,0)
    assert.deepEqual(end,bowlingRun(e,1))
  }
})

test('the front arm pulls to the hip, then three recovery strides take the pacer off the strip',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  const draw=s=>{
    tv.draw(pace,s===0?release:at(pace,s),'player')
    return tv.bowler
  }
  assert.ok(draw(-.19).joints[0].grip.y>1.95)
  const [left]=draw(0).joints
  assert.ok(left.grip.x<-.29&&left.grip.y<1.04)
  assert.ok(V.Distance(left.hip,left.ankle)>.92,'brace the front leg')
  const position=tv.bowler.node.position.clone()
  for(const [s,leg] of [[.16,1],[.47,0],[.82,1]]){
    const {joints,node}=draw(s)
    assert.ok(joints[leg].ankle.y<.14&&joints[1-leg].ankle.y>.36)
    assert.ok(node.position.z>position.z+.8)
    assert.ok(node.position.x<position.x)
    position.copyFrom(node.position)
  }
  const stop=draw(1.85).node.position.clone()
  assert.ok(stop.x< -2.4&&stop.z> -3.5)
  assert.ok(tv.bowler.joints.every(j=>j.ankle.y<.14))
  assert.ok(V.Distance(draw(0).joints[0].grip,left.grip)<1e-6)
  assert.equal(tv.bowler.node.rotation.y,0)
  assert.ok(V.Distance(draw(1.85).node.position,stop)<1e-6)
})
