const test=require('node:test')
const assert=require('node:assert/strict')
const {Vector3:V,Matrix}=require('@babylonjs/core/Maths/math.vector')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {advance,current,showcase}=require('../src/game/engine')
const {release}=require('../src/game/flight')
const {uniformWeights}=require('../src/components/match/uniform')

// Intersect the palm triangles with the plane of the open forearm rim.
// Even the nearest edge must enclose the wrist as the hand rolls over.
function palmClearance(hand,y){
  const p=hand.getVerticesData('position'),indices=hand.getIndices()
  let radius=Infinity
  for(let i=0;i<indices.length;i+=3){
    if(indices[i]>=6*8)continue // six octagonal palm sections
    const line=[]
    for(let j=0;j<3;j++){
      const a=V.FromArray(p,3*indices[i+j]),b=V.FromArray(p,3*indices[i+(j+1)%3])
      if((a.y>y)===(b.y>y))continue
      const point=V.Lerp(a,b,(y-a.y)/(b.y-a.y))
      point.y=0
      line.push(point)
    }
    if(!line.length)continue
    const [a,b]=line,dir=b.subtract(a)
    const fraction=Math.max(0,Math.min(1,-V.Dot(a,dir)/dir.lengthSquared()))
    radius=Math.min(radius,V.Lerp(a,b,fraction).length())
  }
  assert.ok(Number.isFinite(radius))
  return radius
}

function checkWaist(rig,positions,weights){
  const {a,axis,right}=rig.uniform.frames[8]
  const indices=rig.uniform.mesh.getIndices()
  const points=weights.map(({joints},i)=>{
    if(joints[0]%4!==0)return // exclude arms from the torso silhouette
    const local=V.FromArray(positions,3*i).subtract(a)
    return {x:V.Dot(local,right),y:V.Dot(local,axis)}
  })
  // Trace both flanks at 5 mm intervals in the shirt's local frame.
  const sides=[new Float32Array(18),new Float32Array(18)]
  for(let i=0;i<indices.length;i++){
    const a=points[indices[i]],b=points[indices[i-i%3+(i+1)%3]]
    if(!a||!b||a.y>=b.y||a.y>.185||b.y<.10)continue
    for(let k=0;k<sides[0].length;k++){
      const y=.10+.005*k
      if(y<a.y||y>b.y)continue
      const x=a.x+(b.x-a.x)*(y-a.y)/(b.y-a.y)
      const side=sides[+(x>0)]
      side[k]=Math.max(side[k],Math.abs(x))
    }
  }
  for(const profile of sides){
    assert.ok(profile.every(x=>x>.14))
    for(let i=4;i<profile.length-4;i++){
      const step=Math.abs(profile[i]-(profile[i-4]+profile[i+4])*.5)
      assert.ok(step<.005,'side seam step '+step)
    }
  }
}

test('both forearm rims stay hidden through the release and the shirt sides follow the waist',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine,false,'Full')
  t.after(()=>tv.dispose())
  const [opening]=current(advance(showcase('win'),'innings')).events
  const rig=tv.bowler,mesh=rig.uniform.mesh,uv=mesh.getVerticesData('uv')
  const body=rig.node.getChildTransformNodes().find(m=>m.name==='spine')
  const weights=uniformWeights()
  for(const time of [0,.1,.2,release,release+.004,release+.01,.43,.6]){
    tv.draw(opening,time,'player')
    rig.uniform.pose(body,rig.joints,1.068) // widest player build
    const positions=mesh.getVerticesData('position')
    if(time<=release)checkWaist(rig,positions,weights)
    for(const [j,hand] of rig.handsOnBall.entries()){
      const local=mesh.getWorldMatrix().multiply(Matrix.Invert(hand.getWorldMatrix()))
      const rim=[]
      for(let i=0;i<weights.length;i++){
        if(weights[i].joints[1]!==3+j*4||Math.abs((1-uv[2*i+1])*768-490)>.001)continue
        rim.push(V.TransformCoordinates(V.FromArray(positions,3*i),local))
      }
      assert.ok(rim.length>=12)
      const radius=Math.max(...rim.map(v=>Math.hypot(v.x,v.z)))
      assert.ok(palmClearance(hand,rim[0].y)-radius>.0005,'exposed wrist '+j+' at '+time)
    }
  }
})
