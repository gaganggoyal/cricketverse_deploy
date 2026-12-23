const test=require('node:test')
const assert=require('node:assert/strict')
const {Vector3:V,Quaternion}=require('@babylonjs/core/Maths/math.vector')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {release,finish}=require('../src/game/flight')

test('the umpire wears a plain polo and sun hat, waits with hands together, then signals the decision',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>{
    const ctx={labels:[],clearRect(){},fillRect(){},fillText(text){this.labels.push(text)},measureText(){return {width:150}}}
    return {width,height,getContext:()=>ctx}
  }
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  const ump=tv.umpire
  const print=actor=>actor.uniform.mesh.material.diffuseTexture.getContext().labels
  assert.ok(print(tv.bowler).includes('QUICKCRIC'))
  assert.deepEqual(print(ump),[])
  const hat=ump.node.getChildMeshes().find(m=>m.name==='umpire sun hat')
  const {minimum,maximum}=hat.getBoundingInfo().boundingBox
  assert.ok(maximum.x-minimum.x>.42&&maximum.z-minimum.z>.47)
  const hand=ump.handsOnBall[1]
  const open=Array.from(hand.getVerticesData('position'))
  const pose=(t,outcome,wicket_type)=>{
    ump.pose(t,outcome&&{outcome,wicket_type,is_wicket:!!wicket_type,landing:{x:-35,z:73}})
    for(const {shoulder,bend,grip} of ump.joints){
      assert.ok(Math.abs(V.Distance(shoulder,bend)-.35)<1e-6)
      assert.ok(Math.abs(V.Distance(bend,grip)-.35)<1e-6)
    }
    return ump.joints.map(({grip,shoulder})=>grip.subtract(shoulder))
  }
  const waiting=pose(0)
  for(const {grip,bend} of ump.joints){
    assert.ok(Math.abs(grip.x)<.1&&grip.z>.2&&Math.abs(bend.x)>.26)
  }
  const atRest=(a,i)=>assert.ok(V.Distance(a,waiting[i])<1e-6)
  pose(release,'6').forEach(atRest)
  pose(1,'0').forEach(atRest)
  pose(.925,'6').forEach(a=>assert.ok(a.y>.65))
  pose(.93,'WD').forEach((a,i)=>assert.ok(Math.abs(a.y)<.01&&a.x*(2*i-1)>.65))
  const [left,right]=pose(.93,'NB')
  atRest(left,0)
  assert.ok(Math.abs(right.y)<.01&&right.x>.65)
  assert.ok(pose(.905,'4')[1].x>.45)
  assert.ok(pose(.951,'4')[1].x<-.45)
  for(const method of ['Bowled','LBW','Caught','Stumped','Run out']){
    pose(release,'W',method).forEach(atRest)
    if(['Caught','Run out'].includes(method))pose(finish,'W',method).forEach(atRest)
    const [rest,raised]=pose(.96,'W',method)
    atRest(rest,0)
    assert.ok(raised.y>.28)
    const points=hand.getVerticesData('position')
    const highest=ring=>Math.max(...Array.from({length:8*8},(_,i)=>{
      const p=V.FromArray(points,(ring*8+i)*3)
      return p.applyRotationQuaternionInPlace(hand.rotationQuaternion).y
    }))
    assert.ok(highest(6)>.09&&[14,22,30].every(r=>highest(r)<.06))
  }
  pose(0)
  assert.deepEqual(Array.from(hand.getVerticesData('position')),open)
  // The palm used to reverse when the forearm pointed straight forward.
  for(const signal of ['4','WD','6']){
    let prior
    for(let j=0;j<=75;j++){
      pose(.85+j*.002,signal)
      const q=hand.rotationQuaternion
      if(prior)assert.ok(Math.abs(Quaternion.Dot(q,prior))>.976)
      prior=q
    }
  }
})
