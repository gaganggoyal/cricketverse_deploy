import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import portraits from '@/data/portraits.json'
import { unit } from '@/game/flight'
import { cheekLift, throatWeight } from './faceMotion'
import type { Quality } from '../arena/Picture'

// Each tapered strip represents a small lock. Grow it from a point on the
// fitted scalp, following the local surface and its painted parting. The
// underlying textured head supplies density between the individual locks.
const styles = [
  ['#252326', -.80], ['#302f36', .46], ['#211f20', 0],
  ['#3d332e', .78], ['#232122', -.83], ['#70523e', -.94]
] as const
const cache = new Map<string, ReturnType<typeof groom>>()

function groom(index:number, helmet:boolean, full:boolean) {
  const source = portraits[index]
  const [tint, parting] = styles[index]
  let seed = 71 + index
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296)
  const positions:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[]
  const whiskers:{offset:number,dx:number,dy:number,dz:number}[]=[]
  const xyz = (i:number) => V.FromArray(source.positions,i*3).scale(.00025)
  const normal = (i:number) => V.FromArray(source.normals,i*3).normalize()
  const cropped = index===2
  function grow(region:number[],beard:boolean,moustache=false) {
    const color = Color3.FromHexString(beard?'#231e1c':tint)
    for(const face of region){
      const [a,b,c] = source.indices.slice(3*face,3*face+3)
      // The beard moves with the jaw. End the trim before the skin blends
      // into the spine so rigid hairs cannot detach on a deep head tilt.
      if(beard&&[a,b,c].some(i=>{
        const {x,y,z}=xyz(i)
        return throatWeight(x,y,z)>0
      }))continue
      const p=xyz(a), ab=xyz(b).subtract(p), ac=xyz(c).subtract(p)
      const na=normal(a), nb=normal(b).subtract(na), nc=normal(c).subtract(na)
      const area=V.Cross(ab,ac).length()*.5
      const count=Math.floor(area*(full?44000:18000)*(beard?1.4:1)+random())
      for(let i=0;i<count;i++){
        let u=random(), v=random()
        if(u+v>1){u=1-u;v=1-v}
        const root=p.add(ab.scale(u)).add(ac.scale(v))
        if(moustache){
          // Follow the arch above the lip without darkening the mouth.
          const arch=root.y+(index===0?.031:.035)+20*root.x**2
          if(Math.abs(arch)>(index===0?.007:.0048)||Math.abs(root.x)>.028||root.z<.103)continue
        }
        const n=na.add(nb.scale(u)).add(nc.scale(v)).normalize()
        const top=unit((root.y-.055)*19)
        const crest=unit((root.z-.038)/.065)*unit((root.y-.073)/.031)
        const fade=unit(1-(root.y+.01)/.091)*unit((Math.abs(root.x)-.058)/.017)
        const wave=Math.sin(root.x*135+root.z*71)*(index===1||index===3?.46:.21)
        const scatter=(random()-.5)*(cropped?1.7:.46)
        const direction=moustache?new V(Math.sign(root.x)*1.4+scatter,-1,.09):
          beard?new V(-root.x*5+scatter,-1,.18):
          new V(parting*top+wave+scatter,top*1.5-.88+crest*.5,-.72-scatter)
        direction.subtractInPlace(n.scale(V.Dot(n,direction))).normalize()
        if(direction.lengthSquared()<.99)continue
        const side=V.Cross(n,direction).normalize()
        // A short side taper blends into the longer combed crown. The
        // longer beard retains length below the jaw but trims the sides.
        const trim=moustache?.004:beard?(index===0?.011:.006)*(.62+.38*unit((-root.y-.048)/.052)):
          cropped?.0045:(.010+.012*top+.003*crest)*(1-.58*fade)
        const length=trim*(.72+.55*random())
        const width=(full?.00094:.0013)*(.64+.63*random())*(beard?.62:1)
        const rise=(beard?.0014:cropped?.0026:(.0025+.003*top+.003*crest)*(1-.68*fade))*(.56+.65*random())
        const shade=(.69+random()*.64)*(1+wave*.54)*(beard?1.12:1+.12*crest)
        const k=positions.length/3
        const lift=beard&&cheekLift(root.x,root.y,root.z,index)
        if(lift)whiskers.push({offset:positions.length,...lift})
        const point=(t:number,offset:number,height:number,light:number)=>{
          const vertex=root.add(direction.scale(length*t)).add(side.scale(width*offset)).add(n.scale(height))
          const facing=n.add(side.scale(offset*.27)).add(direction.scale(.24*(t-.56))).normalize()
          positions.push(vertex.x,vertex.y,vertex.z)
          normals.push(facing.x,facing.y,facing.z)
          const scale=shade*light
          colors.push(color.r*scale,color.g*scale,color.b*scale,1)
        }
        point(0,-1,-.00045,.62)
        point(0,1,-.00045,.62)
        point(.46,-.77,rise,1.12)
        point(.46,.77,rise,.98)
        point(1,scatter,rise*.35-length*length/.23,1.03)
        indices.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4)
      }
    }
  }
  if(!helmet)grow(source.crown,false)
  grow(source.beard,true)
  if(source.beard.length){
    const upperLip=[]
    for(let i=0;i<source.indices.length;i+=3){
      const v=xyz(source.indices[i])
      if(v.z>.087&&Math.abs(v.x)<.042&&v.y<-.011&&v.y>-.069)upperLip.push(i/3)
    }
    grow(upperLip,true,true)
  }
  const data=new VertexData()
  data.positions=new Float32Array(positions)
  data.normals=new Float32Array(normals)
  data.colors=new Float32Array(colors)
  data.indices=new Uint16Array(indices)
  return {data,whiskers}
}

function attachHair(head:Mesh,data:VertexData) {
  const scene=head.getScene()
  const hair=new Mesh('hair',scene)
  data.applyToMesh(hair)
  const material=scene.getMaterialByName('hair fibres')??new StandardMaterial('hair fibres',scene)
  if(material instanceof StandardMaterial){
    material.specularColor=new Color3(.066,.059,.053)
    material.specularPower=32
  }
  hair.material=material
  hair.parent=head
  return hair
}

export function playerHair(head:Mesh,index:number,helmet:boolean,full:boolean) {
  if(helmet&&!portraits[index].beard.length)return
  const key=[index,helmet,full].join('/')
  let style=cache.get(key)
  if(!style){
    style=groom(index,helmet,full)
    cache.set(key,style)
  }
  const {data,whiskers}=style
  const hair=attachHair(head,data)
  if(!whiskers.length)return
  // Share the immutable groom, but each player has his own expression.
  // All five points of a lock follow its root as the lip and cheek lift.
  const rest=data.positions!,positions=new Float32Array(rest)
  hair.setVerticesData('position',positions,true)
  return (joy:number)=>{
    for(const {offset,dx,dy,dz} of whiskers){
      for(let i=offset;i<offset+15;i+=3){
        positions[i]=rest[i]+dx*joy
        positions[i+1]=rest[i+1]+dy*joy
        positions[i+2]=rest[i+2]+dz*joy
      }
    }
    hair.updateVerticesData('position',positions)
  }
}

// A tied style clears the collar and helmet even when the wearer looks
// over one shoulder. Sweep the roots back from the fitted hairline and
// gather the lengths behind the ears. Each profile keeps its own wrap.
const tiedStyles=new Map<string,VertexData>()
const hairTints=['#332521','#5a3623','#201c20','#302223','#241d1e','#473027']
export function tiedHair(head:Mesh,index:number,helmet:boolean,quality:Quality,crown:number[]) {
  const key=[index,helmet,quality].join('/')
  const saved=tiedStyles.get(key)
  if(saved)return attachHair(head,saved)
  const positions:number[]=[],indices:number[]=[],colors:number[]=[],normals:number[]=[]
  const compact=quality==='Compact',full=quality==='Full'
  const count=compact?16:full?40:24
  const tint=Color3.FromHexString(hairTints[index])
  const ribbon=Color3.FromHexString(index%2?'#382646':'#202839')
  const height=helmet?-66:[30,6,47,18,-8,34][index]
  const radius=(helmet?32:41)+[0,4,-4,2,-1,3][index]
  // Each ring gives depth, height, horizontal and vertical radius in mm.
  const rings=[
    [20,0,56,49],[52,helmet?-17:height*.65,59,47],[75,helmet?-42:height*.86,46,36],
    [89,helmet?-57:height,32,28],[96,height,23,22],[97,height,24,23,1],
    [105,height,23,22,1],[106,height,22,20],
  ]
  const layers=compact?6:full?13:10
  for(let j=0;j<=layers;j++){
    const t=j/layers
    const angle=-.96+t*2.53
    const r=radius*Math.cos(angle)
    rings.push([107+radius*.79*(Math.sin(angle)+.82),height+9*Math.sin(2*t),r,r*.94])
  }
  for(let row=0;row<rings.length;row++){
    const [depth,y,rx,ry,tie]=rings[row]
    const twist=Math.max(0,(row-7)/layers)
    for(let i=0;i<count;i++){
      const a=2*Math.PI*i/count
      const lock=3*a+index-twist*7
      const ridge=Math.sin(a*13-9*twist+index)
      const r=tie?1:1+.072*Math.sin(lock)+.026*ridge
      const shade=tie?1:.92+.21*ridge+.18*Math.sin(lock)+.16*Math.sin(a*23+twist*14)
      const color=tie?ribbon:tint
      const k=positions.length/3,next=i===count-1?k-count+1:k+1
      positions.push(rx*r*Math.cos(a)*.001,(y+ry*r*Math.sin(a))*.001,-depth*.001)
      colors.push(color.r*shade,color.g*shade,color.b*shade,1)
      if(row)indices.push(k,k-count,next,next,k-count,next-count)
    }
  }
  VertexData.ComputeNormals(positions,indices,normals)
  if(!helmet&&!compact){
    const faces=head.getIndices()!,p=head.getVerticesData('position')!,n=head.getVerticesData('normal')!
    let seed=1261+index
    const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i],b=faces[i+1],c=faces[i+2]
      const density=(crown[a]+crown[b]+crown[c])/3
      if(density<.52)continue
      const root=V.FromArray(p,3*a)
      const u=V.FromArray(p,3*b).subtract(root),v=V.FromArray(p,3*c).subtract(root)
      const area=V.Cross(u,v).length()*.5
      const locks=Math.floor(area*density*(full?25000:11000)+random())
      for(let j=0;j<locks;j++){
        const s=Math.sqrt(random()),t=s*random()
        const point=root.add(u.scale(s-t)).add(v.scale(t))
        const out=V.FromArray(n,3*a).scale(1-s).add(V.FromArray(n,3*b).scale(s-t))
          .add(V.FromArray(n,3*c).scale(t)).normalize()
        const crest=unit((point.z-.04)/.07)*unit((point.y-.053)/.022)
        const wave=Math.sin(point.x*151+point.z*54+index)
        const flow=new V(-point.x*5+crest*(styles[index][1]+.19*wave)+random()*.4-.2,
          (height*.001-point.y)*8+crest*1.26,-1)
        flow.subtractInPlace(out.scale(V.Dot(out,flow))).normalize()
        const side=V.Cross(out,flow).normalize().scale(full?.00096:.00148)
        const k=positions.length/3
        // Pull the front locks close to the hairline, reserving height
        // and lighter ridges for the gathered hair behind the crown.
        const shade=(.74+random()*.46+.074*wave)*(1-.29*crest)
        const length=.012+.016*random(),rise=(.002+.003*random())*(1-.48*crest)
        const vertex=(at:number,across:number,offset:number,light:number)=>{
          const pos=point.add(flow.scale(length*at)).add(side.scale(across)).add(out.scale(offset))
          positions.push(pos.x,pos.y,pos.z)
          normals.push(out.x,out.y,out.z)
          colors.push(tint.r*shade*light,tint.g*shade*light,tint.b*shade*light,1)
        }
        vertex(0,-1,-.0004,.72)
        vertex(0,1,-.0004,.72)
        vertex(.5,-.75,rise,1.12)
        vertex(.5,.75,rise,.92)
        vertex(1,0,-length*length/.23,1)
        indices.push(k,k+1,k+2,k+2,k+1,k+3,k+2,k+3,k+4)
      }
    }
  }
  const data=new VertexData()
  data.positions=new Float32Array(positions)
  data.normals=new Float32Array(normals)
  data.colors=new Float32Array(colors)
  data.indices=new Uint16Array(indices)
  tiedStyles.set(key,data)
  return attachHair(head,data)
}
