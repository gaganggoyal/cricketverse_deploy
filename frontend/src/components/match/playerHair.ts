import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import portraits from '@/data/portraits.json'
import { unit } from '@/game/flight'
import { cheekLift } from './faceMotion'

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
  const whiskers:{offset:number,dx:number,dy:number}[]=[]
  const xyz = (i:number) => V.FromArray(source.positions,i*3).scale(.00025)
  const normal = (i:number) => V.FromArray(source.normals,i*3).normalize()
  const cropped = index===2
  function grow(region:number[],beard:boolean,moustache=false) {
    const color = Color3.FromHexString(beard?'#231e1c':tint)
    for(const face of region){
      const [a,b,c] = source.indices.slice(3*face,3*face+3)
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
        const lift=beard&&cheekLift(root.x,root.y,root.z)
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

export function playerHair(head:Mesh,index:number,helmet:boolean,full:boolean) {
  if(helmet&&!portraits[index].beard.length)return
  const key=[index,helmet,full].join('/')
  let style=cache.get(key)
  if(!style){
    style=groom(index,helmet,full)
    cache.set(key,style)
  }
  const {data,whiskers}=style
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
  if(!whiskers.length)return
  // Share the immutable groom, but each player has his own expression.
  // All five points of a lock follow its root as the lip and cheek lift.
  const rest=data.positions!,positions=new Float32Array(rest)
  hair.setVerticesData('position',positions,true)
  return (joy:number)=>{
    for(const {offset,dx,dy} of whiskers){
      for(let i=offset;i<offset+15;i+=3){
        positions[i]=rest[i]+dx*joy
        positions[i+1]=rest[i+1]+dy*joy
      }
    }
    hair.updateVerticesData('position',positions)
  }
}
