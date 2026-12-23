import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import type { Scene } from '@babylonjs/core/scene'

const rgb=(value:string)=>Color3.FromHexString(value)
const graphite=rgb('#202b3b'),rubber=rgb('#394452'),leather=rgb('#e5e8eb')
const piping=rgb('#b3beca'),foam=rgb('#f8f8f5'),suede=rgb('#81909e')
const rounded=(a:number)=>Math.sign(a)*Math.abs(a)**.69

// Horizontal cross sections in millimetres. Keep the same clockwise order
// for both sides, including the mirrored toe boxes and thumbs.
type Section=[height:number,x:number,z:number,halfWidth:number,halfDepth:number,colour:Color3]
class Leatherwork {
  private positions:number[]=[]
  private colours:number[]=[]
  private indices:number[]=[]

  loft(rows:Section[],count=8,shape?:(row:number,x:number,z:number)=>number) {
    const start=this.positions.length/3
    for(let j=0;j<rows.length;j++){
      const [y,cx,cz,rx,rz,c]=rows[j]
      for(let i=0;i<count;i++){
        const a=2*Math.PI*i/count
        const x=rounded(Math.sin(a)),z=rounded(Math.cos(a))
        const u=cx+x*rx,v=cz+z*rz
        this.positions.push((shape?shape(j,u,v):u)*.001,y*.001,v*.001)
        this.colours.push(c.r,c.g,c.b,1)
        if(j===0)continue
        const k=start+j*count+i,next=i===count-1?k-count+1:k+1
        this.indices.push(k-count,k,next,next,next-count,k-count)
      }
    }
    const end=start+(rows.length-1)*count
    for(let i=1;i<count-1;i++)this.indices.push(start,start+i,start+i+1,end,end+i+1,end+i)
  }

  mesh(scene:Scene,name:string){
    const result=new Mesh(name,scene)
    const data=new VertexData()
    data.positions=this.positions
    data.colors=this.colours
    data.indices=this.indices
    data.normals=[]
    VertexData.ComputeNormals(this.positions,this.indices,data.normals)
    data.applyToMesh(result)
    const finish=name==='spiked shoe'?'#f5f7fafalse':'glove leather'
    let mat=scene.getMaterialByName(finish) as StandardMaterial|null
    if(!mat){
      mat=new StandardMaterial(finish,scene)
      mat.diffuseColor=finish==='#f5f7fafalse'?rgb('#f5f7fa'):Color3.White()
      mat.specularColor=new Color3(.065,.065,.065)
      mat.specularPower=40
    }
    result.material=mat
    result.isPickable=false
    return result
  }
}

// Support height of the rotated boot. The spikes have a 4 mm radius
// at the tip and end short of the toe box. Using a bounding box corner
// instead leaves the leading spikes above the pitch at toe-off.
export function soleDrop(tilt:number){
  const c=Math.cos(tilt),s=Math.abs(Math.sin(tilt))
  return Math.max(.067*c+(tilt<0?.11:.125)*s,.06*c+.145*s,.054*c+.154*s,
    .051*c+.156*s,.048*c+.157*s,.038*c+.158*s)
}

export function shoe(scene:Scene,side:number,kit:string):Mesh{
  const boot=new Leatherwork()
  const accent=rgb(kit)
  // A narrower heel cup, a high medial arch and an inward-turned big toe.
  // The ankle pivot sits 67 mm behind the shoe origin.
  const upper:Section[]=[
    [-60,0,0,51,145,rubber],[-54,0,0,55,154,graphite],
    [-51,0,0,56,156,accent],[-48,0,0,57,157,accent],
    [-47,0,0,57,157,piping],[-38,0,0,57,158,foam],
    [-34,0,0,56,157,foam],[-32,0,0,55,154,suede],
    [-28,0,0,55,154,leather],[-17,0,-1,55,153,leather],
    [-10,0,-3,54,148,piping],[-6,0,-4,53,143,foam],
    [3,0,-12,52,132,leather],[11,0,-23,51,116,leather],
    [22,0,-39,50,96,leather],[35,0,-56,48,77,piping],
    [42,0,-67,47,65,accent],[48,0,-70,47,59,graphite],
    [53,0,-70,45,54,rubber],[54,0,-70,37,48,suede],
    [53,0,-70,32,41,graphite]
  ]
  const shape=(row:number,x:number,z:number)=>{
    const arch=Math.exp(-(((z+40)/49)**2))
    const inset=(x*side<0?.24:.09)*arch
    const heel=Math.max(0,-z/158)**2*.18
    return x*(1-(inset+heel)*Math.min(1,(21-row)/8))-side*8*Math.max(0,z/158)**4
  }
  boot.loft(upper,24,shape)
  // Seat both quarter reinforcements on the same asymmetric profile.
  for(const s of [-1,1]){
    const panel=(row:number,z:number,halfWidth:number,c:Color3):Section=>{
      const [y,,centre,width,depth]=upper[row]
      const x=s*width*(1-Math.abs((z-centre)/depth)**(2/.69))**(.69/2)
      return [y,shape(row,x,z),z,2.5,halfWidth,c]
    }
    for(const shift of [-13,18]){
      boot.loft([
        panel(7,shift-28,12,graphite),panel(8,shift-26,12,accent),
        panel(10,shift,10,accent),panel(12,shift+17,7,graphite),
        panel(13,shift+25,4,graphite)
      ])
    }
  }
  // Lace bed and raised flat laces follow the slope of the instep.
  boot.loft([[5,0,102,23,12,piping],[12,0,87,29,11,suede],
    [26,0,47,27,11,suede],[43,0,11,25,10,piping],[46,0,8,22,8,foam]])
  for(const [y,z] of [[10,104],[17,83],[24,64],[31,46],[38,29]]){
    boot.loft([[y-2,0,z+2,24,4,piping],[y,0,z,27,5,foam],[y+3,0,z-6,24,4,foam]],6)
  }
  for(const x of [-1,1])for(const z of [-106,-69,47,86,121]){
    const u=x*(z<0?27:31)
    boot.loft([[-67,u,z,4,4,suede],[-61,u,z,8,8,rubber],[-57,u,z,9,9,graphite]],6)
  }
  return boot.mesh(scene,'spiked shoe')
}

// Origin is the centre of the grip, +Y points towards the wrist and
// +Z is the back of the hand. The bat handle passes through the X axis.
export function glove(scene:Scene,side:number,style:'bat'|'keeper'|'bare',skin:string,kit:string):Mesh{
  const hand=new Leatherwork()
  const accent=rgb(kit),flesh=rgb(skin)
  if(style==='bat'){
    // Leave a 36 mm channel between the palm and the curled fingers.
    hand.loft([[-18,0,34,43,12,suede],[-9,0,34,48,16,leather],
      [13,0,33,50,16,leather],[29,0,24,46,23,piping],
      [42,0,11,43,30,leather],[58,0,3,38,30,suede]])
    for(let i=0;i<4;i++){
      const x=side*(i-1.5)*24
      const gap=i===3?4:0
      // Hooked leather finger, split impact pads and articulated knuckle.
      hand.loft([[-49+gap,x,-6,8,22,suede],[-43+gap,x,-4,12,35,leather],
        [-28,x,1,12,38,leather],[-20,x,8,12,32,piping],
        [-16,x,30,12,13,leather],[-6,x,34,12,12,suede]])
      hand.loft([[-46+gap,x,24,8,6,piping],[-40+gap,x,31,11,10,foam],
        [-24,x,40,11,10,foam],[-17,x,42,10,8,piping],
        [-14,x,42,10,7,graphite],[-10,x,45,11,10,accent],
        [-6,x,46,11,11,foam],[9,x,46,11,12,foam],[14,x,44,9,9,piping]])
    }
    for(const s of [-1,1]){
      hand.loft([[14,22*s,44,19,7,rubber],[19,22*s,44,21,10,leather],
        [30,22*s,38,20,12,foam],[40,22*s,30,18,9,leather]])
    }
    hand.loft([[-23,-18*side,-33,11,9,rubber],[-17,-26*side,-34,16,12,piping],
      [4,-41*side,-34,15,15,foam],[18,-44*side,-26,16,19,accent],
      [23,-44*side,-19,17,20,leather],[37,-35*side,0,14,23,foam],[46,-27*side,3,12,17,suede]])
    hand.loft([[40,0,6,42,32,graphite],[45,0,6,46,36,accent],
      [51,0,4,47,38,accent],[53,0,4,47,38,foam],
      [69,0,2,45,35,leather],[72,0,1,44,34,graphite]])
  }else{
    // Relaxed fielding hand or broad wicketkeeping mitt. The soft palm
    // sits behind the ball centre with four different finger lengths.
    const keeping=style==='keeper'
    const outer=keeping?leather:flesh
    const inset=keeping?suede:flesh.scale(.81)
    const tip=keeping?graphite:flesh.scale(.9)
    const w=keeping?59:43,d=keeping?21:16
    // Overlap the open forearm ring at 47 mm, then finish the bare
    // wrist inside the sleeve mesh so its end cap cannot catch light.
    hand.loft([[-34,0,24,w-6,d-4,inset],[-21,0,22,w,d,outer],
      [9,0,19,w,d+3,outer],[33,-side*3,keeping?11:6,w-4,keeping?24:26,outer],
      [56,0,2,keeping?44:35,keeping?29:32,keeping?inset:outer],
      [68,0,0,keeping?34:23,keeping?24:18,outer]])
    for(let i=0;i<4;i++){
      const x=side*(i-1.5)*w*.49
      const length=[72,82,76,59][i]+(keeping?19:0)
      const r=keeping?15:10
      const end=-24-length,spread=x*(keeping?1.33:1.13)
      hand.loft([[end,spread,-16,.45*r,.48*r,tip],
        [end+6,spread,-13,.86*r,.88*r,tip],[end+19,spread,-5,r,r,outer],
        [end+23,spread,0,r*.96,r*.93,inset],[end+26,spread,2,r,r,outer],
        [end*.54,x*1.1,15,r,r,outer],[-32,x,23,r*1.04,r,outer],
        [-15,x,23,r*1.06,r,inset]])
    }
    const u=-side*w
    hand.loft([[-52,u*1.28,-28,.2*d,.27*d,tip],[-46,u*1.32,-26,.62*d,.59*d,tip],
      [-24,u*1.23,-21,.79*d,.7*d,outer],[1,u*1.01,-11,.91*d,.94*d,outer],
      [21,u*.76,-3,d,d,outer],[41,u*.49,1,d*.9,d*.81,inset]])
    if(keeping){
      hand.loft([[-49,u*1.13,-12,9,9,graphite],[-36,u*.97,-2,18,14,suede],
        [-11,u*.87,2,20,18,rubber],[8,u*.76,6,18,20,graphite]])
      hand.loft([[-32,0,1,40,5,rubber],[-16,0,2,50,9,graphite],
        [13,0,-1,50,9,graphite],[35,0,-6,33,9,rubber]])
      hand.loft([[37,0,8,50,31,rubber],[44,0,6,52,34,accent],
        [52,0,4,53,37,leather],[76,0,0,59,44,foam],
        [80,0,0,59,44,accent],[88,0,0,59,44,accent],[93,0,0,57,43,graphite]])
    }
  }
  return hand.mesh(scene,style==='bare'?'hand':style+' glove')
}

// Match the bare hand's six palm sections, eight per finger and six on the
// thumb. Rotate each section around X to follow the curl of the finger.
// The seam lies in the YZ plane. The first two pads straddle it, with the
// thumb supporting the underside and daylight between palm and leather.
function seamGrip(){
  const points:number[]=[]
  function ring(x:number,y:number,z:number,width:number,depth:number,angle=0){
    const tilt=angle*Math.PI/180
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4,r=depth*rounded(Math.cos(a))
      points.push((x+width*rounded(Math.sin(a)))*.001,
        (y-r*Math.sin(tilt))*.001,(z+r*Math.cos(tilt))*.001)
    }
  }
  // The wrist encloses the end of the forearm, then tapers inside it.
  ring(8,4,66,38,10)
  ring(6,18,62,43,14)
  ring(2,40,47,43,16)
  ring(0,45,10,40,38)
  ring(0,52,3,36,33)
  ring(0,65,0,23,19)

  for(const side of [-1,1]){
    ring(side*12,-47,-10,5,4,98)
    ring(side*12,-47,-6,8,8,96)
    ring(side*12,-47,0,9.4,9.8,90)
    ring(side*12,-46,12,9.5,9,76)
    ring(side*12,-43,24,10,10,60)
    ring(side*12,-32,44,10,10,41)
    ring(side*11-5,-10,61,10,11,21)
    ring(side*11-9,11,65,11,11)
  }
  // Fold the ring and little fingers beside the ball, clear of its path.
  for(const small of [0,1]){
    const x=30+small*19
    ring(x,-34,10+small*4,4,4,70)
    ring(x,-35,15+small*4,8,8,68)
    ring(x,-34,22+small*4,9,9,60)
    ring(x,-32,27+small*4,9,9,56)
    ring(x,-30,32+small*4,9,9,51)
    ring(x-1,-22,46,10,10,34)
    ring(x-5,-7,58,10,10,23)
    ring(x-7,11,62,10,10)
  }
  ring(-30,41,-16,5,5,96)
  ring(-31,41,-11,10,9,95)
  ring(-31,40.7,1,11,11,94)
  ring(-34,40,15,12,12,97)
  ring(-33,36,32,14,13,108)
  ring(-25,26,47,15,14,123)
  return new Float32Array(points)
}

// The centre stays at the delivery origin while the wrist and fingers open.
export function bowlingGrip(hand:Mesh) {
  const open=hand.getVerticesData('position')!
  const closed=seamGrip()
  const fist=new Float32Array(open)
  const points=new Float32Array(open.length)
  const normals=new Float32Array(open.length)
  const indices=hand.getIndices()!
  for(let k=0;k<open.length;k+=3){
    const x=open[k],y=open[k+1],z=open[k+2]
    const curl=Math.max(0,Math.min(1,(-y-.025)/.071))
    const palm=Math.max(0,Math.min(1,(.068-y)/.063))
    // With no ball in the palm the fingertips can curl back to the
    // knuckles and the thumb can fold in across the index finger.
    const thumb=Math.max(0,Math.min(1,(-x-.038)/.012))*palm
    fist[k]=x+.033*thumb
    fist[k+1]=y+.103*curl*curl+.025*thumb
    fist[k+2]=z-.018*curl-.019*thumb
  }
  hand.setVerticesData('position',points,true)
  hand.setVerticesData('normal',normals,true)
  let last=-1,clench=0,unroll=0
  return (strength:number,empty=0,release=0)=>{
    if(strength===last&&empty===clench&&release===unroll)return
    last=strength
    clench=empty
    unroll=release
    for(let k=0;k<points.length;k++)points[k]=open[k]+(closed[k]-open[k])*strength+(fist[k]-open[k])*empty
    // Roll the fingers off the seam about the knuckle line before the
    // palm relaxes. Directly blending to the open pose sweeps the pads
    // through the departing ball, especially on a slower delivery.
    if(strength&&release){
      const tilt=.76*release*strength,c=Math.cos(tilt),s=Math.sin(tilt)
      for(let k=6*8*3;k<38*8*3;k+=3){
        const y=points[k+1]-.011,z=points[k+2]-.064
        points[k+1]=.011+c*y+s*z
        points[k+2]=.064-s*y+c*z
      }
    }
    VertexData.ComputeNormals(points,indices,normals)
    hand.updateVerticesData('position',points,true)
    hand.updateVerticesData('normal',normals)
  }
}
