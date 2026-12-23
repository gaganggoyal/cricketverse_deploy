import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import { Vector3 as V, Quaternion } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { Scene } from '@babylonjs/core/scene'

const {sin,cos,PI,abs}=Math
const up=new V(0,1,0),front=new V(0,0,1)
const rgb=(hex:string)=>Color3.FromHexString(hex)
const navy=rgb('#14233d'),rubber=rgb('#10151e'),steel=rgb('#757f89')
const ivory=rgb('#f1f3f0'),seam=rgb('#a6afba')
type Sample=(u:number,v:number)=>[V,Color3]

// Pack all surfaces with the same finish into one draw. Positions are in
// metres, with +Z facing out of the helmet or away from the shin.
class Parts {
  private positions:number[]=[]
  private colors:number[]=[]
  private indices:number[]=[]

  grid(w:number,h:number,sample:Sample,loop=false,reverse=false){
    const stride=loop?w:w+1
    for(let j=0;j<=h;j++)for(let i=0;i<stride;i++){
      const [p,c]=sample(i/w,j/h)
      const k=this.positions.length/3
      this.positions.push(p.x,p.y,p.z)
      this.colors.push(c.r,c.g,c.b,1)
      if(!j||(!loop&&i===w))continue
      const next=i===w-1&&loop?k+1-w:k+1
      if(reverse)this.indices.push(k-stride,next,k,next-stride,next,k-stride)
      else this.indices.push(k-stride,k,next,next,next-stride,k-stride)
    }
  }

  oval(centre:V,x:number,y:number,z:number,color:Color3){
    this.grid(12,7,(u,v)=>{
      const a=u*2*PI,b=(v-.5)*3.13
      return [centre.add(new V(x*sin(a)*cos(b),y*sin(b),z*cos(a)*cos(b))),color]
    },true)
  }

  cap(centre:V,edge:V[],color:Color3){
    const start=this.positions.length/3
    for(const p of [centre,...edge]){
      this.positions.push(p.x,p.y,p.z)
      this.colors.push(color.r,color.g,color.b,1)
    }
    for(let i=0;i<edge.length;i++)
      this.indices.push(start,start+1+(i+1)%edge.length,start+1+i)
  }

  // Orient each cross-section around the tangent to a curved bar.
  tube(points:V[],radius:number,color:Color3,reference=up){
    const rings=points.map((p,i)=>{
      const dir=points[Math.min(points.length-1,i+1)].subtract(points[Math.max(0,i-1)]).normalize()
      const right=V.Cross(dir,reference).normalize()
      return {p,right,normal:V.Cross(right,dir)}
    })
    this.grid(7,rings.length-1,(u,v)=>{
      const {p,right,normal}=rings[Math.round(v*(rings.length-1))]
      return [p.add(right.scale(radius*sin(u*2*PI))).add(normal.scale(radius*cos(u*2*PI))),color]
    },true)
  }

  mesh(scene:Scene,name:string,shine:number,parent?:TransformNode) {
    const mesh=new Mesh(name,scene)
    const data=new VertexData()
    data.positions=this.positions
    data.indices=this.indices
    data.colors=this.colors
    data.normals=[]
    VertexData.ComputeNormals(data.positions,data.indices,data.normals)
    data.applyToMesh(mesh)
    let material=scene.getMaterialByName(name) as StandardMaterial|null
    if(!material){
      material=new StandardMaterial(name,scene)
      material.specularColor=new Color3(shine,shine,shine)
      material.specularPower=52
    }
    mesh.material=material
    mesh.isPickable=false
    if(parent)mesh.parent=parent
    return mesh
  }
}

// Match the compressed hair envelope of the close-up portraits. The six
// fabric panels, curved visor and button share one mesh and material.
export function makeCap(scene:Scene,head:TransformNode,kit:string){
  const shell=new Parts(),fabric=rgb(kit)
  const trim=fabric.r>.75&&fabric.g>.54?navy:ivory
  shell.grid(48,12,(u,v)=>{
    const a=2*PI*u,b=v*1.567,r=cos(b)
    const stitch=cos(3*a)
    const panel=1-.024*stitch**8
    const edge=.012*cos(a)*r**3
    const shade=(v===0?.56:.99)-.19*stitch**8
    return [new V(.114*panel*r*sin(a),.046+.123*sin(b)+edge,.018+.138*panel*r*cos(a)),fabric.scale(shade)]
  },true)
  shell.oval(new V(0,.17,.018),.01,.005,.01,trim)
  const peak=[
    [0,.002,fabric],[.92,.002,fabric],[.99,.001,trim],[1,0,trim],
    [1,-.003,navy],[.98,-.004,navy],[0,-.005,navy]
  ] as const
  shell.grid(28,peak.length-1,(u,v)=>{
    const [length,dy,c]=peak[Math.round(v*(peak.length-1))]
    const w=2*u-1
    return [new V(w*(.101-.013*length),.062-.024*w*w-.008*length+dy,
      .13-.055*w*w+length*(.1-.036*w**4)),c]
  },false,true)
  return shell.mesh(scene,'fielding cap',.026,head)
}

export function makeHelmet(scene:Scene,head:TransformNode,kit:string):void {
  const shell=new Parts(),cage=new Parts()
  const accent=rgb(kit),paint=Color3.Lerp(navy,accent,.08)
  // Lower the rim behind the ears and leave an unobstructed eye opening.
  // Stacked rings follow the crown, including a folded lip over the liner.
  const crown=[
    [.92,-.004,.37],[.98,-.003,.64],[1,0,.85],[1,.006,1],
    [.993,.024,1],[.944,.052,.98],[.82,.08,.97],[.65,.103,.96],
    [.42,.118,.98],[.19,.126,1],[.003,.128,1],
  ]
  shell.grid(44,crown.length-1,(u,v)=>{
    const [width,y,light]=crown[Math.round(v*(crown.length-1))]
    const a=u*2*PI,forward=cos(a)
    const edge=.038+.023*forward-.06*Math.max(0,-forward)**2
    const point=new V(.116*width*sin(a),y+.038+(edge-.038)*width**3,.018+.14*width*forward)
    const panel=1+.105*cos(6*a)*width+.075*cos(12*a)*width
    return [point,paint.scale(light*panel)]
  },true)

  // An embroidered cricket ball. Both the piping and the curved seam
  // follow the slope of the crown rather than hovering above the shell.
  const badge=(x:number,y:number,depth=0)=>new V(x,.102+y,
    .1555-.28*y-.46*Math.max(y-.007,0)-6.8*x*x+depth)
  const trim=accent.r>.75&&accent.g>.54?navy:rgb('#ffbf48')
  const bands=[[.023,trim],[.0215,trim],[.02,paint],[.018,paint],
    [.017,ivory],[.0155,ivory],[.0145,accent],[.0001,accent]] as const
  shell.grid(28,bands.length-1,(u,v)=>{
    const [r,color]=bands[Math.round(v*(bands.length-1))]
    return [badge(r*sin(u*2*PI),r*cos(u*2*PI)),color]
  },true,true)
  for(const shift of [-.0019,.0019]){
    shell.tube(Array.from({length:9},(_,k)=>{
      const x=(k-4)*.003
      return badge(x,shift-.66*x+26*x*x-.002,.001)
    }),.00095,trim,front)
  }

  // Hollow peak with a fine team-coloured edge and dark underside.
  const peak=[
    [0,.002,paint],[.82,.001,paint],[.975,0,accent],[1,-.002,navy],
    [1,-.005,navy],[.975,-.007,rubber],[0,-.009,rubber],
  ] as const
  shell.grid(24,peak.length-1,(u,v)=>{
    const [length,dy,c]=peak[Math.round(v*(peak.length-1))]
    const w=u*2-1
    return [new V(w*(.11-.008*length),.064-.019*w*w-.004*length+dy,
      .132-.065*w*w+length*(.099-.062*w**4)),c]
  },false,true)

  for(const side of [-1,1]){
    // Side guard, acoustic ports, pivot bolts and chin webbing.
    const edge=(x:number,y:number,z:number)=>new V(side*x,y,z)
    shell.oval(edge(.104,-.004,.017),.021,.071,.067,paint)
    for(const y of [-.017,.003,.023])shell.oval(edge(.125,y,.012),.0015,.005,.013,rubber)
    for(const [y,z] of [[.032,.046],[-.032,.054]]){
      cage.oval(edge(.121,y,z),.007,.009,.009,steel)
      shell.oval(edge(.128,y,z),.0015,.003,.003,rubber)
    }
    shell.tube([edge(.106,-.031,.024),edge(.078,-.096,.061),edge(.042,-.128,.093),
      edge(0,-.133,.107)],.007,rubber,front)
    // Recessed vents follow the sloping shell at the temples.
    for(const start of [1.09,1.49,1.89]){
      shell.grid(7,2,(u,v)=>{
        const a=start+.23*u
        const top=.5+(.36*(v-.5)+.03)*Math.sqrt(1-(u*1.98-.99)**2)
        const r=.993-.049*top+.006
        const edgeDrop=.023*cos(a)-.06*Math.max(0,-cos(a))**2
        return [edge(.116*r*sin(a),.062+.028*top+edgeDrop*r**3,.018+.14*r*cos(a)),rubber]
      },false,side<0)
    }
  }

  // Bend four continuous rails from the temples around the face. The chin
  // tapers in, while the upper wire clears the projecting nose.
  const rail=(u:number,row:number)=>{
    const a=(u-.5)*PI
    return new V((.123-.002*row)*sin(a),-.007-row*.024-(.011+row*.010)*cos(a),
      .045+(.145-.003*row)*cos(a))
  }
  for(let row=0;row<4;row++)
    cage.tube(Array.from({length:25},(_,j)=>rail(j/24,row)),row===0?.0033:.0027,steel)
  for(const side of [-1,1]){
    cage.tube([new V(side*.121,.034,.046),...Array.from({length:4},(_,row)=>rail((side+1)/2,row))],.0037,steel,front)
    cage.tube(Array.from({length:4},(_,row)=>rail(.5+side*(.274-.034*row),row)),.0029,steel,front)
  }
  shell.mesh(scene,'helmet shell',.16,head)
  cage.mesh(scene,'steel grille',.43,head)
}

// Anchor the boot at the ankle and the knee roll at one shin length.
// Cross sections double back under the leather so the lining remains
// visible in the bowling-end view of the non-striker.
export function makePad(scene:Scene,node:TransformNode,side:number,kit:string) {
  const guard=new Parts(),accent=rgb(kit),binding=Color3.Lerp(navy,accent,.35)
  // height / half-width / depth / foam channels / leather
  const rows=[
    [.064,.071,.100,0,binding],[.074,.075,.111,0,binding],
    [.086,.076,.115,0,seam],[.131,.077,.117,0,ivory],
    [.165,.077,.112,0,seam],[.18,.077,.114,7,ivory],
    [.235,.079,.115,7,ivory],[.65,.096,.127,7,ivory],
    [.81,.101,.13,7,ivory],[.834,.102,.132,0,seam],
    [.851,.102,.132,0,binding],[.865,.103,.136,0,accent],
    [.896,.104,.149,0,ivory],[.92,.104,.153,0,ivory],
    [.94,.104,.144,0,seam],[.964,.104,.155,0,ivory],
    [1,.104,.156,0,ivory],[1.026,.104,.145,0,seam],
    [1.06,.103,.152,0,ivory],[1.09,.103,.146,0,ivory],
    [1.114,.102,.136,0,seam],[1.13,.102,.134,4,ivory],
    [1.204,.098,.127,4,ivory],[1.22,.097,.122,0,seam],
    [1.235,.096,.118,0,binding],[1.24,.093,.113,0,binding],
  ] as const
  guard.grid(58,rows.length-1,(u,v)=>{
    const [height,width,depth,ribs,leather]=rows[Math.round(v*(rows.length-1))]
    const i=Math.round(u*58),outer=i<=28,t=outer?i/28:(57-i)/28
    const w=t*2-1,a=w*1.49,edge=abs(w)**5
    const swell=outer&&ribs?abs(sin(PI*t*ribs))**.45:0
    const radius=outer?1+.062*swell:.76
    const y=height-.062*edge*(height<.2||height>1.15?1:0)
    // The off-side wing wraps further around the calf.
    const z=depth*radius*cos(a)-Math.max(0,side*w)**4*.043
    const color=outer?leather.scale((ribs?.77+.23*swell:1)*(1-.17*edge)):binding.scale(.75)
    return [new V(width*radius*sin(a),y,z),color]
  },true)
  for(const row of [rows[0],rows[rows.length-1]]){
    const [height,width,depth]=row
    guard.grid(28,1,(u,v)=>{
      const w=2*u-1,a=w*1.49,radius=1-.24*v
      return [new V(width*radius*sin(a),height-.062*abs(w)**5,
        depth*radius*cos(a)-Math.max(0,side*w)**4*.043),binding]
    },false,row===rows[0])
  }

  // The compressed inner knee bolster fills the space between the rigid
  // face and the trousers, especially visible over the trailing leg.
  guard.grid(18,8,(u,v)=>{
    const a=(u-.5)*2.74,b=2*PI*v
    const r=.074+.029*cos(b)
    return [new V(r*sin(a),1.087+.129*sin(b),r*cos(a)),binding.scale(.8+.14*cos(b))]
  })

  for(const [level,width] of [[.325,.073],[.71,.086],[1.022,.098]]){
    guard.grid(20,4,(u,v)=>{
      const a=u*PI*2
      const y=level+(v-.5)*.09
      const buckle=side*sin(a)>.79
      const c=buckle?binding:v===0||v===1?seam:ivory
      return [new V(width*sin(a),y,width*cos(a)),c]
    },true)
  }
  const mesh=guard.mesh(scene,'leg guard',.09,node)
  const rotation=mesh.rotationQuaternion=new Quaternion()
  const axis=new V()
  return (knee:V,ankle:V,yaw=0)=>{
    knee.subtractToRef(ankle,axis)
    mesh.position.copyFrom(ankle)
    mesh.scaling.y=axis.length()
    Quaternion.FromUnitVectorsToRef(up,axis.normalize(),rotation)
    // Twist around the shin after aiming it. The straps follow the calf
    // without moving the knee roll or sliding the pad off the ankle.
    if(yaw)rotation.multiplyInPlace(Quaternion.RotationAxis(up,yaw))
  }
}

export function makeGrip(scene:Scene){
  const grip=new Parts()
  const rings=[[-.185,.018,navy],[-.181,.019,ivory],[-.176,.019,ivory],[-.173,.016,navy]] as const
  const rows:[number,number,Color3][]=rings.map(([y,r,c])=>[y,r,c])
  for(let i=0;i<30;i++){
    const y=-.171+i*.011
    rows.push([y,.0158,rubber],[y+.002,.0168,navy],[y+.009,.0168,navy])
  }
  rows.push([.159,.017,ivory],[.166,.017,ivory],[.168,.017,navy],[.185,.017,navy])
  grip.grid(12,rows.length-1,(u,v)=>{
    const [y,r,c]=rows[Math.round(v*(rows.length-1))]
    return [new V(r*sin(u*2*PI),y,r*cos(u*2*PI)),c]
  },true)
  grip.cap(new V(0,-.185,0),Array.from({length:12},(_,i)=>
    new V(.018*sin(-i*PI/6),-.185,.018*cos(-i*PI/6))),navy)
  return grip.mesh(scene,'bat grip',.06)
}

// A bowed willow blade with a raised spine, rounded edges and grain that
// follows the splice. The centre of the toe stays 29 cm from the pivot.
export function makeBlade(scene:Scene):Mesh {
  const bat=new Parts(),willow=rgb('#e5c897'),cane=rgb('#bd9057')
  // Longitudinal profile. The back swells at the middle, then tapers into
  // a thin toe guard. The striking face points down local -Z.
  const rows=[
    [-.29,.015,.016,.016],[-.257,.026,.018,.018],[-.238,.048,.021,.023],
    [-.229,.053,.023,.026],[-.21,.054,.024,.031],[-.139,.054,.024,.034],
    [-.061,.054,.024,.036],[.034,.054,.024,.039],[.111,.054,.025,.041],
    [.19,.054,.025,.036],[.248,.054,.024,.029],[.272,.054,.023,.024],
    [.28,.053,.023,.022],[.286,.051,.021,.02],[.29,.048,.017,.016],
  ]
  // Start on the spine and wrap clockwise via the edges. Denser
  // sampling across the face keeps the grain in the same draw call.
  const half=[[0,1],[.08,.963],[.36,.61],[.76,.33],[.96,.27],[1,.18],[1,-.79],[.975,-.95]]
  for(let i=18;i>0;i--)half.push([i/19,-1])
  const profile=[...half,[0,-1],...half.slice(1).reverse().map(([x,z])=>[-x,z])]
  bat.grid(profile.length,rows.length-1,(u,v)=>{
    const [y,width,face,ridge]=rows[Math.round(v*(rows.length-1))]
    const [w,z]=profile[Math.round(u*profile.length)]
    const grain=sin(28*w+1.2*y)+.41*sin(53*w+4*y)
    const base=y>.279?rubber:y<-.255||abs(w)<(.01-y)*1.85&&z>0?cane:willow
    const color=base.scale(.95+.056*grain)
    return [new V(w*width,y,z*(z<0?face:ridge)),color]
  },true)
  // The face sticker is a layered, tapered chevron above the sweet spot.
  const gold=rgb('#e9ae4c')
  const bands=[[-.208,navy],[-.19,navy],[-.18,gold],[-.17,gold],[-.165,navy],
    [-.13,navy],[-.126,ivory],[-.113,ivory],[-.109,navy],[-.065,navy]] as const
  bat.grid(10,bands.length-1,(u,v)=>{
    const [y,c]=bands[Math.round(v*(bands.length-1))]
    const w=2*u-1
    return [new V(.045*w,y+.035*(1-abs(w)),-.0246),c]
  },false,true)
  // The reverse is visible on a raised bat. Wrap the crest over the
  // spine, following both the changing thickness and the milled edges.
  const back=half.slice(0,4)
  const arc=[...back.slice(1).reverse().map(([w,z])=>[-w,z]),...back]
  bat.grid(arc.length-1,bands.length-1,(u,v)=>{
    const [base,color]=bands[Math.round(v*(bands.length-1))]
    const [w,z]=arc[Math.round(u*(arc.length-1))]
    const y=base+.041*(1-Math.abs(w))
    const i=rows.findIndex(row=>row[0]>=y)
    const a=rows[i-1],b=rows[i]
    const ridge=a[3]+(b[3]-a[3])*(y-a[0])/(b[0]-a[0])
    return [new V(.054*w,y,ridge*z+.0008),color]
  })
  bat.cap(new V(0,.29,0),profile.map(([w,z])=>new V(.048*w,.29,z*(z<0?.017:.016))),rubber)
  return bat.mesh(scene,'willow blade',.145)
}
