const test=require('node:test')
const assert=require('node:assert/strict')
const {Vector3:V}=require('@babylonjs/core/Maths/math.vector')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {battingPose}=require('../src/components/match/batting')
const {advance,current,showcase}=require('../src/game/engine')
const {actionTimes,contact,finish,playback}=require('../src/game/flight')

const [yorker,drive,single,,short,six]=current(advance(showcase(),'innings')).events
const at=(e,seconds)=>{
  const {hit,total}=actionTimes(e)
  return playback(e,(hit+seconds)/total)
}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)

test('the player sets guard, taps the surface and steps according to the bounce',()=>{
  const guard=shirt=>battingPose(yorker,0,shirt,0)
  assert.notEqual(guard(8).width,guard(9).width)
  assert.notEqual(guard(8).turn,guard(9).turn)
  const toe=(time,shirt)=>{
    const stance=battingPose(yorker,time,shirt,0), {dir,hands}=stance.bat(.893-stance.dip)
    return hands.y+.78*dir.y
  }
  near(toe(.0745,8),.024)
  near(toe(.1745,9),.024)
  assert.ok(toe(.1745,8)>.1)
  const stance=e=>battingPose(e,contact,8,0)
  const low=stance(yorker),high=stance(short)
  assert.ok(low.front===1&&low.rear===0&&low.hipZ>0)
  assert.ok(high.front===0&&high.rear===1&&high.hipZ<0)
  assert.ok(low.dip>high.dip&&low.lean>high.lean)
  assert.equal(stance({...short,spin:true,speed_kmh:63,surface:'damp'}).front,1)
  assert.equal(stance({...short,outcome:'WD'}).rear,0)
})

test('the swing takes the same time before a single and a three, then checks on a dot',()=>{
  const three={...single,outcome:'3',runs:3}
  const dot={...single,outcome:'0',runs:0}
  const pose=(e,s)=>battingPose(e,at(e,s),23,0)
  for(const s of [-.1,-.02,0,.04,.1,.2]){
    const one=pose(single,s),long=pose(three,s)
    near(one.follow,long.follow)
    near(one.turn,long.turn)
    near(V.Distance(one.bat(.81).dir,long.bat(.81).dir),0)
  }
  assert.ok(pose(dot,.15).follow<.2)
  assert.ok(pose(single,.15).follow>.6)
  assert.equal(pose(six,.26).follow,1)
})

test('rendered strokes meet the ball and keep the helmet, ankles and hands clear on replay',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  const actor=tv.batsman
  for(const e of [yorker,drive,short,{...six,delivery_type:'Short'},{...six,delivery_type:'Yorker',landing:drive.landing}]){
    tv.draw(e,contact)
    const blade=actor.blade
    const ball=V.TransformCoordinates(tv.ball.position,blade.getWorldMatrix().clone().invert())
    assert.ok(Math.abs(ball.x)<.058&&Math.abs(ball.z)<.031&&Math.abs(ball.y)<.291,e.delivery_type)
    const impact=actor.joints.map(j=>j.grip.asArray())
    for(const s of [-.16,-.06,.02,.09,.18,.26,.3]){
      tv.draw(e,at(e,s))
      const inverse=blade.getWorldMatrix().clone().invert()
      const head=V.TransformCoordinates(actor.portrait.mesh.getAbsolutePosition(),inverse)
      const gap=V.Distance(head,new V(0,Math.max(-.61,Math.min(.29,head.y)),0))
      assert.ok(gap>.20,e.delivery_type+' head gap '+gap)
      assert.ok(V.TransformCoordinates(new V(0,.29,0),blade.getWorldMatrix()).y>.019)
      for(const {shoulder,bend,grip} of actor.joints){
        near(V.Distance(shoulder,bend),.35)
        near(V.Distance(bend,grip),.35)
      }
    }
    tv.draw(e,contact)
    assert.deepEqual(actor.joints.map(j=>j.grip.asArray()),impact)
  }
  // Starting to run must not snap the extended front foot back to its
  // resting position when the run blend first becomes non-zero.
  const start=contact+(finish-contact)*.095
  tv.draw(single,start-.000001)
  const ankles=actor.joints.map(j=>j.ankle.clone())
  tv.draw(single,start+.000001)
  actor.joints.forEach((j,i)=>assert.ok(V.Distance(ankles[i],j.ankle)<.001))
})
