import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import type { Scene } from '@babylonjs/core/scene'
import { overs } from '@/game/engine'

// Both ends share one backlit screen. Keep the second tier visible below
// the panel and face the playing area from either side of the grandstand.
export function scoreboard(scene:Scene,night:boolean) {
  const screen=new DynamicTexture('stadium score',{width:1024,height:256},scene,true)
  // Babylon waits for the first upload before declaring the scene ready.
  // The TV overlay supplies the real totals only after that signal.
  screen.update()
  const material=new StandardMaterial('stadium screen',scene)
  material.disableLighting=true
  material.emissiveColor=Color3.Black()
  material.emissiveTexture=screen
  screen.level=night?.87:1
  for(const angle of [.65,.65+Math.PI]){
    const panel=CreatePlane('scoreboard',{width:22,height:5.5},scene)
    panel.position.set(74*Math.sin(angle),9.6,74*Math.cos(angle))
    panel.rotation.y=angle
    panel.material=material
    panel.isPickable=false
  }
  const ctx=screen.getContext()
  const {width,height}=screen.getSize()
  ctx.scale?.(width/1024,height/256)
  function rect(fill:string,x:number,y:number,w:number,h:number){
    ctx.fillStyle=fill
    ctx.fillRect(x,y,w,h)
  }
  function label(text:string,x:number,y:number,w:number,size:number,fill:string){
    ctx.font=`bold ${size}px Arial, sans-serif`
    ctx.fillStyle=fill
    const inset=Math.max(0,(w-ctx.measureText(text).width)/2)
    ctx.fillText(text,x+inset,y,w)
  }
  let previous=''
  // The caller supplies the broadcast totals, including on seeks, extras
  // and retries. Upload the texture only when the displayed score changes.
  return (team:string,runs:number,wickets:number,balls:number)=>{
    const key=`${team} ${runs}/${wickets} ${balls}`
    if(previous===key)return
    rect('#050e20',0,0,1024,256)
    rect('#132749',10,10,1004,236)
    rect('#0a1b36',308,10,416,236)
    rect('#baff53',10,10,1004,9)
    label('QUICKCRIC',28,78,262,38,'#8ec6ff')
    label(team,28,196,262,106,'#ffffff')
    label(`${runs}/${wickets}`,324,185,384,148,'#c4ff56')
    label('OVERS',742,78,250,38,'#8ec6ff')
    label(overs(balls),742,196,250,106,'#ffffff')
    screen.update()
    previous=key
  }
}
