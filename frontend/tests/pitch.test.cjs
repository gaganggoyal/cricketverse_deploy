const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {playingSurface}=require('../src/components/match/pitch')

test('the wicket stays aligned with the creases and wear is reproducible at both ends',t=>{
  const engine=new NullEngine()
  const oldImageData=global.ImageData
  t.after(()=>{
    engine.dispose()
    if(oldImageData)global.ImageData=oldImageData
    else delete global.ImageData
  })
  global.ImageData=class {
    constructor(width,height){this.data=new Uint8ClampedArray(width*height*4)}
  }
  const textures=[],scuffs=[]
  engine.createCanvas=()=>({getContext:()=>({
    putImageData({data}){textures.push(data)},
    fillRect(x,y){scuffs.push([x,y])},
  })})
  const first=new Scene(engine)
  playingSurface(first)
  const [grass,strip]=first.meshes
  assert.equal(first.meshes.length,2)
  assert.equal(grass.position.y,-.005)
  assert.equal(strip.position.y,.02)
  const size=strip.getBoundingInfo().boundingBox.extendSize
  assert.ok(Math.abs(size.x-1.7)<.001&&Math.abs(size.z-11.5)<.001)
  for(const mesh of [grass,strip]){
    const uv=mesh.getVerticesData('uv')
    assert.ok(uv.every(n=>n>=0&&n<=1))
    assert.ok(mesh.getIndices().every(i=>i<mesh.getTotalVertices()))
    assert.ok(mesh.material.specularColor.toLuminance()===0)
  }
  const wear=scuffs.length
  for(const sign of [-1,1]){
    const near=scuffs.filter(([x,y])=>Math.abs((y/2048-.5)*23-9*sign)<.9&&Math.abs(x-128)<96)
    assert.ok(near.length>wear*.38)
  }
  playingSurface(new Scene(engine))
  assert.equal(textures.length,4)
  assert.deepEqual(textures[0],textures[2])
  assert.deepEqual(textures[1],textures[3])
  assert.deepEqual(scuffs.slice(0,wear),scuffs.slice(wear))
})
