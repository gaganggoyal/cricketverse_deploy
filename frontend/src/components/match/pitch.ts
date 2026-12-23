import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import type { Scene } from '@babylonjs/core/scene'
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import type { PitchType } from '@/types'

const {abs,floor,min,max}=Math

// Add a layer of periodic value noise. Joining the final sample back to the
// first keeps the close-up grass texture continuous across the outfield.
function mottling(values:Float32Array,width:number,height:number,cell:number,amount:number,random:()=>number) {
  const cols=width/cell,rows=height/cell
  const grid=Float32Array.from({length:cols*rows},()=>amount*(2*random()-1))
  for(let y=0;y<height;y++){
    const a=floor(y/cell)*cols,b=(a+cols)%grid.length
    const fy=y%cell/cell
    for(let col=0;col<cols;col++){
      const next=(col+1)%cols
      const left=grid[a+col]*(1-fy)+grid[b+col]*fy
      const right=grid[a+next]*(1-fy)+grid[b+next]*fy
      const i=y*width+col*cell
      for(let x=0;x<cell;x++)values[i+x]+=left+(right-left)*x/cell
    }
  }
}

function surface(scene:Scene,clay:boolean){
  const name=clay?'square':'turf'
  const width=clay?256:512,height=clay?2048:512
  const map=new DynamicTexture(name,{width,height},scene,true)
  map.anisotropicFilteringLevel=8
  const c=map.getContext()
  let seed=clay?711:358
  const random=()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed/4294967296
  }
  if(typeof ImageData==='function'&&c.putImageData){
    const image=new ImageData(width,height)
    const light=new Float32Array(width*height)
    for(const [size,amount] of [[128,7],[32,7],[8,8],[2,11]])
      mottling(light,width,height,size,amount,random)
    for(let i=0;i<light.length;i++){
      const grain=light[i]+(random()-.5)*(clay?35:44)
      const k=i*4
      if(clay){
        const x=abs((i%width+.5)/width-.5)*3.4
        const z=abs((floor(i/width)+.5)/height-.5)*23
        // A little grass survives the roller along the edges. The
        // delivery channel loses more of it as the surface wears.
        const stubble=min(1,max(0,(x-1.1)*.72+light[i]*.025+(random()-.62)*.6))
        const track=max(0,1-abs(x-.38)*1.4)*max(0,1-abs(z-4.2)*.2)
        image.data[k]=181+grain-45*stubble+13*track
        image.data[k+1]=156+grain-20*stubble+9*track
        image.data[k+2]=117+grain-36*stubble+9*track
      }else{
        image.data[k]=72+grain
        image.data[k+1]=123+grain*.92
        image.data[k+2]=63+grain*.59
      }
      image.data[k+3]=255
    }
    c.putImageData(image,0,0)
  }else{
    c.fillStyle=clay?'#b59c75':'#487b3f'
    c.fillRect(0,0,width,height)
  }
  if(clay){
    // Dust, scuffs and stud marks cluster around the front foot, the
    // bowler's landing spot and the batter's guard at both ends.
    const scatter=(x:number,z:number,sx:number,sz:number,n:number,color:string)=>{
      c.fillStyle=color
      const offset=()=>random()+random()+random()-1.5
      for(let i=0;i<n;i++){
        const px=width*(.5+(x+offset()*sx)/3.4)
        const py=height*(.5+(z+offset()*sz)/23)
        c.fillRect(px,py,.6+3*random(),1+5*random())
      }
    }
    for(const side of [-1,1]){
      for(const [x,z,sx,sz] of [[.07,9.13,.55,.92],[.83,8.65,.32,.71],[-.88,8.9,.42,.6]]){
        scatter(x*side,z*side,sx,sz,1210,'#62372029')
        scatter(x*side,z*side,sx*.77,sz*.64,530,'#f5d39e30')
        scatter(x*side,z*side,sx*.48,sz*.6,211,'#4c332c38')
      }
      scatter(.11*side,8.36*side,.14,.29,170,'#5e432b3b')
      scatter(-.24*side,9.37*side,.16,.24,260,'#4d321e42')
      scatter(.79*side,8.99*side,.13,.2,180,'#59362150')
      // Thin branching surface fissures, mostly at a good length.
      for(let i=0;i<16;i++){
        let x=width*(.15+.7*random()),y=height*(.5+side*(.07+.33*random()))
        const dx=random()-.5
        c.fillStyle='#60422560'
        for(let j=0;j<35;j++){
          x+=dx+random()*1.6-.8
          y+=random()*1.3
          c.fillRect(x,y,.7,1.4)
        }
      }
    }
  }else{
    map.wrapU=map.wrapV=Texture.WRAP_ADDRESSMODE
    map.uScale=map.vScale=16
  }
  map.update()
  const material=new StandardMaterial(name,scene)
  material.diffuseColor=new Color3(.71,.71,.71)
  material.diffuseTexture=map
  material.specularColor=Color3.Black()
  return material
}

// Clay colour, then how readily a stud tears up the top dressing.
const conditions:Record<PitchType,[number,number,number,number]>={
  neutral:[1,1,1,1], flat:[1.06,1.045,1.04,.7], bouncy:[1.02,.945,.875,.88],
  seam:[.82,.98,.79,.94], damp:[.73,.79,.72,1.18], dusty:[1.085,.985,.83,1.32],
  spin:[1.02,.94,.86,1.17],
}

function wicket(scene:Scene) {
  // Concentrate vertices around each crease. Interpolating scuff colour
  // over the detailed clay preserves the grain without repainting the
  // 2048px texture or adding another transparent surface and draw call.
  const half=[...Array.from({length:15},(_,i)=>(i+1)*.5),
    ...Array.from({length:20},(_,i)=>7.625+i*.125),10.5,11,11.5]
  const rows=[...half.slice().reverse(),0,...half.map(z=>-z)]
  const strip=CreateGround('wicket strip',{width:3.4,height:23,subdivisionsX:24,subdivisionsY:rows.length-1},scene)
  strip.position.y=.02
  strip.isPickable=false
  strip.material=surface(scene,true)
  const vertices=strip.getTotalVertices()
  const positions=strip.getVerticesData('position')!,uv=strip.getVerticesData('uv')!
  const colors=new Float32Array(vertices*4).fill(1)
  const rough=new Float32Array(vertices),dust=new Float32Array(vertices)
  for(let i=0;i<vertices;i++){
    const z=rows[floor(i/25)]
    positions[3*i+2]=z
    uv[2*i+1]=.5+z/23
    const x=positions[3*i]*Math.sign(z),d=abs(z)
    const patch=(cx:number,cz:number,w:number,h:number)=>
      max(0,1-((x-cx)/w)**2-((d-cz)/h)**2)
    const chips=.5+.5*Math.sin(i*17+z*12)*Math.cos(x*19+i)
    // The bowling boot lands just beyond the heel mark. Across from it,
    // the batter steps toward the ball and scratches out a guard.
    const boot=patch(.96,8.84,.31,.54)+.54*patch(.87,8.48,.22,.71)
    const bat=patch(.075,8.4,.24,.42)+.82*patch(-.21,8.98,.38,.46)
    rough[i]=min(1,(boot+bat)*chips)
    const channel=patch(-.29,4.8,.76,3.09)
    dust[i]=(.38+.62*chips)*(channel+.76*patch(.41,8.58,1.02,1.28))*(1-rough[i])
  }
  strip.setVerticesData('position',positions)
  strip.setVerticesData('uv',uv)
  strip.setVerticesData('color',colors,true)
  let lastType:PitchType='neutral',lastBalls=0
  // A replay can jump between innings. Derive wear from the score at the
  // start of the delivery, never from the number of frames rendered.
  return (type:PitchType='neutral',balls=0)=>{
    // Older or incomplete saved deliveries can lack a valid ball number.
    if(!Object.hasOwn(conditions,type))type='neutral'
    const age=Number.isFinite(balls)?max(0,balls):0
    if(type===lastType&&age===lastBalls)return
    lastType=type
    lastBalls=age
    const [red,green,blue,wear]=conditions[type]
    const progress=wear*Math.sqrt(age/(age+140))
    for(let i=0;i<vertices;i++){
      const cut=rough[i]*progress,loose=dust[i]*progress
      colors[4*i]=red*(1-.32*cut+.128*loose)
      colors[4*i+1]=green*(1-.46*cut+.085*loose)
      colors[4*i+2]=blue*(1-.54*cut+.047*loose)
    }
    strip.updateVerticesData('color',colors)
  }
}

// Sample the stadium lighting once on the mowing grid. The wicket and
// inner ring keep the same exposure at either end of the ground.
function outfieldLight(scene:Scene,night:boolean){
  const ray=(scene.getLightByName('key') as DirectionalLight|null)?.direction
  const height=20/max(.1,-(ray?.y??-1))
  const dx=height*(ray?.x??-.5),dz=height*(ray?.z??.55)
  const fade=(v:number)=>{
    const f=max(0,min(1,v))
    return f*f*(3-2*f)
  }
  return (x:number,z:number)=>{
    const rim=fade((Math.hypot(x,z)-34)/36)
    if(night){
      // Eight banks of lamps line up with the towers. Cooler fill remains
      // between the pools of direct light near the boundary.
      return rim*(.085-.06*Math.cos(8*Math.atan2(x,z)))
    }
    // Project the upper tier back along the same key as player shadows.
    const shade=fade((Math.hypot(x-dx,z-dz)-74)/8)
    return .06*rim+.22*shade
  }
}

// Match the dashed line in the overhead tracker. Keep the paint between
// the grass and the contact shadow so the boots never sink into a rope.
export function innerRing(scene:Scene) {
  const paint=new Mesh('inner ring',scene)
  const positions:number[]=[],normals:number[]=[],indices:number[]=[]
  const step=2*Math.PI/84
  for(let i=0;i<84;i++){
    for(const radius of [27.065,26.935]){
      for(const angle of [i*step,(i+.5)*step]){
        positions.push(radius*Math.sin(angle),-.002,radius*Math.cos(angle))
        normals.push(0,1,0)
      }
    }
    const j=i*4
    indices.push(j+3,j+1,j,j+2,j+3,j)
  }
  paint.setVerticesData('position',positions)
  paint.setVerticesData('normal',normals)
  paint.setIndices(indices)
  paint.isPickable=false
  return paint
}

export function playingSurface(scene:Scene,night=false) {
  // Mowing direction changes over several metres, whereas the turf tile
  // resolves down to two centimetres. Keep these scales independent.
  const boundaries=(cuts:number[])=>[-85,...cuts.flatMap(n=>[n-.09,n+.09]),85]
  const cuts=Array.from({length:24},(_,i)=>(i-11.5)*6.8)
  const xs=boundaries([...cuts,-8.5,-5.1,5.1,8.5].sort((a,b)=>a-b))
  const zs=boundaries([...cuts,-11.5,11.5].sort((a,b)=>a-b)).reverse()
  const grass=CreateGround('outfield',{width:170,height:170,subdivisionsX:xs.length-1,subdivisionsY:zs.length-1},scene)
  const positions:number[]=[],colors:number[]=[],uv:number[]=[]
  const shadeAt=outfieldLight(scene,night)
  for(const z of zs)for(const x of xs){
    positions.push(x,0,z)
    uv.push(x/170+.5,z/170+.5)
    const square=abs(x)<8.5&&abs(z)<11.5
    const brightness=1+.044*Math.sign(Math.cos(z*Math.PI/6.8))+.027*Math.sign(Math.cos(x*Math.PI/6.8))
    const edge=square?(abs(x)<5.1?.88:.52):0
    const shade=shadeAt(x,z)
    colors.push(brightness*(1-shade)+.64*edge,brightness*(1-.82*shade)+.06*edge,
      brightness*(1-.48*shade)+.21*edge,1)
  }
  grass.setVerticesData('position',positions)
  grass.setVerticesData('uv',uv)
  grass.setVerticesData('color',colors)
  grass.position.y=-.005
  grass.material=surface(scene,false)
  grass.isPickable=false
  return wicket(scene)
}
