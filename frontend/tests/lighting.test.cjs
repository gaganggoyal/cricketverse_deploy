const {test}=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {Vector3:V}=require('@babylonjs/core/Maths/math.vector')
const {sky,lampPixels,floodlights}=require('../src/components/match/lighting')

test('each bank has 75 separate bright centres and spill fades before the frame edge',()=>{
  const data=lampPixels()
  const pixel=(x,y,c=0)=>data[4*(y*512+x)+c]
  for(let y=88;y<=168;y+=20)for(let x=116;x<=396;x+=20){
    assert.equal(pixel(x,y),255)
    assert.ok(pixel(x-10,y)<156)
    assert.ok(pixel(x,y-10)<156)
  }
  for(let x=413;x<512;x++)assert.ok(pixel(x,128,3)<=pixel(x-1,128,3))
  assert.ok(pixel(413,128,3)>110)
  assert.ok(pixel(511,128,3)<3)
})

test('one inward dome and a shared panel texture light the night ground',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine)
  sky(scene,true)
  floodlights(scene)
  const [dome,...banks]=scene.meshes
  assert.equal(dome.infiniteDistance,true)
  const point=V.FromArray(dome.getVerticesData('position'))
  assert.ok(V.Dot(point,V.FromArray(dome.getVerticesData('normal')))<-265)
  assert.equal(banks.length,8)
  assert.equal(scene.textures.length,1)
  for(const bank of banks){
    const normal=V.TransformNormal(V.FromArray(bank.getVerticesData('normal')),bank.computeWorldMatrix(true))
    assert.ok(V.Dot(normal,bank.position)<-86)
    assert.ok(normal.y<-.29)
    assert.equal(bank.material,banks[0].material)
    assert.equal(bank.material.emissiveTexture,scene.textures[0])
    assert.equal(bank.material.needAlphaBlending(),true)
    assert.equal(bank.isPickable,false)
  }
  scene.dispose()
  assert.equal(scene.textures.length,0)
})
