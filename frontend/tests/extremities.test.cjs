const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {bowlingGrip,glove,shoe,soleDrop}=require('../src/components/match/extremities')

function stadium(t){
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  return new Scene(engine)
}
function inspect(mesh){
  assert.equal(mesh.parent,null)
  assert.equal(mesh.subMeshes.length,1)
  const p=mesh.getVerticesData('position'),c=mesh.getVerticesData('color'),n=mesh.getVerticesData('normal')
  assert.equal(c.length,mesh.getTotalVertices()*4)
  assert.equal(n.length,p.length)
  assert.ok(c.every((v,i)=>i%4===3?v===1:v>=0&&v<=1))
  assert.ok(mesh.getIndices().every(i=>i>=0&&i<p.length/3))
  assert.ok(p.every(Number.isFinite))
  for(let i=0;i<n.length;i+=3)assert.ok(Math.hypot(n[i],n[i+1],n[i+2])>.99)
  return mesh.getBoundingInfo()
}

test('boots retain the planted spike and heel contact points for both feet',t=>{
  const scene=stadium(t)
  for(const side of [-1,1]){
    const boot=shoe(scene,side,'#004BA0')
    const {minimum,maximum}=inspect(boot)
    assert.equal(boot.material.name,'#f5f7fafalse')
    assert.equal(minimum.z,-.158)
    assert.equal(maximum.z,.158)
    assert.equal(minimum.y,-.067)
    assert.ok(maximum.x-minimum.x<.13)
    const p=boot.getVerticesData('position')
    const tip=p.findIndex((v,i)=>i%3===2&&v===maximum.z)
    assert.ok(side*p[tip-2]<0)
    for(let degrees=-8;degrees<=73;degrees++){
      const angle=degrees*Math.PI/180
      let bottom=0
      for(let i=0;i<p.length;i+=3){
        bottom=Math.max(bottom,-p[i+1]*Math.cos(angle)+p[i+2]*Math.sin(angle))
      }
      assert.ok(Math.abs(soleDrop(angle)-bottom)<1e-6,'sole at '+degrees+' degrees')
    }
  }
})

test('keeper gloves have a wider catching surface and a longer cuff than the bare hand',t=>{
  const scene=stadium(t)
  for(const side of [-1,1]){
    const bare=inspect(glove(scene,side,'bare','#79432c','#004BA0'))
    const keeper=inspect(glove(scene,side,'keeper','#79432c','#004BA0'))
    const width=box=>box.maximum.x-box.minimum.x
    assert.ok(width(keeper)>width(bare)*1.3)
    assert.ok(keeper.maximum.y>bare.maximum.y+.02)
    assert.ok((keeper.maximum.x+keeper.minimum.x)*side<0)
  }
})

test('the seam grip wraps around a 78 mm ball and reopens on release',t=>{
  const mesh=glove(stadium(t),1,'bare','#79432c','#004BA0')
  const pose=bowlingGrip(mesh)
  pose(1)
  const grip=mesh.getVerticesData('position').slice()
  const radii=[]
  for(let i=0;i<grip.length;i+=3)radii.push(Math.hypot(grip[i],grip[i+1],grip[i+2]))
  assert.ok(Math.min(...radii)>.03899&&Math.min(...radii)<.0391)
  assert.ok(radii.every(Number.isFinite))
  pose(0)
  assert.ok(mesh.getVerticesData('position').some((v,i)=>Math.abs(v-grip[i])>.04))
  pose(1)
  assert.deepEqual(mesh.getVerticesData('position'),grip)
})

test('both batting gloves curl around the X axis with room for the 34 mm handle',t=>{
  const scene=stadium(t)
  for(const side of [-1,1]){
    const bat=glove(scene,side,'bat','#79432c','#004BA0')
    inspect(bat)
    const p=bat.getVerticesData('position'),tri=bat.getIndices()
    let radius=Infinity
    for(let i=0;i<tri.length;i+=3){
      let winding=0
      for(let j=0;j<3;j++){
        // Project each edge into the plane perpendicular to the handle.
        const a=tri[i+j]*3,b=tri[i+(j+1)%3]*3
        const y=p[a+1],z=p[a+2],dy=p[b+1]-y,dz=p[b+2]-z
        const length=dy*dy+dz*dz
        const t=length?Math.max(0,Math.min(1,-(y*dy+z*dz)/length)):0
        winding+=Math.sign(y*dz-z*dy)
        radius=Math.min(radius,Math.hypot(y+t*dy,z+t*dz))
      }
      assert.ok(Math.abs(winding)<3,'triangle crosses the handle axis')
    }
    assert.ok(radius>=.017&&radius<.018)
  }
})
