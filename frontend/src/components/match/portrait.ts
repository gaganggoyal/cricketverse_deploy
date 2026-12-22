import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import type { Scene } from '@babylonjs/core/scene'
import portraits from '@/data/portraits.json'
import { unit } from '@/game/flight'
import { playerHair } from './playerHair'
import type { Quality } from '../arena/Picture'

// A player keeps the same head when bowling, batting or changing ends.
export function portraitId(name:string) {
  let n=2166136261
  for(const ch of name)n=Math.imul(n,16777619)^ch.charCodeAt(0)
  return (n>>>0)%portraits.length
}

export const portraitSkin=(index:number)=>portraits[index].skin
export const blinkAt=(t:number,index:number)=>unit(1-Math.abs(t-.072-.041*(index%4))/.009)
const skinBalance=[.085,.1,.14,.067,.12,.045]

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
export function matchPortrait(scene:Scene,index:number,helmet:boolean,quality:Quality='Auto') {
  const full=quality==='Full'
  const source=portraits[index]
  const mesh=new Mesh('head',scene),data=new VertexData()
  const positions=Float32Array.from(source.positions,n=>n/4000)
  const colors:number[]=[],lids:{offset:number,delta:number,rest:number}[]=[]
  const smile:{offset:number,x:number,y:number,dx:number,dy:number}[]=[]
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
    // The diffuse atlas already contains the eyes. Fold the actual eyelid
    // vertices toward the lower lid. Rewind always starts from the rest pose.
    const dx=Math.abs(Math.abs(x)-.034),dy=y-.014
    if(z>.096&&dx<.025&&Math.abs(dy)<.018){
      const w=unit((.025-dx)/.011)*unit((.018-Math.abs(dy))/.011)
      lids.push({offset:i+1,delta:-dy*.94*w,rest:y})
    }
    // Pull each lip corner out and up a few millimetres, tapering into
    // the cheek. Leave the jaw, eyelid vertices and helmet untouched.
    if(z>.077&&y<-.005&&y>-.091){
      const side=Math.abs(x)
      const corner=Math.exp(-(((side-.026)/.016)**2+((y+.052)/.019)**2))
      const cheek=Math.exp(-(((side-.044)/.021)**2+((y+.026)/.017)**2))
      const weight=unit((z-.077)/.024)*unit((-.005-y)/.015)*unit(side/.015)
      if(weight*(corner+cheek)>.002)smile.push({offset:i,x,y,
        dx:Math.sign(x)*.004*corner*weight,dy:(.0065*corner+.003*cheek)*weight})
    }
    const brim=(helmet?.28:.04)*unit((y+.013)/.055)*unit((z-.058)/.058)
    const jaw=.24*unit((-y-.063)/.049)*unit((.122-z)/.06)
    // The six source portraits were lit separately. Match their skin to
    // the same player's forearms and hands without tinting the hair.
    const mask=unit((y+.115)/.036)*unit((.094-y)/.044)*unit((z-.023)/.065)
    const cheek=unit(1-Math.abs(y+.01)/.035)*unit(1-Math.abs(Math.abs(x)-.044)/.032)
    const shade=(1-brim-jaw)*(1-mask*skinBalance[index])
    colors.push(shade,shade*(1-.049*cheek),shade*(1-.034*cheek),1)
  }
  data.positions=positions
  // Preserve the smooth normals shared across texture islands.
  data.normals=source.normals.map(n=>n/127)
  if(full)data.tangents=source.tangents.map((n,i)=>i%4===3?n:n/127)
  data.indices=source.indices
  data.uvs=source.uvs.map(n=>n/4096)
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
  mat.specularPower=25
  mat.specularColor=new Color3(.035,.029,.024)
  mesh.material=mat
  if(quality!=='Compact')playerHair(mesh,index,helmet,full)
  let previous=0,grin=0
  function expression(amount:number,joy:number){
    if(amount===previous&&joy===grin)return
    previous=amount
    for(const {offset,rest,delta} of lids)positions[offset]=rest+delta*amount
    if(grin!==joy){
      grin=joy
      for(const {offset,x,y,dx,dy} of smile){
        positions[offset]=x+dx*joy
        positions[offset+1]=y+dy*joy
      }
    }
    mesh.updateVerticesData('position',positions)
  }
  return {mesh,lids,expression,blink:(amount:number)=>expression(amount,0)}
}
