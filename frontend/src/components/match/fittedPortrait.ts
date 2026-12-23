import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import type { Scene } from '@babylonjs/core/scene'
import { unit } from '@/game/flight'
import type { Quality } from '../arena/Picture'
import { sculpt, skinTone } from './athlete'
import { tiedHair } from './playerHair'

// Both eyes use one mesh. The outer rings sit inside the open sockets of the
// MakeHuman head. Its lids slide over the coloured iris and corneal highlight.
function makeEyes(head:Mesh,index:number,spacing:number,helmet:boolean,compact:boolean){
  const positions:number[]=[],colors:number[]=[],indices:number[]=[],normals:number[]=[]
  const count=compact?14:28
  const iris=Color3.FromHexString(['#563929','#705433','#482f1e','#4e331f','#362322','#654b38'][index])
  const pupil=Color3.FromHexString('#161314'),rim=Color3.FromHexString('#382b27')
  const white=Color3.FromHexString(helmet?'#a39991':'#b4a99f')
  const glint=Color3.FromHexString('#f2fbff')
  for(const side of [-1,1]){
    const ring=(r:number,tint:Color3,connect:boolean,highlight=false)=>{
      for(let i=0;i<count;i++){
        const angle=2*Math.PI*i/count
        const x=r*Math.cos(angle)+(highlight?.0015:0),y=r*Math.sin(angle)+(highlight?.0016:0)
        const z=Math.sqrt(.018**2-x*x-y*y)
        const k=positions.length/3,next=i===count-1?k-count+1:k+1
        positions.push(side*spacing+x,.01665+y,.0955+z+(highlight?.00025:0))
        normals.push(x/.018,y/.018,z/.018)
        const shadow=1-.42*unit((y+.0038)/.007)
        const shade=highlight?1.23:shadow*(tint===iris?1+.16*Math.sin(17*angle):1)
        colors.push(shade*tint.r,shade*tint.g,shade*tint.b,1)
        // Both triangles must face the camera. Flipping the inner half of
        // each quad leaves alternating holes through the iris and sclera.
        if(connect)indices.push(k-count,next,k,k-count,next-count,next)
      }
    }
    ring(.00001,pupil,false)
    ring(.0027,pupil,true)
    ring(.003,iris,true)
    ring(.0052,iris,true)
    ring(.0058,rim,true)
    ring(.0062,white,true)
    ring(.0096,white.scale(.91),true)
    // Leave enough shadowed sclera behind both corners when tracking a
    // ball to either side. The visible iris travels up to 2.8 mm.
    ring(.0143,white.scale(.56),true)
    ring(.0178,white.scale(.36),true)
    ring(.00001,glint,false,true)
    ring(.00077,glint,true,true)
  }
  const scene=head.getScene(),eyes=new Mesh('eyes',scene),data=new VertexData()
  Object.assign(data,{positions,indices,colors,normals})
  data.applyToMesh(eyes)
  const mat=scene.getMaterialByName('cornea')??new StandardMaterial('cornea',scene)
  if(mat instanceof StandardMaterial){
    mat.specularPower=72
    mat.specularColor=new Color3(.14,.14,.14)
  }
  eyes.material=mat
  eyes.parent=head
  return (look:number)=>{eyes.position.x=.0028*look}
}

// Drape two tapered brows over the forehead, following its actual triangle
// edges. Borrow the underlying UVs so the brows can move in the same draw
// call as the lids and cheeks. The arch dimensions are in millimetres.
function brows(head:Mesh,index:number,compact:boolean){
  const positions=Array.from(head.getVerticesData('position')!)
  const indices=Array.from(head.getIndices()!)
  const uvs=Array.from(head.getVerticesData('uv')!)
  const colors=Array.from(head.getVerticesData('color')!)
  const normals=Array.from(head.getVerticesData('normal')!)
  const faces:number[]=[]
  for(let i=0;i<indices.length;i+=3){
    const a=3*indices[i]
    if(positions[a+2]>.078&&positions[a+1]>.012&&positions[a+1]<.064)faces.push(i)
  }
  const count=compact?12:32
  const edges=[-1.45,-.68,.54,1.55]
  for(const side of [-1,1]){
    let previous=-1
    for(let j=0;j<=count;j++){
      const t=j/count,x=side*(13+45*t)*.001
      const arch=[4.5,6,3,5,5.5,4][index]*Math.sin(Math.PI*t)
      const y=(32+arch+1.3*t-4*t**6)*.001
      const weight=unit((1-t)/.46)*unit(t/.13)
      const half=(.16+weight*(2.74+.28*(index%3)-t))*.001
      const start=positions.length/3
      for(const sign of edges){
        const strand=Math.sin(j*2+sign*.48)
        const py=y+sign*half*(1+strand*.134)
        for(const f of faces){
          const a=indices[f],b=indices[f+1],c=indices[f+2]
          const x0=positions[3*a],y0=positions[3*a+1]
          const dx=positions[3*b]-x0,dy=positions[3*b+1]-y0
          const ex=positions[3*c]-x0,ey=positions[3*c+1]-y0
          const det=dx*ey-dy*ex
          if(det>=0)continue
          const u=((x-x0)*ey-(py-y0)*ex)/det,v=((py-y0)*dx-(x-x0)*dy)/det
          if(u<0||v<0||u+v>1)continue
          const sample=(data:number[],size:number,k:number)=>(1-u-v)*data[size*a+k]+u*data[size*b+k]+v*data[size*c+k]
          positions.push(x,py,sample(positions,3,2)+.00072)
          uvs.push(sample(uvs,2,0),sample(uvs,2,1))
          normals.push(sample(normals,3,0),sample(normals,3,1),sample(normals,3,2))
          const shade=Math.abs(sign)>1?.74+.07*strand:.215+.22*(1-weight)+.061*strand
          colors.push(shade,shade*.94,shade*.89,1)
          break
        }
      }
      if(positions.length/3!==start+edges.length)continue
      if(previous>=0)for(let k=0;k<edges.length-1;k++){
        const a=previous+k,b=start+k
        if(side>0)indices.push(a,a+1,b,b,a+1,b+1)
        else indices.push(a,b,a+1,b,b+1,a+1)
      }
      previous=start
    }
  }
  const data=new VertexData()
  Object.assign(data,{positions:new Float32Array(positions),indices,uvs,colors,normals})
  data.applyToMesh(head,true)
  return data.positions as Float32Array
}

// Fit the existing women's face maps to the same helmet and neck pivot as
// the other close-ups. Keep eye spacing tied to the underlying sculpt.
export function fittedPortrait(scene:Scene,index:number,helmet:boolean,quality:Quality){
  const mesh=sculpt(scene,index,true,true,true)
  const positions=new Float32Array(mesh.getVerticesData('position')!)
  const colors=mesh.getVerticesData('color')!
  const spacing=(.95+.035*(index%3))*.033
  const tilt=[.0004,.0011,-.00045,.0009,.00025,-.0007][index]
  const lidDrop=[.0006,.0002,.0008,.0004,.0011,.00035][index]
  const crown:number[]=[]
  const hairline=[.085,.08,.091,.078,.083,.086][index]
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i],y=positions[i+1],z=positions[i+2]-.014
    const side=Math.abs(x)
    const brim=(helmet?.22:.04)*unit((y+.003)/.044)*unit((z-.07)/.05)
    const top=unit((y-hairline+5*x*x+.42*(.12-z)+.003*Math.cos(100*x+index))/.012)
    const nape=unit((.022-z)/.035)*unit((y+.046)/.029)
    const hair=Math.max(top,nape)*unit((.09-side)/.012)
    crown.push(hair)
    // Follow the sloping lash line on the fitted mesh. Work on the
    // original lid vertices so the shadow closes and reopens with them.
    const socket=(side/spacing-1)*.033
    const lids=unit((z-.101)/.009)*unit((.02-Math.abs(socket))/.006)*unit((.012-Math.abs(y-.016))/.006)
    const lash=.0206-23*(socket-.001)**2
    const shade=(1-brim)*(1-.12*unit((-.066-y)/.03))*(1-.48*lids*unit(1-Math.abs(y-lash)/.0018))
    for(let j=0;j<3;j++)colors[i/3*4+j]*=shade*(1-[.8,.822,.831][j]*hair)
    const scalp=helmet?0:hair
    const cheek=unit((z-.065)/.03)*Math.exp(-(((side-.044)/.018)**2+((y+.015)/.024)**2))
    // Pull the rear cut edge into the moving neck as the chin turns.
    const throat=unit((-.058-y)/.031)*unit((.087-z)/.052)
    const px=x*(1+.062*scalp-.31*throat)
    const py=y+.008*scalp+lids*(tilt*socket/.014-lidDrop*unit((y-.016)/.004))
    const pz=z*(1-.26*throat)+.11*scalp*(z-.04)+cheek*[.0016,.0032,.0003,.0023,.003,.001][index]
    const r=helmet&&y>.046?Math.max(1,Math.hypot(px/.106,(py-.046)/.11,(pz-.018)/.128)):1
    positions[i]=px/r
    positions[i+1]=.046+(py-.046)/r
    positions[i+2]=.018+(pz-.018)/r
  }
  const normals=new Float32Array(positions.length)
  VertexData.ComputeNormals(positions,mesh.getIndices()!,normals)
  mesh.setVerticesData('normal',normals)
  mesh.setVerticesData('position',positions,true)
  mesh.setVerticesData('color',colors)
  const skin=mesh.material as StandardMaterial
  const base=Color3.FromHexString(['#e8b998','#eabea2','#6a3f2b','#e8b998','#6a3f2b','#e8b998'][index])
  const target=Color3.FromHexString(skinTone(index,true))
  skin.diffuseColor=new Color3(target.r/base.r,target.g/base.g,target.b/base.b)
  skin.specularPower=36
  skin.specularColor=new Color3(.057,.047,.038)
  const track=makeEyes(mesh,index,spacing,helmet,quality==='Compact')
  tiedHair(mesh,index,helmet,quality,crown)
  return {mesh,positions:brows(mesh,index,quality==='Compact'),spacing,track}
}
