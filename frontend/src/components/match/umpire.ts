import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import type { Scene } from '@babylonjs/core/scene'
import type { Delivery } from '@/game/engine'
import { decisionTime, unit } from '@/game/flight'

const ease=(n:number)=>unit(n)**2*(3-2*unit(n))

// One continuous surface from the underside of the brim, around the
// bound edge and up the fabric crown. The front shades the eyes.
export function sunHat(scene:Scene){
  const canvas='#f4f3ea',under='#bec7cb',band='#19293a'
  const rings=[
    [.092,.064,under],[.202,.057,under],[.219,.057,band],[.220,.063,band],
    [.214,.064,canvas],[.19,.064,canvas],[.121,.072,canvas],[.115,.077,canvas],
    [.114,.078,band],[.109,.1,band],[.108,.101,canvas],[.104,.137,canvas],
    [.095,.154,canvas],[.082,.161,canvas],[.05,.163,canvas],[0,.159,canvas]
  ] as const
  const count=40
  const data=new VertexData(),positions:number[]=[],colors:number[]=[],indices:number[]=[],normals:number[]=[]
  for(const [radius,rise,color] of rings){
    const c=Color3.FromHexString(color)
    for(let i=0;i<count;i++){
      const k=positions.length/3,next=i===count-1?k-count+1:k+1
      const a=i*Math.PI*2/count,x=Math.sin(a),z=Math.cos(a)
      const bend=ease((radius-.114)/.105)*(.018*x*x-.012*z*z+.004*Math.sin(a*3))
      positions.push(radius*x,rise+bend,.009+1.14*radius*z)
      colors.push(c.r,c.g,c.b,1)
      if(k>=count)indices.push(k-count,k,next,next,next-count,k-count)
    }
  }
  VertexData.ComputeNormals(positions,indices,normals)
  data.positions=positions
  data.indices=indices
  data.colors=colors
  data.normals=normals
  const mesh=new Mesh('umpire sun hat',scene)
  data.applyToMesh(mesh)
  const material=new StandardMaterial('cotton canvas',scene)
  material.specularColor=new Color3(.018,.018,.018)
  mesh.material=material
  return mesh
}

export function umpireArm(e:Delivery|undefined,t:number,i:number,shoulder:V){
  // Rest both hands in front of the belt with the elbows out. Lift along
  // a forward arc so the wrists never cut through the chest or hat.
  const rest=new V(-i*.123,-.366+.027*i,.211)
  const pole=new V(i*.74,-.49,-.57)
  const wide=e?.outcome==='WD',six=e?.outcome==='6'
  const wave=e?.outcome==='4',out=e?.is_wicket
  if(!e||t<=.85||!(wide||six||i>0&&(out||wave||e.outcome==='NB'))){
    return {grip:shoulder.add(rest),pole,point:0}
  }
  const start=Math.max(.85,decisionTime(e))
  const lift=ease((t-start)/.055)
  let end=new V(i*.692,0,.024)
  if(six)end.set(i*.078,.683,.102)
  else if(out){
    end.set(.10,.29,.33)
    pole.copyFrom(V.Lerp(pole,new V(0,-1,0),lift))
  }else if(wave){
    // Sweep across the body and back, always in front of the shirt.
    const angle=1.28*Math.cos(Math.PI*2*unit((t-start-.045)/.113))
    end.set(.6*Math.sin(angle),-.055,.6*Math.cos(angle))
    pole.copyFrom(V.Lerp(pole,new V(.24,-.52,.86),lift))
  }
  const grip=V.Lerp(rest,end,lift)
  const arc=Math.sin(Math.PI*lift)
  grip.z+=arc*(six?.31:out?.08:.12)
  grip.x+=i*arc*(six?.19:0)
  return {grip:shoulder.add(grip),pole,point:out?lift:0}
}

// Fold the three outer fingers and tuck the thumb, keeping just the
// index raised. The bare hand has six palm rings and eight per finger.
export function outFinger(hand:Mesh){
  const open=hand.getVerticesData('position')!
  const points=new Float32Array(open),normals=new Float32Array(open.length)
  const indices=hand.getIndices()!
  hand.setVerticesData('position',points,true)
  hand.setVerticesData('normal',hand.getVerticesData('normal')!,true)
  let last=0
  return (lift:number)=>{
    if(last===lift)return
    last=lift
    for(let k=14*8*3;k<points.length;k+=3){
      const thumb=k>=38*8*3
      const curl=unit((-.025-open[k+1])/.067)
      const fold=thumb?unit((.032-open[k+1])/.056):0
      points[k]=open[k]+lift*.044*fold
      points[k+1]=open[k+1]+lift*(thumb?.032*fold:.097*curl*curl)
      points[k+2]=open[k+2]-lift*(thumb?.025*fold:.019*curl)
    }
    VertexData.ComputeNormals(points,indices,normals)
    hand.updateVerticesData('position',points,true)
    hand.updateVerticesData('normal',normals)
  }
}
