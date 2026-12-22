const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {TransformNode}=require('@babylonjs/core/Meshes/transformNode')
const {Vector3:V}=require('@babylonjs/core/Maths/math.vector')
const {makeHelmet,makePad,makeBlade,makeGrip}=require('../src/components/match/equipment')

function setup(t){
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine)
  return {scene,root:new TransformNode('player',scene)}
}

function inspect(mesh){
  const p=mesh.getVerticesData('position'),n=mesh.getVerticesData('normal')
  const colors=mesh.getVerticesData('color')
  assert.ok(mesh.getIndices().every(i=>i>=0&&i<p.length/3))
  assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite))
  assert.equal(colors.length,mesh.getTotalVertices()*4)
  assert.ok(colors.every((v,i)=>i%4===3?v===1:v>=0&&v<=1))
  assert.equal(mesh.subMeshes.length,1)
  return Array.from({length:p.length/3},(_,i)=>({
    x:p[i*3],y:p[i*3+1],z:p[i*3+2],nx:n[i*3],ny:n[i*3+1],nz:n[i*3+2]
  }))
}

test('helmet has an upward facing peak, leaves the eyes clear and wraps the grille below the nose',t=>{
  const {scene,root}=setup(t)
  makeHelmet(scene,root,'#3355ee')
  assert.equal(root.getChildMeshes().length,2)
  const [shell,cage]=root.getChildMeshes().map(inspect)
  const peak=shell.filter(p=>p.z>.19&&p.y>.06)
  assert.ok(peak.length>3&&peak.every(p=>p.ny>.75))
  for(const p of [...shell,...cage]){
    assert.ok(Math.abs(p.x)>.061||p.z<.118||p.y<.005||p.y>.037)
  }
  const rails=cage.filter(p=>Math.abs(p.x)<.04)
  assert.ok(rails.length>50&&rails.every(p=>p.z>.164&&p.y<0))
  assert.ok(cage.some(p=>p.x>.12)&&cage.some(p=>p.x<-.12))
})

test('mirrored batting pads place the boot and knee roll on the shin in standing and crouched poses',t=>{
  const {scene,root}=setup(t)
  const update=[-1,1].map(side=>makePad(scene,root,side,'#ffd200'))
  const guards=root.getChildMeshes()
  assert.equal(guards.length,2)
  assert.equal(guards[0].material,guards[1].material)
  const ankle=new V(.1,.108,-.13)
  for(const [i,guard] of guards.entries()){
    const points=inspect(guard)
    assert.ok(points.some(p=>p.y===1&&p.z>.15&&p.nz>.9))
    assert.ok(points.some(p=>Math.sign(p.x)===i*2-1&&p.z<-.03&&p.y===.65))
    for(const knee of [new V(.1,.54,-.13),new V(.17,.33,.22)]){
      update[i](knee,ankle)
      const world=guard.computeWorldMatrix(true)
      assert.ok(V.Distance(ankle,V.TransformCoordinates(V.Zero(),world))<.00001)
      assert.ok(V.Distance(knee,V.TransformCoordinates(V.Up(),world))<.00001)
      assert.ok(points.every(p=>V.TransformCoordinates(new V(p.x,p.y,p.z),world).y>0))
    }
  }
})

test('willow blade maintains toe contact, broad striking face and a raised central spine',t=>{
  const {scene}=setup(t)
  const blade=makeBlade(scene)
  assert.equal(blade.parent,null)
  const vertices=inspect(blade)
  const face=vertices.filter(p=>p.z<=-.024&&Math.abs(p.x)<.045)
  assert.ok(face.length>100&&face.every(p=>p.nz<-.9))
  assert.ok(vertices.some(p=>p.z>.04&&p.nz>.9))
  assert.ok(vertices.some(p=>p.y===.29&&p.x===0&&p.z===0&&p.ny>.99))
  assert.ok(vertices.every(p=>Math.abs(p.y)<=.29&&Math.abs(p.x)<=.054))
})

test('the trailing pad turns around the shin and the grip fits the splice',t=>{
  const {scene,root}=setup(t)
  const aim=makePad(scene,root,1,'#004ba0')
  const [pad]=root.getChildMeshes()
  const ankle=new V(.13,.118,-.19),knee=new V(.31,.4,.09)
  aim(knee,ankle,.85)
  const matrix=pad.computeWorldMatrix(true)
  assert.ok(V.Distance(ankle,V.TransformCoordinates(V.Zero(),matrix))<1e-5)
  assert.ok(V.Distance(knee,V.TransformCoordinates(V.Up(),matrix))<1e-5)
  assert.ok(V.TransformNormal(new V(0,0,1),matrix).x>.5)
  const grip=inspect(makeGrip(scene))
  assert.ok(grip.every(p=>Math.hypot(p.x,p.z)<.02))
  const tip=Math.max(...grip.map(p=>p.y))+.025
  const splice=Math.min(...inspect(makeBlade(scene)).map(p=>p.y))+.49
  assert.ok(tip>splice&&tip-splice<.015)
})
