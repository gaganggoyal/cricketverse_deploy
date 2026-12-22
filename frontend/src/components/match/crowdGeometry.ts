import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import type { Scene } from '@babylonjs/core/scene'

// Local +Y points up and -Z faces the pitch. Bake shading and small details
// into the shared geometry, then tint each copy with its own instance colour.
type Ring = [y:number,width:number,depth:number,light:number,z?:number]
export function crowdPart(scene:Scene,name:string) {
  const positions:number[]=[],indices:number[]=[],colors:number[]=[]
  function point(x:number,y:number,z:number,value:number) {
    positions.push(x,y,z)
    colors.push(value,value,value,1)
    return positions.length/3-1
  }
  function profile(sides:number,rings:Ring[],cap?:number,offset=0) {
    const start=positions.length/3
    rings.forEach(([y,w,d,shade,z=0],row)=>{
      for(let i=0;i<sides;i++){
        const a=(i+offset)*2*Math.PI/sides
        const k=point(w*Math.sin(a),y,d*Math.cos(a)+z,shade)
        const next=start+row*sides+(i+1)%sides
        if(row)indices.push(k-sides,k,next,next,next-sides,k-sides)
      }
    })
    if(cap!==undefined){
      const tip=point(0,cap,0,1)
      for(let i=0;i<sides;i++)indices.push(tip-sides+i,tip,tip-sides+(i+1)%sides)
    }
  }
  function rectangle(x:number,y:number,w:number,h:number,z:number,shade:number) {
    const k=point(x,y,z,shade)
    point(x+w,y,z,shade);point(x+w,y+h,z,shade);point(x,y+h,z,shade)
    indices.push(k,k+1,k+2,k,k+2,k+3)
  }

  if(name==='jersey'){
    // Lower section extends through the bench as a seated supporter stands.
    // The lower banks sit in the roof shadow. Keep the chest darker
    // than the exposed face so the rows recede behind the players.
    profile(6,[[-.49,.15,.12,.07],[.03,.166,.132,.21],[.365,.198,.134,.54],
      [.44,.216,.118,.63],[.495,.072,.079,.34]],undefined,.5)
    rectangle(-.112,.285,.224,.037,-.119,.28)
    rectangle(.051,.359,.047,.044,-.119,.95)
  }else if(name==='head'){
    profile(5,[[-.196,.057,.055,.38],[-.113,.065,.082,.62,-.022],[.015,.111,.13,.87],[.111,.091,.1,.72]])
    for(const x of [-.039,.039]){
      const k=point(x-.019,.032,-.108,.13)
      point(x,.009,-.108,.14);point(x+.019,.03,-.108,.1)
      indices.push(k,k+1,k+2)
    }
    rectangle(-.026,-.068,.052,.014,-.098,.34)
  }else if(name==='hair'){
    profile(5,[[-.011,.118,.123,.62,.036],[.096,.115,.132,1]],.14)
  }else if(name==='arms'){
    // The shoulder is the origin, the elbow bends along +Z and the wrist
    // lands on local +Y. A single instance covers each articulated arm.
    profile(3,[[0,.081,.43,.8],[.5,.064,.36,.95,.84],[.908,.048,.28,.89,.09],[1,.063,.36,1]],1.088)
  }else if(name==='flag'){
    // The grip is at the origin. Fold light and shade into the cloth so
    // that one shared mesh and a team tint suffice for the entire stand.
    profile(4,[[-.14,.016,.016,.45],[.904,.016,.016,.72]],.918)
    for(let i=0;i<=8;i++){
      const u=i/8
      const x=.64*u,z=.054*Math.sin(9*u),y=.895-.077*u*u
      const shade=.87+.18*Math.cos(9*u)
      const k=point(x,y-.385,z,shade*.79)
      point(x,y,z,shade)
      if(i)indices.push(k-2,k,k+1,k-2,k+1,k-1)
    }
  }else if(name==='four'||name==='six'){
    // A single non-overlapping surface keeps the digit legible even with
    // a low-precision depth buffer and a telephoto camera across the ground.
    const rows=name==='four'?['101','101','111','001','001']:['111','100','111','101','111']
    rectangle(-.26,.135,.52,.045,0,1)
    rectangle(-.26,-.18,.52,.045,0,1)
    rectangle(-.26,-.135,.161,.27,0,1)
    rectangle(.099,-.135,.161,.27,0,1)
    rows.forEach((row,i)=>{
      for(let j=0;j<3;j++)rectangle(-.099+j*.066,.081-i*.054,.066,.054,0,row[j]==='1'?.075:1)
    })
  }else {
    // Closed lower terraces prevent floating bodies between the LED boards
    // and the photographic upper tier. Wind inward by reversing the profile.
    const steps:Ring[]=[]
    const rows=name==='compact'?3:6
    for(let i=rows-1;i>=0;i--){
      const y=1.59+.49*i,r=70.3+.68*i
      steps.push([y,r+.34,r+.34,.275],[y,r-.34,r-.34,.155],[y-.49,r-.34,r-.34,.086])
    }
    profile(96,steps)
  }
  const mesh=new Mesh('fans-'+name,scene)
  const data=new VertexData()
  data.positions=positions
  data.indices=indices
  data.colors=colors
  data.normals=[]
  VertexData.ComputeNormals(positions,indices,data.normals)
  data.applyToMesh(mesh)
  return mesh
}
