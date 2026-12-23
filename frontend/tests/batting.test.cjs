const test=require('node:test')
const assert=require('node:assert/strict')
const {Vector3:V,Quaternion}=require('@babylonjs/core/Maths/math.vector')
const {Ray}=require('@babylonjs/core/Culling/ray')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {battingPose}=require('../src/components/match/batting')
const {advance,current,showcase}=require('../src/game/engine')
const {actionTimes,contact,finish,playback}=require('../src/game/flight')

const [yorker,drive,single,bowled,short,six]=current(advance(showcase(),'innings')).events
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

test('the block, drive and loft separate at pickup, contact and follow-through from the same guard',()=>{
  for(const shirt of [8,9,23,42]){
    const strokes=s=>[yorker,drive,six].map(e=>{
      const stance=battingPose(e,s===undefined?0:at(e,s),shirt,0)
      const {hands,dir}=stance.bat(.893-stance.dip)
      return {...stance,hands,dir,angle:Math.atan2(dir.z,-dir.y)}
    })
    const [guard,...others]=strokes()
    for(const other of others){
      near(V.Distance(guard.hands,other.hands),0)
      near(V.Distance(guard.dir,other.dir),0)
    }
    const [check,normal,high]=strokes(-.19)
    assert.ok(check.angle>normal.angle+.45&&normal.angle>high.angle+.15)
    const [block,stroke,loft]=strokes(0)
    assert.ok(block.angle<.12&&stroke.angle>block.angle+.15&&loft.angle>stroke.angle+.2)
    assert.ok(stroke.advance>block.advance+.05&&block.advance>loft.advance+.05)
    assert.ok(block.lean>stroke.lean+.12&&stroke.lean>loft.lean+.2)
    const [stop,through,over]=strokes(.26)
    assert.ok(stop.dir.y<-.85&&through.dir.y>.65&&over.dir.y>.9)
    assert.ok(stop.hands.y<1&&through.hands.y>1.2&&over.hands.y>through.hands.y+.1)
    assert.ok(through.dir.z>.4&&over.dir.z<0)
  }
})

test('the stride and shoulders follow the shot line smoothly through a straight drive',()=>{
  const strike=x=>battingPose({...drive,landing:{x,z:65}},contact,8,0)
  const cover=strike(59),straight=strike(-.22),on=strike(-59)
  assert.ok(cover.advance<straight.advance&&straight.advance<on.advance)
  assert.ok(cover.turn<straight.turn&&straight.turn<on.turn)
  near(straight.wrist,0)
  assert.ok(Math.abs(strike(.01).wrist-strike(-.01).wrist)<.001)
  assert.ok(Math.abs(strike(.01).turn-strike(-.01).turn)<.001)
})

test('a bowled striker finishes the stroke, lowers the bat and holds it still through the replay',()=>{
  for(const shirt of [8,9,23,42]){
    const pose=t=>battingPose(bowled,t,shirt,0)
    const bat=t=>pose(t).bat(.893-pose(t).dip)
    const resting=bat(.9)
    assert.ok(pose(.48).follow>0)
    assert.ok(pose(.88).lean>pose(.72).lean+.16)
    assert.ok(pose(.88).look>pose(.72).look+.19)
    assert.ok(resting.hands.y<bat(.66).hands.y-.09)
    for(const t of [.96,1,.89,.88]){
      near(V.Distance(bat(t).dir,resting.dir),0)
      near(V.Distance(bat(t).hands,resting.hands),0)
    }
    for(let i=480;i<=1000;i+=2){
      const {dir,hands}=bat(i/1000)
      const toe=hands.y+.78*dir.y-.052*Math.hypot(dir.x,dir.z)
      assert.ok(toe>=.02-1e-8)
    }
  }
})

function broadcast(t){
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  return tv
}

test('rendered strokes meet the ball and keep the helmet, ankles and hands clear on replay',t=>{
  const tv=broadcast(t)
  const actor=tv.batsman
  const cut={...short,landing:{x:25,z:-8}}
  const straight={...drive,landing:{x:-.22,z:70}}
  const onDrive={...drive,landing:{x:-59,z:33}}
  // A damp surface and a slow short ball can put contact down at 72 mm.
  const low=[yorker,drive,six].map(e=>({...e,delivery_type:'Short',spin:true,speed_kmh:64,surface:'damp'}))
  for(const e of [yorker,drive,six,straight,onDrive,short,cut,...low,{...six,delivery_type:'Short'},{...six,delivery_type:'Yorker',landing:drive.landing}]){
    tv.draw(e,contact,true)
    const blade=actor.blade
    const ball=V.TransformCoordinates(tv.ball.position,blade.getWorldMatrix().clone().invert())
    assert.ok(Math.abs(ball.x)<.001&&Math.abs(ball.y)<.26,e.delivery_type+' '+ball)
    const face=V.TransformNormal(new V(0,0,-1),blade.getWorldMatrix())
    // Measure against the actual bowed face. At the toe it tapers by 1–2 mm.
    const hit=new Ray(tv.ball.position,face.negate()).intersectsMesh(blade)
    const radius=tv.ball.getBoundingInfo().boundingBox.extendSize.y*tv.ball.scaling.y
    assert.ok(hit.hit&&hit.distance>=radius-1e-6&&hit.distance<radius+.002,e.delivery_type+' '+hit.distance)
    if(e===straight)near(face.x,0)
    if(e===drive||e===onDrive)assert.ok(face.x*Math.sign(e.landing.x)>.4)
    if(e===short||e===cut)assert.ok(face.x*Math.sign(e.landing.x)>.95)
    const impact=actor.joints.map(j=>j.grip.asArray())
    const feet=actor.feet.map(shoe=>shoe.getAbsolutePosition().clone())
    for(const s of [-.16,-.06,-.025,-.008,0,.02,.09,.18,.26,.3]){
      tv.draw(e,at(e,s))
      const inverse=blade.getWorldMatrix().clone().invert()
      const head=V.TransformCoordinates(actor.portrait.mesh.getAbsolutePosition(),inverse)
      const gap=V.Distance(head,new V(0,Math.max(-.61,Math.min(.29,head.y)),0))
      assert.ok(gap>.20,e.delivery_type+' head gap '+gap)
      for(const x of [-.048,.048])for(const z of [-.017,.016]){
        assert.ok(V.TransformCoordinates(new V(x,.29,z),blade.getWorldMatrix()).y>=.02)
      }
      if(Math.abs(s)<=.06)actor.feet.forEach((shoe,j)=>near(V.Distance(feet[j],shoe.getAbsolutePosition()),0))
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

test('both runners release the top glove and carry the bat without flipping either wrist',t=>{
  const tv=broadcast(t)
  const cut={...single,outcome:'2',runs:2,delivery_type:'Short',landing:{x:31,z:-8}}
  for(const e of [single,cut,{...single,outcome:'3',runs:3}]){
    const start=.095*actionTimes(e).outfield
    const actors=[tv.batsman,tv.partner]
    const rotations=()=>actors.flatMap(actor=>[actor.blade,...actor.handsOnBall].map(mesh=>mesh.rotationQuaternion.clone()))
    let previous,midpoint
    for(let frame=-1;frame<=60;frame++){
      tv.draw(e,at(e,start+frame/120))
      const current=rotations()
      if(frame===12)midpoint=current
      if(previous)current.forEach((rotation,i)=>{
        // q and -q describe the same orientation. A 22 degree limit per
        // sample leaves room for the fast forearm swing of a sprint.
        assert.ok(Math.abs(Quaternion.Dot(rotation,previous[i]))>Math.cos(11*Math.PI/180),
          e.outcome+' runs, frame '+frame+', joint '+i)
      })
      for(const actor of actors){
        const shaft=new V(0,1,0).applyRotationQuaternionInPlace(actor.blade.rotationQuaternion)
        const grip=new V(1,0,0).applyRotationQuaternionInPlace(actor.handsOnBall[1].rotationQuaternion)
        near(V.Dot(grip,shaft),1)
        for(const x of [-.048,.048])for(const z of [-.017,.016]){
          assert.ok(V.TransformCoordinates(new V(x,.29,z),actor.blade.getWorldMatrix()).y>.02)
        }
      }
      previous=current
    }
    tv.draw(e,at(e,start+12/120))
    rotations().forEach((q,i)=>near(Math.abs(Quaternion.Dot(q,midpoint[i])),1))
  }
})
