const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {Texture}=require('@babylonjs/core/Materials/Textures/texture')
const {Ray}=require('@babylonjs/core/Culling/ray')
const {Vector3:V}=require('@babylonjs/core/Maths/math.vector')
const {boards}=require('../src/components/match/boards')
const {direct}=require('../src/components/match/director')

function ground(t,night){
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine),labels=[],colours=new Set()
  const ctx={
    fillText(text){labels.push(text)},
    fillRect(x,y,w){if(w===510)colours.add(this.fillStyle)}
  }
  let uploads=0
  engine.createCanvas=()=>({getContext:()=>ctx})
  engine.updateDynamicTexture=()=>{uploads++}
  const update=boards(scene,night)
  for(const mesh of scene.meshes)mesh.computeWorldMatrix(true)
  return {scene,update,labels,colours,uploads:()=>uploads,ribbon:scene.getMeshByName('perimeter')}
}

test('all three LED bands face the pitch, close at the join and tile through the full circle',t=>{
  const {ribbon,labels,colours}=ground(t,false)
  assert.equal(colours.size,4)
  assert.equal(labels.filter(text=>text==='QUICKCRIC').length,2)
  assert.equal(ribbon.material.emissiveTexture.wrapU,Texture.WRAP_ADDRESSMODE)
  assert.ok(ribbon.getTotalIndices()/3<800)
  for(const [y,inner,outer] of [[.5,66.2,69.54],[9.6,74.85,76.4],[18.4,78,79]]){
    let start,previous
    for(let i=0;i<=128;i++){
      const a=(i+.4)*Math.PI/64
      const ray=new Ray(new V(0,y,0),new V(Math.sin(a),0,Math.cos(a)))
      const hit=ray.intersectsMesh(ribbon)
      assert.ok(hit.hit&&hit.distance>inner&&hit.distance<outer)
      assert.ok(V.Dot(hit.getNormal(true),ray.direction)<-.99)
      const u=hit.getTextureCoordinates().x
      if(i===0)start=u
      else if(i===128)assert.ok(Math.abs(u-start)<1e-5&&previous-start>11)
      else assert.ok(u>previous&&u-previous<.11)
      previous=u
    }
  }
})

test('screen slats remain still on both ends while boards move and rewind without uploads',t=>{
  const {scene,ribbon,update,uploads}=ground(t,true)
  const screens=scene.meshes.filter(m=>m.name==='sightscreen')
  assert.equal(screens.length,2)
  const camera=direct({outcome:'4',ball:2},.46,false,[0,.4,8],[0,0,0],true)
  assert.equal(camera.name,'bowler')
  const [x,,z]=camera.eye
  for(const screen of screens){
    const dir=new V(0,0,Math.sign(screen.position.z))
    const hit=new Ray(new V(0,2,0),dir).intersectsMesh(screen)
    assert.ok(hit.hit&&V.Dot(hit.getNormal(true),dir)<-.99)
    assert.ok(hit.distance>Math.hypot(x,z)+.5)
    for(const corner of screen.getBoundingInfo().boundingBox.vectorsWorld){
      assert.ok(Math.hypot(corner.x,corner.z)<69)
    }
  }
  const map=ribbon.material.emissiveTexture
  update(2)
  const sample=map.uOffset
  update(6)
  assert.ok(map.uOffset>sample&&map.uOffset-sample<.08)
  update(2)
  assert.equal(map.uOffset,sample)
  for(const screen of screens)assert.equal(screen.material.emissiveTexture.uOffset,0)
  assert.equal(uploads(),2)
  assert.equal(scene.textures.length,2)
  scene.dispose()
  assert.equal(scene.textures.length,0)
})
