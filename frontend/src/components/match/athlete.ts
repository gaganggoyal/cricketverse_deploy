import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { broadcastTexture } from './broadcastTexture'
import hair from '@/data/hair.json'
import type { Scene } from '@babylonjs/core/scene'
import face from '@/data/face.json'
import frames from '@/data/stride.json'
import { lerp, unit } from '@/game/flight'

// Linear interpolation between samples of CMU run 09_01. Local +Z is forward.
// Advance by distance so a replay, a speed change and the first take agree.
export function runningPose(metres:number) {
  const key=(metres/2.896%1+1)%1*frames.length
  const from=Math.floor(key), a=frames[from], b=frames[(from+1)%frames.length]
  return (leg:number,joint:number)=>{
    const k=leg*21+joint*3
    const coord=(i:number)=>lerp(a[k+i],b[k+i],key-from)*.001
    return new Vector3(coord(0),coord(1)+.035,coord(2))
  }
}

function surface(scene:Scene,name:string,positions:number[],source:typeof face,colors?:number[]) {
  const data=new VertexData(), mesh=new Mesh(name,scene)
  data.positions=positions
  data.indices=source.indices
  data.uvs=source.uvs.map(value=>value/4096)
  if(colors)data.colors=colors
  data.normals=[]
  VertexData.ComputeNormals(positions,source.indices,data.normals)
  data.applyToMesh(mesh)
  return mesh
}

// Tint the same skin samples for exposed arms, hands, neck and face.
const samples=['#d3a58c','#e5af91','#643c28']
const fittedSamples=['#e8b998','#eabea2','#6a3f2b']
const complexions=[
  [0,'#b77854','#bd815f'],[1,'#dc9875','#d59d82'],[2,'#774832','#704431'],
  [0,'#cc9168','#d49473'],[2,'#51301e','#573123']
] as const

export function skinTone(index:number,women:boolean):string {
  return complexions[index%complexions.length][women?2:1]
}

// Sample the fitted chin and cheeks in proportion to triangle area. Each
// tapered hair shares the root's UV and the skin material, so facial hair
// travels with the head without an extra draw call or a transparent shell.
function facialHair(positions:number[],colors:number[],density:number[],profile:number){
  const indices=face.indices.slice(),uvs=face.uvs.slice()
  let seed=2351+profile*311
  const sample=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const length=[.006,.002,0,.009,.004][profile]
  for(let k=0;k<face.indices.length;k+=3){
    const a=indices[k],b=indices[k+1],c=indices[k+2]
    const amount=(density[a]+density[b]+density[c])/3
    if(amount<.15)continue
    const p=Vector3.FromArray(positions,a*3)
    const u=Vector3.FromArray(positions,b*3).subtract(p)
    const v=Vector3.FromArray(positions,c*3).subtract(p)
    const out=Vector3.Cross(v,u)
    const count=Math.floor(out.length()*74000*amount+sample())
    if(!count)continue
    out.normalize()
    for(let j=0;j<count;j++){
      const s=Math.sqrt(sample()),t=sample()
      const root=p.add(u.scale(s*(1-t))).add(v.scale(s*t))
      const moustache=root.y>-.06&&Math.abs(root.x)<.032
      const size=length*(.5+sample()*.7)*(moustache?.65:1)
      const direction=new Vector3((moustache?Math.sign(root.x)*.45:0)+sample()*.52-.26,-1,-.24)
      direction.addInPlace(out.scale(.66)).normalize()
      const tangent=Vector3.Cross(direction,out).normalize().scale(.00032+sample()*.00051)
      const base=root.add(out.scale(.00038)),tip=base.add(direction.scale(size))
      const start=positions.length/3
      for(const point of [base.subtract(tangent),base.add(tangent),tip]){
        positions.push(point.x,point.y,point.z)
        uvs.push(face.uvs[2*a],face.uvs[2*a+1])
        const light=(profile===1?.32:.13)+sample()*.24
        colors.push(light,light*.92,light*.85,1)
      }
      indices.push(start,start+2,start+1)
    }
  }
  return {positions,indices,uvs}
}

// The original head uses millimetres. Vary the jaw, eyebrows, cheeks
// and bridge independently, keeping eye sockets aligned with the gaze rig.
export function sculpt(scene:Scene,index:number,women:boolean,detail=true,fitted=false) {
  const profile=index%5
  const width=(women?.95:1)+.035*(index%3)
  const chin=(women?[.94,1.03,1,.96,1.01]:[1.225,1.12,1.17,1.065,1.26])[profile]
  const hairline=[68,57,70,59,66][profile]
  const beardLevel=women?0:[.86,.44,0,.91,.67][profile]
  const jawLength=women?0:[5,9,3,11,6][profile]
  const noseLength=[2,5,-2,3,0][profile]
  const soft=(n:number)=>unit(n)**2*(3-2*unit(n))
  const patch=(x:number,y:number)=>Math.exp(-x*x-y*y)
  const positions:number[]=[],colors:number[]=[],density:number[]=[]
  for(let i=0;i<face.positions.length;i+=3) {
    const x=face.positions[i],y=face.positions[i+1],z=face.positions[i+2]
    const side=Math.abs(x),front=soft((z-80)/29)
    const lips=front*patch(x/25,(y+51)/10)
    const hair=Math.max(soft((y-hairline-.31*z+.004*x*x)/8),soft((-z-20)/15)*soft((y+29)/15))
    const brow=front*soft((side-9)/9)*soft((58-side)/10)*soft((7-Math.abs(y-35+.009*(side-30)**2))/4)
    const sockets=front*patch((side-33)/23,(y-17)/14)
    const cheek=front*patch((side-48)/20,(y+13)/25)
    const nose=front*patch((side-10)/5,(y+29)/5)
    const jaw=soft((-y-24)/61)*soft((z-5)/68)
    const whiskers=front*soft((33-side)/11)*soft((8-Math.abs(y+40+.012*x*x))/5)
    const stubble=soft((-y-60+.012*x*x)/12)*soft((z-16)/28)
    const sideburn=soft((side-58)/11)*soft((35-y)/24)*soft((z-36)/31)*soft((105-z)/25)
    const beard=beardLevel*Math.max(whiskers,stubble,sideburn)
    density.push(beard)
    const shade=.17*front*soft((y+5)/35)
    const occlusion=1-.09*jaw-.22*sockets-.32*nose-.12*soft((side-72)/10)-shade
    // Fitted close-ups have a separate hairline and moving brow geometry.
    const light=occlusion*(fitted?1:1-.76*Math.max(hair,brow))*(1-.86*beard)
    const bridge=front*patch(x/13,(y+14)/22)
    const ridge=front*patch((side-31)/26,(y-34)/10)
    const relief=women?0:4*ridge+6*jaw+2*cheek
    // Tuck the cut edge of the throat inside the animated neck, even
    // when the player turns their head across the leading shoulder.
    const throat=soft((-y-74)/36)*soft((95-z)/36)
    positions.push(x*width*lerp(1,chin,jaw)*(1-.41*throat)/1000,(y-jaw*jawLength)/1000,
      (z*(1-.56*throat)+relief+bridge*noseLength-1.8*lips)/1000)
    // The diffuse maps already contain lip pigment. Keep it muted in sunlight.
    colors.push(light*(1+.04*cheek-.15*lips),light*(1+.04*lips-.025*cheek),light*(1+.065*lips),1)
  }
  const source=detail&&beardLevel?facialHair(positions,colors,density,profile):face
  const head=surface(scene,'head',positions,source,colors)
  const variant=complexions[index%complexions.length][0]
  const path='/arena/face-'+(women?'f':'m')+variant+'.webp'
  const target=Color3.FromHexString(skinTone(index,women))
  const material=new StandardMaterial('complexion',scene)
  material.diffuseColor=target
  broadcastTexture(material,path,texture=>{
    const base=Color3.FromHexString((fitted?fittedSamples:samples)[variant])
    material.diffuseTexture=texture
    material.diffuseColor=new Color3(target.r/base.r,target.g/base.g,target.b/base.b)
  })
  material.specularColor=new Color3(.035,.028,.024)
  material.specularPower=24
  head.material=material
  return head
}

// The source cards are fitted to a taller avatar. Lower the hairline
// to just above the temples and follow the head's width variation.
export function shortHair(scene:Scene,index:number):Mesh {
  const width=1.025+.035*(index%3)
  const positions=hair.positions.map((mm,i)=>
    (i%3===0?mm*width:i%3===1?mm-80:mm-6)*.001)
  const mesh=surface(scene,'short hair',positions,hair)
  const mat=new StandardMaterial('strands',scene)
  mat.diffuseColor=Color3.FromHexString('#2d211f')
  broadcastTexture(mat,'/arena/short.webp',texture=>{
    texture.hasAlpha=true
    mat.diffuseColor=Color3.White()
    mat.diffuseTexture=texture
  })
  mat.transparencyMode=StandardMaterial.MATERIAL_ALPHATEST
  mat.alphaCutOff=.42
  mat.backFaceCulling=false
  mat.twoSidedLighting=true
  mat.specularColor=new Color3(.046,.042,.039)
  mesh.material=mat
  return mesh
}
