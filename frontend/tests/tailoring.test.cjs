const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {TransformNode}=require('@babylonjs/core/Meshes/transformNode')
const {Vector3:V}=require('@babylonjs/core/Maths/math.vector')
const {makeUniform,uniformWeights}=require('../src/components/match/uniform')

test('the shirt keeps its shoulder volume through a full overhead lift',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const scene=new Scene(engine),body=new TransformNode('spine',scene)
  const {mesh,pose,frames}=makeUniform(scene,body,'#ffcb05','#d69878','#ffcb05',1)
  const weights=uniformWeights()
  for(let deg=-90;deg<=90;deg+=10){
    const angle=deg*Math.PI/180
    const joints=[-1,1].map(side=>{
      const arm=new V(side*Math.cos(angle),Math.sin(angle),0)
      const shoulder=new V(side*.197,.454,0)
      return {
        shoulder,bend:shoulder.add(arm.scale(.35)),grip:shoulder.add(arm.scale(.7)),
        hip:new V(side*.096,0,0),knee:new V(side*.135,-.437,.04),ankle:new V(side*.19,-.85,-.01)
      }
    })
    pose(body,joints)
    const positions=mesh.getVerticesData('position')
    for(const bone of [2,6]){
      const {a,axis,front}=frames[bone]
      assert.ok(front.z>.99,'front panel turned inside out at '+deg)
      const direction=axis.normalizeToNew()
      const depth=[]
      weights.forEach((w,i)=>{
        if(w.joints[0]!==bone||!w.weights[0])return
        const p=V.FromArray(positions,3*i).subtract(a)
        const along=V.Dot(p,direction)
        if(along>.027&&along<.086)depth.push(p.z)
      })
      assert.ok(Math.max(...depth)-Math.min(...depth)>.11,'pinched sleeve at '+deg)
    }
  }
})
