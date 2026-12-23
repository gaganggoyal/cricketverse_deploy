import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import type { Scene } from '@babylonjs/core/scene'

function panel(scene:Scene,name:string,width:number,height:number,level:number){
  const map=new DynamicTexture(name,{width,height},scene,true)
  const ctx=map.getContext() as CanvasRenderingContext2D
  const size=map.getSize()
  ctx.scale?.(size.width/width,size.height/height)
  const material=new StandardMaterial(name,scene)
  material.disableLighting=true
  material.emissiveColor=Color3.Black()
  material.emissiveTexture=map
  map.level=level
  const rect=(colour:string,x:number,y:number,w:number,h:number)=>{
    ctx.fillStyle=colour
    ctx.fillRect(x,y,w,h)
  }
  return {map,material,ctx,rect}
}

// Dark, stationary slats behind each arm of the bowler keep the white
// ball legible. The camera at z=-67 remains in front of the near screen.
function sightscreens(scene:Scene,night:boolean){
  const {map,material,rect}=panel(scene,'sightscreen',256,128,night?.8:1)
  rect('#576476',0,0,256,128)
  rect('#0a101a',2,2,252,124)
  for(let i=0;i<18;i++){
    rect(i%2?'#17212d':'#151f2b',3+14*i,3,13,121)
    rect('#212d3a',3+14*i,3,1,121)
  }
  rect('#303d4e',0,123,256,3)
  map.update()
  for(const side of [-1,1]){
    const screen=CreatePlane('sightscreen',{width:9.2,height:5.2},scene)
    screen.material=material
    screen.isPickable=false
    screen.position.set(0,2.6,68.2*side)
    screen.rotation.y=side>0?0:Math.PI
  }
}

export function boards(scene:Scene,night:boolean){
  sightscreens(scene,night)
  const {map,material,ctx,rect}=panel(scene,'perimeter',2048,64,night?.76:.94)
  // Dynamic textures clamp by default, stretching the final column over
  // every repeat after the first panel group.
  map.wrapU=Texture.WRAP_ADDRESSMODE
  const panels=[
    ['QUICKCRIC','#102452','#baff53'],
    ['HIT FOR SIX','#007475','#f3ffff'],
    ['QUICKCRIC','#baff53','#101e45'],
    ['PLAY THE GAME','#2939a5','#ffffff'],
  ]
  rect('#091423',0,0,2048,64)
  ctx.font='italic 900 44px Arial, sans-serif'
  ctx.textAlign='center'
  panels.forEach(([text,bg,ink],i)=>{
    const x=i*512
    rect(bg,x+1,2,510,60)
    for(const edge of [x+16,x+454])for(let j=0;j<3;j++){
      rect(ink,edge+12*j,32-6*j,8,16+6*j)
    }
    ctx.fillStyle=ink
    ctx.fillText(text,x+256,48,380)
  })
  map.update()

  // Batch the boundary and both upper ribbons into one inward-facing
  // mesh. Keep each band inside the terrace and use whole repeats at the
  // join so the copy reads left to right from anywhere on the pitch.
  const positions:number[]=[],normals:number[]=[],uvs:number[]=[],indices:number[]=[]
  const steps=128
  for(const [radius,y,height,repeat,offset] of [
    [69.15,0,1.04,13,0],
    [75.72,9.1,1.23,12,.35],
    [78.42,18.02,1.23,13,.68],
  ]){
    for(let i=0;i<=steps;i++){
      const angle=2*Math.PI*i/steps,s=Math.sin(angle),c=Math.cos(angle)
      const u=offset+repeat*i/steps
      const k=positions.length/3
      positions.push(radius*s,y,radius*c,radius*s,y+height,radius*c)
      normals.push(-s,0,-c,-s,0,-c)
      uvs.push(u,0,u,1)
      if(i)indices.push(k-2,k,k+1,k-2,k+1,k-1)
    }
  }
  const ribbon=new Mesh('perimeter',scene)
  const data=new VertexData()
  data.positions=positions
  data.normals=normals
  data.uvs=uvs
  data.indices=indices
  data.applyToMesh(ribbon)
  ribbon.material=material
  ribbon.isPickable=false
  // Move about half a metre per second without repainting the texture.
  return (seconds:number)=>{ map.uOffset=seconds/72%1 }
}
