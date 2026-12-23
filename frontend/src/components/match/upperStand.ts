import { Color3 } from '@babylonjs/core/Maths/math.color'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { broadcastTexture } from './broadcastTexture'

// Nine sections around the ground give each seat roughly the same width
// as a supporter in the lower tier. Bake eight poses once. A UV change
// then animates every upper tier with no per-spectator work or uploads.
export function upperStand(material:StandardMaterial,night:boolean,bat:string,bowl:string) {
  const sheet=new DynamicTexture('upper seats',1024,material.getScene(),true)
  const ctx=sheet.getContext() as CanvasRenderingContext2D
  material.emissiveColor=Color3.FromHexString(night?'#192637':'#526680')
  if(typeof ctx.ellipse!=='function'){
    sheet.dispose()
    broadcastTexture(material,'/arena/stadium.webp',photo=>{
      photo.uScale=32
      photo.vScale=.35
      photo.vOffset=.64
      photo.level=night?.42:.57
      material.emissiveTexture=photo
      material.emissiveColor=Color3.Black()
    })
    return
  }
  const shirts=[bat,bowl,'#bbc4c9','#965446','#2d757c','#324461','#b07954','#587493']
  const faces=['#bd8054','#9f643f','#ebaf7a','#c68c68','#734a38']
  const oval=(colour:string,x:number,y:number,w:number,h:number)=>{
    ctx.fillStyle=colour
    ctx.beginPath()
    ctx.ellipse(x,y,w,h,0,0,Math.PI*2)
    ctx.fill()
  }
  for(let frame=0;frame<8;frame++){
    const top=128*frame
    ctx.fillStyle='#172539'
    ctx.fillRect(0,top,1024,128)
    // Reset the layout seed so people stay in their seats while moving.
    let seed=221
    const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
    for(let row=0;row<8;row++){
      const base=top+row*14+9
      ctx.fillStyle='#253953'
      ctx.fillRect(0,base+6,1024,3)
      for(let i=0;i<64;i++){
        if(i%32===0||random()<.066)continue
        const x=16*i+1+(row%2)*5+(random()-.5)*2
        const kit=random()<.48?Number(i>=32):Math.floor(random()*shirts.length)
        const face=faces[Math.floor(random()*faces.length)]
        const sway=Math.sin(frame*Math.PI/4+random()*2*Math.PI)
        const y=base+random()*3+sway*random()*.96
        const lean=x+sway*1.14
        oval(shirts[kit],x,y+7.7,4.8+random(),6.4)
        oval('#191e2a',lean,y-.8,2.84,3.6)
        oval(face,lean,y+.2,2.21,2.77)
        if(random()<.36)oval(shirts[kit],lean-.36,y-2.05,3.36,1.12)
        if(random()<.21){
          const side=random()<.5?-1:1
          oval(shirts[kit],x+side*5,y+3,1.4,3)
          oval(face,x+side*(5.4+sway),y-.44+sway,1.16,1.65)
        }
      }
    }
  }
  sheet.update()
  sheet.wrapU=Texture.WRAP_ADDRESSMODE
  sheet.uScale=9
  sheet.vScale=120/1024
  sheet.vOffset=(7*128+4)/1024
  sheet.level=night?.57:.75
  material.emissiveTexture=sheet
  material.emissiveColor=Color3.Black()
  return (seconds:number)=>{
    const frame=Math.floor(seconds*5)%8
    sheet.vOffset=((7-frame)*128+4)/1024
  }
}
