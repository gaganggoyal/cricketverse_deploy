import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import type { Scene } from '@babylonjs/core/scene'
import portraits from '@/data/portraits.json'
import { unit } from '@/game/flight'
import { playerHair } from './playerHair'
import { fittedPortrait } from './fittedPortrait'
import { cheekLift, eyeMotion, reflections, throatWeight } from './faceMotion'
import type { Quality } from '../arena/Picture'

// A player keeps the same head when bowling, batting or changing ends.
export function portraitId(name:string) {
  let n=2166136261
  for(const ch of name)n=Math.imul(n,16777619)^ch.charCodeAt(0)
  return (n>>>0)%portraits.length
}

export const portraitSkin=(index:number)=>portraits[index].skin
export function blinkAt(t:number,index:number){
  // The upper lid drops quickly, then returns more slowly. Use the match
  // clock alone so a slow-motion replay can seek across the blink.
  const offset=t-.072-.041*(index%4)
  const phase=unit(1-Math.abs(offset)/(offset<0?.007:.013))
  return phase*phase*(3-2*phase)
}
const skinBalance=[.085,.1,.14,.067,.12,.045]
const stubble=[0,.08,.047,.22,0,.13]

// Flares into the collar, narrows at the throat, then meets the underside
// of the jaw. Blend the paired neck muscles from the sternum to the ears.
export function playerNeck(scene:Scene) {
  const positions:number[]=[],indices:number[]=[],colors:number[]=[],normals:number[]=[]
  const rings=[
    [465,52,58,.66],[504,59,66,.84],[528,62,68,.95],[553,58,65,1],
    [573,55,63,.96],[590,54,63,.89],[608,55,62,.76],[635,57,60,.67],[660,54,55,.58]
  ]
  const count=32
  for(const [y,rx,rz,shade] of rings){
    for(let i=0;i<count;i++){
      const theta=2*Math.PI*(i/count-.5)
      const angle=.34+unit((y-511)/116)*1.16
      const muscle=Math.exp(-((Math.abs(theta)-angle)**2)/.056)
      const ridge=4*muscle+3*Math.exp(-((y-578)**2)/252-theta*theta/.14)
      const k=positions.length/3,next=k+(i===count-1?1-count:1)
      positions.push(Math.sin(theta)*(rx+ridge)*.001,y*.001,.006+Math.cos(theta)*(rz+ridge)*.001)
      const light=shade*(.969+.075*muscle)
      colors.push(light,light*.99,light*.97,1)
      if(k>=count)indices.push(k-count,k,next,next,next-count,k-count)
    }
  }
  VertexData.ComputeNormals(positions,indices,normals)
  const mesh=new Mesh('neck',scene)
  const data=new VertexData()
  Object.assign(data,{positions,indices,colors,normals})
  data.applyToMesh(mesh)
  return mesh
}

// These close-up meshes include eyes, hair and neck. The head rotates about
// the same gaze pivot as the other rigs. Positions are in quarter millimetres.
export function matchPortrait(scene:Scene,index:number,helmet:boolean,quality:Quality='Auto',women=false) {
  if(women){
    const {mesh,positions,spacing,track}=fittedPortrait(scene,index,helmet,quality)
    return animate(mesh,positions,positions.length,index,spacing,track)
  }
  const full=quality==='Full'
  const source=portraits[index]
  const mesh=new Mesh('head',scene),data=new VertexData()
  const points=source.positions.map(n=>n/4000)
  const normals=source.normals.map(n=>n/127)
  const tangents=full?source.tangents.map((n,i)=>i%4===3?n:n/127):[]
  const indices=source.indices.slice(),uvs=source.uvs.map(n=>n/4096)
  reflections(index,points,indices,uvs,normals,tangents)
  const positions=new Float32Array(points)
  const colors:number[]=[]
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i],y=positions[i+1],z=positions[i+2]
    if(helmet&&y>.046){
      // Compress only the hair above the temples under the rigid shell.
      const r=Math.hypot(x/.106,(y-.046)/.11,(z-.018)/.128)
      if(r>1){
        positions[i]=x/r
        positions[i+1]=.046+(y-.046)/r
        positions[i+2]=.018+(z-.018)/r
      }
    }
    if(i>=source.positions.length){
      colors.push(1.19,1.33,1.45,1)
      continue
    }
    const brim=(helmet?.25:.035)*unit((y+.004)/.051)*unit((z-.058)/.058)
    const jaw=.24*unit((-y-.063)/.049)*unit((.122-z)/.06)
    // The six source portraits were lit separately. Match their skin to
    // the same player's forearms and hands without tinting the hair.
    const mask=unit((y+.115)/.036)*unit((.094-y)/.044)*unit((z-.023)/.065)
    const cheek=unit(1-Math.abs(y+.01)/.035)*unit(1-Math.abs(Math.abs(x)-.044)/.032)
    const side=Math.abs(x)
    const chin=unit((-.063-y+11*x*x)/.024)*unit((z-.028)/.036)
    const lip=unit((.033-side)/.015)*unit(1-Math.abs(y+.041+6*x*x)/.009)
    const growth=stubble[index]*Math.max(chin,lip)*mask
    const temple=unit((side-.051)/.027)*unit((z-.031)/.044)
    const shade=(1-brim-jaw)*(1-mask*skinBalance[index])*(1-.114*temple)
    // Some maps have a cool baked-in light extending along the jaw from
    // the sideburn. Balance it across both cheeks, leaving the ear intact.
    const sideLight=unit((.104-z)/.026)*unit((.064-y)/.036)*unit((y+.104)/.035)*
      Math.max(unit((z-.024)/.025),unit((-.035-y)/.021)*unit((z+.024)/.031))
    const balance=sideLight*(index===2?1:index===1?.46:.32)
    colors.push(shade*(1-1.12*growth+.04*cheek)*(1-.34*balance),
      shade*(1-.85*growth-.052*cheek)*(1-.55*balance),
      shade*(1-.61*growth-.045*cheek)*(1-.62*balance),1)
  }
  data.positions=positions
  // Preserve the smooth normals shared across texture islands.
  data.normals=normals
  if(full)data.tangents=tangents
  data.indices=indices
  data.uvs=uvs
  data.colors=colors
  data.applyToMesh(mesh,true)
  const mat=new StandardMaterial('portrait',scene)
  const path='/arena/portrait-'+index+(full?'-hd':'')+'.webp'
  mat.diffuseTexture=scene.getTextureByName(path)??new Texture(path,scene,false,true,Texture.TRILINEAR_SAMPLINGMODE)
  if(full){
    const detail='/arena/portrait-'+index+'-normal.webp'
    mat.bumpTexture=scene.getTextureByName(detail)??new Texture(detail,scene,false,true,Texture.TRILINEAR_SAMPLINGMODE)
    mat.bumpTexture.gammaSpace=false
  }
  // Balance the cool studio light baked into the original albedo against
  // the unlit skin swatches used by the exposed arms and hands.
  mat.diffuseColor=new Color3(1.04,.938,.81)
  mat.specularPower=34
  mat.specularColor=new Color3(.059,.052,.045)
  mesh.material=mat
  const moveBeard=quality==='Compact'?undefined:playerHair(mesh,index,helmet,full)
  return animate(mesh,positions,source.positions.length,index,undefined,undefined,moveBeard)
}

function animate(mesh:Mesh,positions:Float32Array,faceLength:number,index:number,
  spacing?:number,track?:(look:number)=>void,moveBeard?:(joy:number)=>void){
  const lids:{offset:number,delta:number,rest:number}[]=[]
  const smile:{offset:number,x:number,y:number,z:number,dx:number,dy:number,dz:number}[]=[]
  const eyes:{offset:number,x:number,y:number,motion:NonNullable<ReturnType<typeof eyeMotion>>}[]=[]
  const throat:{offset:number,rest:Vector3,weight:number}[]=[]
  for(let i=0;i<positions.length;i+=3){
    const x=positions[i],y=positions[i+1],z=positions[i+2]
    const motion=eyeMotion(index,x,y,z,spacing)
    if(motion){
      eyes.push({offset:i,x,y,motion})
      if(motion.blink)lids.push({offset:i+1,delta:motion.blink,rest:y})
    }
    if(i>=faceLength)continue
    const weight=throatWeight(x,y,z)
    if(weight)throat.push({offset:i,rest:new Vector3(x,y,z),weight})
    const lift=cheekLift(x,y,z,index)
    if(lift)smile.push({offset:i,x,y,z,...lift})
  }
  let previous=0,grin=0,gaze=0,tension=0
  const rotation=Vector3.Zero(),scale=Vector3.One(),target=Vector3.Zero(),inverse=Quaternion.Identity()
  function expression(amount:number,joy:number,look=0,focus=0,head?:TransformNode){
    amount=unit(amount)
    joy=unit(joy)
    look=Math.max(-1,Math.min(1,look))
    focus=unit(focus)
    const turn=head?.rotation??Vector3.ZeroReadOnly,size=head?.scaling??Vector3.OneReadOnly
    if(!rotation.equals(turn)||!scale.equals(size)){
      // Express the spine's bind points in the rotating head's coordinates.
      // Work from rest every frame so seeks and changes of ends are exact.
      rotation.copyFrom(turn)
      scale.copyFrom(size)
      Quaternion.FromEulerVectorToRef(rotation,inverse).conjugateInPlace()
      for(const {offset,rest,weight} of throat){
        rest.multiplyToRef(scale,target).applyRotationQuaternionInPlace(inverse).divideInPlace(scale)
        Vector3.LerpToRef(rest,target,weight,target)
        target.toArray(positions,offset)
      }
    }else if(amount===previous&&joy===grin&&look===gaze&&focus===tension)return
    previous=amount
    if(gaze!==look)track?.(look)
    gaze=look
    tension=focus
    const narrow=(.19*focus+.23*joy)*(1-amount)
    const raise=joy*(1-amount)
    for(const {offset,x,y,motion:m} of eyes){
      positions[offset]=x+m.look*look+m.gather*focus
      positions[offset+1]=y+m.blink*amount+m.narrow*narrow+m.raise*raise+m.furrow*focus+m.lift*joy
    }
    if(grin!==joy){
      grin=joy
      moveBeard?.(joy)
      for(const {offset,x,y,z,dx,dy,dz} of smile){
        positions[offset]=x+dx*joy
        positions[offset+1]=y+dy*joy
        positions[offset+2]=z+dz*joy
      }
    }
    mesh.updateVerticesData('position',positions)
  }
  return {mesh,lids,expression,blink:(amount:number)=>expression(amount,0)}
}
