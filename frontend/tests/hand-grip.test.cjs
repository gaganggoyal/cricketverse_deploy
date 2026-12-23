const test=require('node:test')
const assert=require('node:assert/strict')
const {Vector3:V,Matrix}=require('@babylonjs/core/Maths/math.vector')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {ballRadius}=require('../src/components/match/director')
const {advance,current,showcase}=require('../src/game/engine')
const {release}=require('../src/game/flight')

// A vertex-only check misses leather protruding through a finger triangle.
// Work in millimetres so the tiny fingertip faces exceed Babylon's epsilon.
function surfaces(hand,centre){
  const positions=hand.getVerticesData('position'),indices=hand.getIndices()
  const vertices=Array.from({length:positions.length/3},(_,i)=>V.FromArray(positions,i*3).scale(1000))
  const closest=V.Zero()
  // Six palm rings, eight per finger and six thumb rings, eight points each.
  const ends=[6,14,22,30,38,44].map(n=>n*8)
  const distances=ends.map(()=>Infinity)
  for(let i=0;i<indices.length;i+=3){
    const k=ends.findIndex(end=>indices[i]<end)
    const d=V.ProjectOnTriangleToRef(centre,vertices[indices[i]],vertices[indices[i+1]],vertices[indices[i+2]],closest)
    distances[k]=Math.min(distances[k],d)
  }
  return distances
}

test('Player close-ups carry a seam between the fingertips and clear the ball on release and rewind',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  const [opening,pace]=current(advance(showcase('win'),'innings')).events
  const spin={...pace,spin:true,speed_kmh:78}
  const seam=tv.ball.getChildMeshes().find(m=>m.name==='seam')
  for(const event of [opening,{...spin,delivery_type:'Leg break'},{...spin,delivery_type:'Slider'}]){
    for(const time of [.10,.28,release,release+.0001,release+.001,release+.0025,release+.015,release]){
      tv.draw(event,time,'player')
      const hand=tv.bowler.handsOnBall[1]
      const local=Matrix.Invert(hand.getWorldMatrix())
      const centre=V.TransformCoordinates(tv.ball.position,local).scale(1000)
      const distances=surfaces(hand,centre)
      const radius=ballRadius*1000*tv.ball.scaling.x
      assert.ok(distances.every(d=>d>=radius),[event.delivery_type,time,radius,...distances].join(' '))
      if(time>release)continue
      assert.equal(radius,39)
      const [palm,index,middle,,,thumb]=distances
      assert.ok(palm>radius+3)
      assert.ok(Math.max(index,middle,thumb)<radius+.15)
      // The raised stitching stays in the gap as the wrist tilts.
      const seamToHand=seam.getWorldMatrix().multiply(local)
      const stitches=seam.getVerticesData('position')
      let halfWidth=0
      for(let i=0;i<stitches.length;i+=3){
        halfWidth=Math.max(halfWidth,Math.abs(V.TransformCoordinates(V.FromArray(stitches,i),seamToHand).x))
      }
      assert.ok(halfWidth>0&&halfWidth<.0015)
      const points=hand.getVerticesData('position')
      // The last two rings per finger are the knuckles behind the ball.
      for(const [first,side] of [[6,-1],[14,1]]){
        for(let i=first*8;i<(first+6)*8;i++)assert.ok(side*points[i*3]>halfWidth)
      }
    }
  }
})
