const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {FreeCamera}=require('@babylonjs/core/Cameras/freeCamera')
const {Vector3:V,Quaternion}=require('@babylonjs/core/Maths/math.vector')
const {DirectionalLight}=require('@babylonjs/core/Lights/directionalLight')
const {TransformNode}=require('@babylonjs/core/Meshes/transformNode')
const {contactShadows}=require('../src/components/match/contactShadows')

function setup(t,night=false,bat=false){
  const engine=new NullEngine()
  const scene=new Scene(engine)
  t.after(()=>{scene.dispose();engine.dispose()})
  const camera=new FreeCamera('broadcast',new V(0,8,-45),scene)
  camera.setTarget(V.Zero())
  const key=new DirectionalLight('key',new V(-.4,-1,.7),scene)
  const player=new TransformNode('fielder',scene)
  const pose=contactShadows(scene,player,night,bat)
  const mesh=scene.getMeshByName('player shadow')
  return {scene,player,pose,mesh,key}
}
const boot=(position,rotationQuaternion=null)=>({position,rotationQuaternion})
const feet=[boot(new V(-.28,.087,.04)),boot(new V(.28,.087,-.21))]
const pelvis=new V(.04,.84,.02)
const head=new V(.11,1.38,.27)
const joints=[-1,1].map(side=>({
    knee:new V(side*.16,.45,.25),
    shoulder:new V(.2+side*.18,1.17,.26),
    bend:new V(.32+side*.23,.98,.33),
    grip:new V(.46+side*.08,.81,.55),
}))

test('shadow follows the stadium light through turns, lunges and backwards seeks',t=>{
  const {scene,player,pose,mesh,key}=setup(t)
  assert.equal(mesh.getTotalIndices(),6)
  assert.equal(mesh.isPickable,false)
  assert.equal(mesh.material.needAlphaBlending(),true)
  assert.equal(mesh.material.disableDepthWrite,true)
  for (const yaw of [0,.44,Math.PI,-.2,0]){
    player.rotation.y=yaw
    player.position.set(4,0,18)
    pose(feet,pelvis,joints,head)
    scene.render()
    const {joint,bounds}=mesh.material.serialize().vectors4Arrays
    assert.equal(joint.length,52)
    for (let i=0;i<joint.length;i+=4){
      const margin=joint[i+2]+joint[i+3]
      for(let axis=0;axis<2;axis++)
        assert.ok(Math.abs(joint[i+axis]-bounds[axis])+margin<=bounds[axis+2]/2+.00001)
    }
    const world=point=>V.TransformCoordinates(point,player.computeWorldMatrix(true))
    for(const [i,original] of [[0,feet[0].position],[4,pelvis],[6,joints[1].shoulder],[9,joints[0].grip],[12,head]]){
      const projected=world(new V(joint[4*i],0,joint[4*i+1]))
      const expected=world(original).add(key.direction.scale(original.y))
      assert.ok(V.Distance(projected,expected)<.00001)
    }
  }
  assert.equal(scene.meshes.length,1)
  assert.equal(mesh.position.y,0)
})

test('contact fades independently as each boot lifts, then returns on landing',t=>{
  const {pose,mesh}=setup(t,true)
  const footprint=height=>{
    pose([feet[0],boot(new V(.28,height,-.21))],pelvis,joints,head)
    return mesh.material.serialize().vectors4Arrays.sole.slice()
  }
  const planted=footprint(.087),lifting=footprint(.18),airborne=footprint(.41)
  assert.ok(mesh.position.y>.031)
  assert.deepEqual(planted.slice(0,4),airborne.slice(0,4))
  assert.ok(planted[6]>lifting[6] && lifting[6]>airborne[6])
  assert.equal(airborne[6],0)
  assert.ok(planted[7]<lifting[7])
  assert.deepEqual(footprint(.087),planted)
})

test('toe stays planted as the heel rolls up and the footprint turns with the boot',t=>{
  const {pose,mesh}=setup(t)
  const right=boot(new V(.28,.155,-.21),Quaternion.FromEulerAngles(.72,Math.PI/2,0))
  pose([feet[0],right],pelvis,joints,head)
  const {sole}=mesh.material.serialize().vectors4Arrays
  assert.ok(sole[12]-sole[4]>.14)
  assert.ok(Math.abs(sole[13]-sole[5])<1e-6)
  assert.ok(sole[14]>.4 && sole[6]<.08)
})

test('a single shadow includes the blade under the same light on a raised bat and a grounded slide',t=>{
  const {scene,pose,mesh,key}=setup(t,false,true)
  const hands=new V(.36,.82,.5)
  for(const dir of [new V(0,-1,0),new V(.1,.8,.24).normalize(),new V(0,-1,0)]){
    pose(feet,pelvis,joints,head,hands,dir)
    scene.render()
    const {joint,bounds}=mesh.material.serialize().vectors4Arrays
    assert.equal(joint.length,60)
    const tip=hands.add(dir.scale(.78))
    const projected=tip.add(key.direction.scale(tip.y))
    assert.ok(Math.abs(joint[56]-projected.x)<1e-6)
    assert.ok(Math.abs(joint[57]-projected.z)<1e-6)
    for(const axis of [0,1])
      assert.ok(Math.abs(joint[56+axis]-bounds[axis])+joint[58]+joint[59]<=bounds[axis+2]/2+1e-6)
  }
  assert.equal(scene.meshes.length,1)
})
