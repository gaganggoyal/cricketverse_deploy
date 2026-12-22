import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Vector3 as V } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import portraits from '@/data/portraits.json'
import { unit } from '@/game/flight'

// Each tapered strip represents a small lock. Grow it from a point on the
// fitted scalp, following the local surface and its painted parting. The
// underlying textured head supplies density between the individual locks.
const styles = [
  ['#252326', -.80], ['#302f36', .46], ['#211f20', 0],
  ['#3d332e', .78], ['#232122', -.83], ['#70523e', -.94]
] as const
const cache = new Map<string, VertexData>()

function groom(index:number, helmet:boolean, full:boolean) {
  const source = portraits[index]
  const [tint, parting] = styles[index]
  let seed = 71 + index
  const random = () => ((seed = (Math.imul(seed,1664525)+1013904223)>>>0) / 4294967296)
  const positions:number[]=[], normals:number[]=[], colors:number[]=[], indices:number[]=[]
  const xyz = (i:number) => V.FromArray(source.positions,i*3).scale(.00025)
  const normal = (i:number) => V.FromArray(source.normals,i*3).normalize()
  const cropped = index===2
  function grow(region:number[],beard:boolean) {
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
        const n=na.add(nb.scale(u)).add(nc.scale(v)).normalize()
        const top=unit((root.y-.055)*19)
        const wave=Math.sin(root.x*135+root.z*71)*.21
        const scatter=(random()-.5)*(cropped?1.7:.46)
        const direction=beard?new V(-root.x*5+scatter,-1,.18):
          new V(parting*top+wave+scatter,top*1.5-.88,-.72-scatter)
        direction.subtractInPlace(n.scale(V.Dot(n,direction))).normalize()
        if(direction.lengthSquared()<.99)continue
        const side=V.Cross(n,direction).normalize()
        const length=(beard?.007:cropped?.006:.011+.012*top)*(.72+.55*random())
        const width=(full?.00094:.0013)*(.64+.63*random())*(beard?.62:1)
        const rise=(beard?.0014:cropped?.0026:.0025+.002*top)*(.56+.65*random())
        const shade=(.69+random()*.64)*(1+wave*.54)
        const k=positions.length/3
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
  const data=new VertexData()
  data.positions=new Float32Array(positions)
  data.normals=new Float32Array(normals)
  data.colors=new Float32Array(colors)
  data.indices=new Uint16Array(indices)
  return data
}

export function playerHair(head:Mesh,index:number,helmet:boolean,full:boolean) {
  if(helmet&&!portraits[index].beard.length)return
  const key=[index,helmet,full].join('/')
  let data=cache.get(key)
  if(!data){
    data=groom(index,helmet,full)
    cache.set(key,data)
  }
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
}
