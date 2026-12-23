const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {playingSurface}=require('../src/components/match/pitch')

test('daylight follows the key and eight floodlight banks fall off between towers on the same turf',t=>{
  const {DirectionalLight}=require('@babylonjs/core/Lights/directionalLight')
  const {Vector3}=require('@babylonjs/core/Maths/math.vector')
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  engine.createCanvas=()=>({getContext:()=>({fillRect(){}})})
  const surface=(night,side)=>{
    const scene=new Scene(engine)
    new DirectionalLight('key',new Vector3(-.5*side,-1,.55*side),scene)
    playingSurface(scene,night)
    assert.equal(scene.meshes.length,2)
    return scene.getMeshByName('outfield')
  }
  const day=surface(false,1),reverse=surface(false,-1),night=surface(true,1)
  const positions=day.getVerticesData('position'),colors=day.getVerticesData('color')
  const opposite=reverse.getVerticesData('color'),lamps=night.getVerticesData('color')
  assert.deepEqual(night.getVerticesData('position'),positions)
  let shaded=0,pools=0,gaps=0
  for(let i=0;i<day.getTotalVertices();i++){
    const x=positions[3*i],z=positions[3*i+2],r=Math.hypot(x,z),k=i*4
    if(r<30)assert.equal(colors[k],lamps[k])
    if(r<64||r>69)continue
    if(x>20&&z< -20){
      assert.ok(colors[k]<opposite[k]-.08)
      shaded++
    }
    // The brightness of each mowing stripe cancels in the blue/red ratio.
    const angle=Math.atan2(x,z),cool=lamps[k+2]/lamps[k]
    if(Math.cos(8*angle)>.85){assert.ok(cool<1.025);pools++}
    if(Math.cos(8*angle)<-.85){assert.ok(cool>1.065);gaps++}
  }
  assert.ok(shaded&&pools&&gaps)
})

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

test('conditions and wear affect both ends, survive a replay and reuse one colour buffer',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  engine.createCanvas=()=>({getContext:()=>({fillRect(){}})})
  const scene=new Scene(engine),display=playingSurface(scene)
  const strip=scene.getMeshByName('wicket strip')
  const color=()=>strip.getVerticesData('color')
  const source=color(),original=source.slice()
  const positions=strip.getVerticesData('position'),uv=strip.getVerticesData('uv')
  let updates=0
  const update=strip.updateVerticesData.bind(strip)
  strip.updateVerticesData=(kind,data)=>{updates++;return update(kind,data)}
  assert.ok(strip.getTotalVertices()<2000)
  display('seam',0)
  assert.ok(color()[0]<color()[1])
  display('dusty',0)
  const fresh=color().slice()
  assert.ok(fresh[0]>fresh[1])
  display('dusty',30)
  const t5=color().slice()
  for(let i=0;i<60;i++)display('dusty',30)
  assert.equal(updates,3)
  display('dusty',300)
  const interval=color().slice()
  display('dusty',599)
  assert.equal(color(),source)
  const scars=[0,0]
  let lighter=0
  for(let i=0;i<strip.getTotalVertices();i++){
    const z=positions[3*i+2],g=4*i+1
    assert.ok(Math.abs(uv[2*i+1]-.5-z/23)<1e-6)
    if(color()[g]<fresh[g]-.13){
      assert.ok(Math.abs(Math.abs(z)-8.7)<1)
      assert.ok(color()[g]<interval[g]&&interval[g]<t5[g]&&t5[g]<fresh[g])
      scars[Number(z>0)]++
    }
    if(color()[g]>fresh[g]+.018&&Math.abs(z)<7)lighter++
  }
  assert.ok(scars[0]>8&&scars[1]>8&&lighter>30)
  display('dusty',30)
  assert.deepEqual(color(),t5)
  display('dusty',NaN)
  assert.deepEqual(color(),fresh)
  display('damp',300)
  display('constructor',Infinity)
  assert.deepEqual(color(),original)
  display('flat',600)
  display('neutral',0)
  assert.deepEqual(color(),original)
  assert.equal(scene.meshes.length,2)
})
