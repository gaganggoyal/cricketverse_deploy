const {test}=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {StandardMaterial}=require('@babylonjs/core/Materials/standardMaterial')
const {Texture}=require('@babylonjs/core/Materials/Textures/texture')
const {upperStand}=require('../src/components/match/upperStand')

test('upper seats keep their kits, change pose and rewind without another texture upload',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine)
  const material=new StandardMaterial('terrace',scene)
  let uploads=0
  const crowds=Array.from({length:8},()=>[])
  const context={
    beginPath(){},fill(){},fillRect(){},
    ellipse(x,y,w,h){
      const frame=Math.floor(y/128)
      assert.ok(x-w>=0&&x+w<=1024&&y%128-h>=0&&y%128+h<=128)
      crowds[frame].push([this.fillStyle,x,y%128])
    }
  }
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>context})
  engine.updateDynamicTexture=()=>{uploads++}
  const draw=upperStand(material,true,'#004BA0','#FFCB05')
  const sheet=material.emissiveTexture
  assert.equal(sheet.wrapU,Texture.WRAP_ADDRESSMODE)
  assert.equal(sheet.uScale,9)
  const offsets=new Set()
  for(const [frame,poses] of crowds.entries()){
    draw(frame*.2)
    offsets.add(sheet.vOffset)
    assert.ok(sheet.vOffset>=0&&sheet.vOffset+sheet.vScale<=1)
    assert.ok(poses.length>1500)
    if(frame){
      assert.deepEqual(poses.map(p=>p[0]),crowds[0].map(p=>p[0]))
      assert.notDeepEqual(poses[0],crowds[0][0])
    }
  }
  assert.equal(offsets.size,8)
  draw(0)
  const first=sheet.vOffset
  draw(1.6)
  assert.equal(sheet.vOffset,first)
  assert.equal(uploads,1)
  assert.equal(scene.textures.length,1)
  scene.dispose()
  assert.equal(scene.textures.length,0)
})
