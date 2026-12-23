import { Vector3 as V, Quaternion } from '@babylonjs/core/Maths/math.vector'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import type { Scene } from '@babylonjs/core/scene'
import uniform from '@/data/uniform.json'
import { unit, lerp } from '@/game/flight'

export type Limb={hip:V,knee:V,ankle:V,shoulder:V,bend:V,grip:V}
const smooth=(n:number)=>unit(n)**2*(3-2*unit(n))
const xAxis=new V(1,0,0)
const cross=V.Cross, dot=V.Dot

// Bind the MakeHuman clothing topology once, using its original joint
// centres in decimetres. A bone's local frame tracks its actual end points,
// so a planted shoe and a hand on the bat stay attached throughout a replay.
function frame(a:V,b:V,across:V) {
  const axis=b.subtract(a)
  let front=cross(axis,across)
  if(front.lengthSquared()<1e-7)front=cross(axis,new V(0,1,0))
  front.normalize()
  const right=cross(front,axis).normalize()
  return {a,axis,front,right}
}
type Frame=ReturnType<typeof frame>
const rest=[-1,1].flatMap(i=>{
  const hip=new V(i*.93,.727,.144),knee=new V(i*1.581,-3.695,.32),ankle=new V(i*2.196,-7.448,-.009)
  const shoulder=new V(i*1.677,5.246,.146),elbow=new V(i*3.129,3.493,.132),hand=new V(i*4.312,2.452,1.757)
  return [frame(hip,knee,xAxis),frame(knee,ankle,xAxis),frame(shoulder,elbow,xAxis),frame(elbow,hand,xAxis)]
})
function local(p:V,bone:number,scale:number){
  const {a,axis,front,right}=rest[bone],r=p.subtract(a)
  return {bone,x:dot(r,right)*scale,y:dot(r,axis)/axis.lengthSquared(),z:dot(r,front)*scale}
}

// Distance along the upper arm (0 to 1) and forearm (1 to 2), transverse
// radii in mm, print row and light. The sleeve folds back under the hem,
// then the biceps narrow at the elbow before the forearm swells again.
const armProfile=[
  [.56,66,68,264,1],[.59,64,66,280,.89],[.605,65,67,288,1.08],
  [.62,65,66,300,1],[.63,65,66,316,1],[.65,65,65,329,1],
  [.66,65,65,332,1],[.68,66,66,344,1],[.69,66,66,346,.8],
  [.69,59,59,349,.5],[.67,55,57,384,.46],[.7,53,57,393,.69],
  [.74,54,57,397,.96],[.81,52,54,402,1],[.88,47,50,408,.97],
  [.945,44,45,413,.95],[1,45,44,417,.91],[1.055,46,46,421,.96],
  [1.13,49,49,427,1],[1.21,49,47,433,1],[1.3,46,44,439,1],
  [1.4,42,40,445,1],[1.49,39,36,449,1],[1.53,38,35,452,1],
  [1.57,37,34,455,1],[1.64,35,31,463,.98],[1.71,34,29,470,.98],
  [1.75,34,29,475,.96],[1.79,34,29,480,.95],
  // Tuck the open rim inside the narrowest side of the palm. The hand
  // rolls independently of the forearm when the bowler turns the seam.
  [1.864,23,23,490,.85],
] as const

type BonePoint=ReturnType<typeof local>
type FabricVertex={first:BonePoint,second:BonePoint,trunk:BonePoint,weight:number,lower:number,twist:number}

function pattern(compact=false){
  const points=uniform.positions,faces=uniform.indices
  const vertices:FabricVertex[]=[],uvs:number[]=[],indices:number[]=[],colors:number[]=[]
  const lookup=new Map<number,number>()
  const adjacent=Array.from({length:points.length/3},()=>new Set<number>())
  // Cut both arms on the same closed edge loop of the clothing helper.
  const trim=adjacent.map((_,i)=>{
    const p=V.FromArray(points,i*3).scale(.001)
    return p.y>1.75&&Math.abs(p.x)>1.57&&local(p,p.x<0?2:6,1).y>.61
  })
  const cuffs=[new Set<number>(),new Set<number>()]
  // Each side of the jersey has its own print. Split only the UV seam,
  // keeping identical skinning weights at each coincident point.
  for(let n=0;n<faces.length;n+=3){
    if(trim[faces[n]]||trim[faces[n+1]]||trim[faces[n+2]]){
      for(let k=n;k<n+3;k++)if(!trim[faces[k]])cuffs[+(points[3*faces[k]]>0)].add(faces[k])
      continue
    }
    const back=points[3*faces[n]+2]+points[3*faces[n+1]+2]+points[3*faces[n+2]+2]<900
    for(let j=0;j<3;j++){
      const idx=faces[n+j], key=idx*2+(back?1:0)
      adjacent[idx].add(faces[n+(j+1)%3])
      adjacent[idx].add(faces[n+(j+2)%3])
      const prev=lookup.get(key)
      if(prev!==undefined){indices.push(prev);continue}
      lookup.set(key,vertices.length)
      indices.push(vertices.length)
      const p=V.FromArray(points,3*idx).scale(.001)
      const {x,y,z}=p,side=Math.abs(x),offset=x>0?4:0
      const arm=y>1.75 && side>1.57
      const leg=y<1.65
      const bone=offset+(arm?2:0)
      const first=local(p,bone,1)
      const second=local(p,bone+1,1)
      const sleeve=unit(first.y/.61)
      const weight=arm?Math.max(smooth((side-1.57)/.84+.65*first.y),smooth((first.y-.31)/.19)):
        leg?smooth((1.37-y)/1.95)*smooth(side/.57):0
      const lower=arm?0:smooth((first.y-.82)/.35)
      // Add ease for woven trousers and cuffs, a tapered waist and a
      // slightly looser sleeve than the exposed forearm.
      const fold=Math.sin(y*8+x*2+z*3)*Math.cos(y*3-z*5)
      const waist=arm?0:Math.exp(-((y-1.88)**2)*1.7)
      const tension=waist*Math.sin(10*y+2*x+.74*x*x-1.7*z)
      // Dampen folds where the side seam holds the fabric under tension.
      // Full creases here make adjacent rows jut out at the silhouette.
      const sideSeam=arm||leg?0:smooth((side-.86)/.44)
      const ripple=1+(.017*fold+.045*tension)*(1-.88*sideSeam)
      const down=lerp(first.y,1+second.y,lower)
      let pleat=0
      if(arm){
        // Shape the cap over the shoulder. Keep the upper rings apart as
        // they narrow into the cylindrical sleeve and avoid a pinched cuff.
        const w=smooth((first.y-.12)/.36)
        const fit=lerp(.143*ripple,.069/Math.max(.2,Math.hypot(first.x,first.z)),w)
        first.x*=fit
        first.z*=fit
        first.y*=.86
      }else if(leg){
        // A pressed crease runs down the thigh. The cloth gains fullness
        // at the knee, bunches at the ankle and then narrows into the boot.
        const dx=lerp(first.x,second.x,lower),dz=lerp(first.z,second.z,lower)
        const angle=Math.atan2(dx*Math.sign(x),dz)
        const knee=Math.exp(-((down-1)**2)*32)
        const ankle=Math.exp(-((down-1.8)**2)*68)
        const crease=Math.exp(-((Math.sin(angle)*4)**2))
        pleat=knee*Math.sin(29*down+2.6*Math.sin(angle))+
          ankle*Math.sin(34*down-2*Math.cos(angle))+.5*crease
        const ease=.112+.018*smooth((down-.5)/.44)
        const radius=lerp(.084,.055,smooth(down-1))
        const fit=lerp(ease,radius/Math.max(.15,Math.hypot(dx,dz)),.72*smooth((down-.75)/.55))
        const extent=fit*(ripple+.066*pleat)
        for(const part of [first,second]){
          part.x*=extent
          part.z*=extent
        }
      }
      if(leg&&second.y>.79){
        // The clothing helper includes the beginning of the instep. Tuck
        // it inside the shoe's 32 mm opening, even on a turned-out boot.
        const tuck=smooth((second.y-.79)/.19)
        const fit=lerp(1,.027/Math.max(.027,Math.hypot(second.x,second.z)),tuck)
        second.x*=fit
        second.z*=fit
        second.y=Math.min(1.021,second.y)
      }
      const rise=smooth((y-1.2)/3)
      const taper=1-.2*smooth((y-5.4)/.55)
      // Leave room between the flanks and the shirt. A loose hem rolls
      // over the waistband and casts a narrow shadow onto the trousers.
      const hem=arm?0:Math.exp(-((y-1.21)**2)*16)
      const width=(.104+.032*rise-.014*smooth((y-4)/1.3)+.013*waist+.006*hem)*taper
      const trunk={
        bone:8,x:x*width*ripple,
        y:(y-.727)*.103,
        z:(z-.17-.43*Math.exp(-((y-3)**2)/3.6))*(.121+.009*waist+.006*hem)*ripple
      }
      // Upper thighs transfer load through the pelvis. Fade out the upper
      // spine's twist below the waistband rather than rotating the feet.
      const twist=smooth((y-.24)/2.6)
      vertices.push({first,second,weight,lower,trunk,twist})
      let u=256+(back?1:-1)*Math.max(-230,Math.min(230,x*width*990))
      let v=Math.max(12,Math.min(744,528-trunk.y*961))
      if(y<.727){
        // Follow the outside seam in thigh and calf coordinates. A print
        // in torso space would snake over the kneecaps as the legs bend.
        const dx=lerp(first.x,second.x,lower),dz=lerp(first.z,second.z,lower)
        const lateral=Math.sign(x)*dx/Math.max(.001,Math.hypot(dx,dz))
        const seam=256+((x>0)===back?1:-1)*(98+78*lateral)
        const transition=smooth((.727-y)/1.12)
        u=lerp(u,seam,transition)
        v=Math.min(744,528+lerp((.727-y)*25.8,down*108,transition))
      }
      if(arm){
        u=lerp(u,(x>0)===back?505:7,smooth((side-1.64)/.68))
        v=lerp(v,104+145*sleeve,smooth((side-1.65)/.59))
      }
      uvs.push((u+(back?512:0))/1024,1-v/768)
      const underarm=Math.exp(-(((side-1.55)/.46)**2+((y-3.92)/.89)**2))
      const collar=Math.exp(-((x/.89)**2+((y-5.57)/.92)**2))
      const shadow=1-.27*underarm-.24*collar-(arm?0:.13*(1-rise)*smooth((y+1)/2))
      const light=(1+.055*fold+.14*tension+.091*pleat)*shadow*(arm||y>1.02?1:.93)
      colors.push(light,light,light,1)
    }
  }
  const seams:{a:number,b:number}[]=[]
  for(let side=0;side<cuffs.length;side++){
    const cuff=cuffs[side]
    const bone=2+4*side
    const loop=Array.from(cuff,i=>{
      const original=lookup.get(2*i)??lookup.get(2*i+1)!
      const idx=vertices.length
      vertices.push(vertices[original])
      uvs.push((side?1017:7)/1024,1-246/768)
      colors.push(1,1,1,1)
      seams.push({a:3*original,b:3*idx})
      const {x,z}=vertices[original].first
      return {idx,angle:Math.atan2(x,z)}
    }).sort((a,b)=>a.angle-b.angle)
    // A phone uses the original cuff resolution all the way to the wrist.
    // Double the circumference samples for close-ups on larger displays.
    const count=compact?loop.length:2*loop.length
    let previous=0
    for(let row=0;row<armProfile.length;row++){
      const [t,rx,rz,v,light]=armProfile[row]
      const start=vertices.length
      for(let i=0;i<count;i++){
        const j=compact?i:i>>1,from=loop[j],to=loop[(j+1)%loop.length]
        const a=loop[0].angle+2*Math.PI*i/count
        const u=Math.sin(a),w=Math.cos(a)
        const cloth=t<.7,outer=u*(side?1:-1)
        // The extensor bulge sweeps diagonally around the forearm. Leave
        // the wrist comparatively flat where it enters the glove.
        const muscle=Math.exp(-((t-1.24)**2)*18)*Math.sin(3*a-4.3*t)
        const ridges=cloth?.029*Math.sin(5*a+8*t):.054*muscle+.021*Math.sin(3*a-3*t)+.012*Math.sin(6*a+t)
        const scale=(1+ridges)*.001
        const x=rx*u*scale,z=rz*w*scale
        const lower=unit((t-.82)/.36)
        // Round the elbow along a quadratic arc, tangent to both bones.
        const first={x,y:lower?lerp(.82,1,lower):t,z,bone}
        const second={x,y:lower<1?.18*lower:t-1,z,bone:bone+1}
        vertices.push({first,second,trunk:first,twist:0,weight:1,lower})
        const shade=light*(1+.063*outer+.045*Math.sin(3*a-3*t)+.073*muscle)
        const elbow=cloth?0:Math.exp(-(((t-1)/.113)**2))
        colors.push(shade,shade*(cloth?1:.98-.064*elbow),shade*(cloth?1:.97-.053*elbow),1)
        // Keep separate islands for the compression sleeve and wrist tape.
        uvs.push(((side?1017:7)+3*w)/1024,1-v/768)
        const k=start+i,next=start+(i+1)%count
        if(row){
          const p=previous+i,q=previous+(i+1)%count
          indices.push(p,next,k,p,q,next)
        }else{
          // Use a separate UV for the shared seam so front and back
          // graphics never stretch across a triangle on the arm.
          if(compact||i%2)indices.push(from.idx,to.idx,k,to.idx,next,k)
          else indices.push(from.idx,next,k)
        }
      }
      previous=start
    }
  }
  // The front and back prints use different UVs but meet on the same
  // cloth. Share normals along the join and gather the shoulder rings
  // once, so the sleeve can round over the deltoid as the arm rotates.
  const sleeves=[]
  const slot=(i:number)=>3*(lookup.get(i*2)??lookup.get(i*2+1)!)
  for(let i=0;i<adjacent.length;i++){
    if(!adjacent[i].size)continue
    const a=slot(i),b=3*(lookup.get(i*2+1)??a/3)
    if(a!==b)seams.push({a,b})
    const x=Math.abs(points[i*3])*.001,y=points[i*3+1]*.001
    const relax=.78*smooth((x-1.04)/.66)*smooth((3.4-x)/.68)*smooth((y-2.7)/1.22)
    if(relax>0&&!cuffs[0].has(i)&&!cuffs[1].has(i))sleeves.push({a,b,relax,neighbors:Array.from(adjacent[i],slot)})
  }
  const offsets=Uint32Array.from(indices,i=>3*i)
  return {vertices,indices,uvs,colors,seams,sleeves,offsets}
}

let cut:ReturnType<typeof pattern>|undefined, compactCut:ReturnType<typeof pattern>|undefined

// Skinning always produces packed XYZ positions with the same winding.
// Share the triangle offsets across players and accumulate one unit normal
// per face, matching Babylon's smooth shading without the facet bookkeeping.
function clothNormals(p:Float32Array,offsets:Uint32Array,n:Float32Array){
  n.fill(0)
  for(let i=0;i<offsets.length;i+=3){
    const a=offsets[i],b=offsets[i+1],c=offsets[i+2]
    const ux=p[a]-p[b],uy=p[a+1]-p[b+1],uz=p[a+2]-p[b+2]
    const vx=p[c]-p[b],vy=p[c+1]-p[b+1],vz=p[c+2]-p[b+2]
    let x=uy*vz-uz*vy,y=uz*vx-ux*vz,z=ux*vy-uy*vx
    const scale=1/(Math.sqrt(x*x+y*y+z*z)||1)
    x*=scale
    y*=scale
    z*=scale
    n[a]+=x; n[a+1]+=y; n[a+2]+=z
    n[b]+=x; n[b+1]+=y; n[b+2]+=z
    n[c]+=x; n[c+1]+=y; n[c+2]+=z
  }
  for(let i=0;i<n.length;i+=3){
    const x=n[i],y=n[i+1],z=n[i+2]
    const scale=1/(Math.sqrt(x*x+y*y+z*z)||1)
    n[i]=x*scale
    n[i+1]=y*scale
    n[i+2]=z*scale
  }
}

// The offline glTF export uses the same vertex order and joint indices as
// pose(). Joint 9 follows the pelvis without rotating with the chest.
export function uniformWeights(){
  const {vertices}=cut??(cut=pattern())
  return vertices.map(({weight,lower,first,second,twist})=>({
    joints:[first.bone,second.bone,8,9],
    weights:[weight*(1-lower),weight*lower,(1-weight)*twist,(1-weight)*(1-twist)]
  }))
}

export const shirtNumber=(name:string)=>Array.from(name).reduce((n,ch)=>(31*n+ch.charCodeAt(0))%99,0)+1

// The same player may bowl, bat and change ends. Keep the silhouette
// tied to the lineup, independent of the mesh currently playing the part.
export function playerBuild(name:string,women:boolean){
  const n=shirtNumber(name)
  return (women?.92:1)*(.956+((n*17)%29)*.004)
}

// A raised knit collar catches the light at the back of the neck. The
// front dips into a V and follows the spine.
export function collar(scene:Scene,body:TransformNode,kit:string){
  const primary=Color3.FromHexString(kit)
  const dark=Color3.Lerp(primary,new Color3(.02,.07,.15),.64)
  const trim=Color3.FromHexString(primary.r>.75&&primary.g>.54&&primary.b<.35?'#143057':'#ffbf48')
  const rings=[
    [.064,-.011,primary],[.098,0,primary],[.09,.007,primary],[.081,.014,dark],
    [.077,.024,dark],[.076,.026,trim],[.074,.031,trim],[.071,.033,dark],[.059,.028,dark]
  ] as const
  const positions:number[]=[],colors:number[]=[],indices:number[]=[],normals:number[]=[]
  const segments=40
  for(const [radius,rise,c] of rings){
    for(let i=0;i<segments;i++){
      const angle=2*Math.PI*i/segments,x=Math.sin(angle),z=Math.cos(angle)
      // Follow the sloping collarbone up to the nape. Both ends of the
      // strip turn inward, closing the V even when seen from below.
      const v=Math.max(0,z)**3*(1-Math.abs(x))
      const r=radius+v*.004
      const y=.514+rise-.017*Math.max(0,z)+.012*Math.max(0,-z)-.045*v
      const k=positions.length/3,next=i===segments-1?k-segments+1:k+1
      positions.push(x*r,y,z*r+.006)
      colors.push(c.r,c.g,c.b,1)
      if(k>=segments)indices.push(k-segments,k,next,next,next-segments,k-segments)
    }
  }
  VertexData.ComputeNormals(positions,indices,normals)
  const data=new VertexData(),mesh=new Mesh('rib collar',scene)
  data.positions=positions
  data.normals=normals
  data.indices=indices
  data.colors=colors
  data.applyToMesh(mesh)
  const material=scene.getMaterialByName('rib knit')??new StandardMaterial('rib knit',scene)
  if(material instanceof StandardMaterial)material.specularColor=new Color3(.026,.026,.026)
  mesh.material=material
  mesh.parent=body
}

function print(scene:Scene,kit:string,skin:string,trousers:string,size:number,official:boolean){
  const texture=new DynamicTexture('uniform print',size,scene,true)
  const mat=new StandardMaterial('technical fabric',scene)
  mat.diffuseTexture=texture
  mat.specularColor=new Color3(.016,.017,.019)
  const primary=Color3.FromHexString(kit)
  const gold=primary.r>.75&&primary.g>.54&&primary.b<.35
  const contrast=gold?'#112f54':'#f2f6fa'
  const inset=Color3.Lerp(primary,gold?new Color3(.86,.44,.03):new Color3(.04,.09,.18),.59).toHexString()
  const trim=gold?'#143057':'#ffbf48'
  const shoulder=Color3.Lerp(primary,Color3.FromHexString(gold?'#072040':'#061532'),gold?.95:.81).toHexString()
  const piping=gold?'#fff9cb':'#6bcdfd'
  const context=texture.getContext()
  // DynamicTexture can be clamped by the graphics device on small screens.
  // Keep the UV islands registered, including when mipmaps require POT sizes.
  const {width,height}=texture.getSize()
  context.scale?.(width/1024,height/768)
  const pixelY=(y:number)=>Math.round(y*height/768)*768/height
  let prior:string|undefined
  function identify(name:string,complexion=skin){
    if(name===prior)return
    prior=name
    const c=texture.getContext()
    const rect=(color:string,x:number,y:number,w:number,h:number)=>{
      c.fillStyle=color
      c.fillRect(x,y,w,h)
    }
    rect(kit,0,0,1024,768)
    // End the hem above the hip pivot. The trouser print occupies fewer
    // texels per metre, so a seam across that break would stretch on a run.
    rect(kit===trousers?Color3.Lerp(primary,Color3.FromHexString('#102139'),.10).toHexString():trousers,0,498,1024,270)
    if(official){
      // A plain umpire's polo, with a button placket, chest pocket and
      // narrow navy cuffs. Keep the same bare forearm UV strips.
      for(const x of [0,496,512,1008]){
        rect(trousers,x,331,16,10)
        rect(complexion,x,376,16,123)
      }
      rect('#a2b1bf',246,57,20,113)
      rect('#d9e2ea',249,57,15,110)
      for(const y of [89,123,157])rect(trousers,253,y,7,7)
      rect('#abbac8',319,155,87,93)
      rect(kit,322,160,81,85)
      rect(trousers,319,155,87,6)
      rect('#07111a60',0,498,1024,5)
      texture.update()
      return
    }
    for(const left of [0,512]){
      if(c.createLinearGradient){
        const tonal=c.createLinearGradient(0,18,0,500)
        tonal.addColorStop(0,'#00152b30')
        tonal.addColorStop(.34,'#e0f6ff16')
        tonal.addColorStop(.55,'#adced705')
        tonal.addColorStop(1,gold?'#be540b61':'#06142f82')
        c.fillStyle=tonal
        c.fillRect(left,0,512,498)
      }
      for(const sign of [-1,1]){
        const mid=left+256
        // Snap adjacent rows to the same pixel edge at every atlas size.
        // Fractional scanlines otherwise show the base colour through the yoke.
        const bar=(color:string,x:number,y:number,w:number,h:number)=>
          rect(color,mid+sign*x-(sign<0?w:0),pixelY(y),w,pixelY(y+h)-pixelY(y))
        for(let y=0;y<498;y+=2){
          // A raglan panel extends uninterrupted over the cap into the
          // sleeve. Join the piping to the side seam below the armpit.
          const panel=62+98*smooth((y+42)/193)-19*smooth((y-165)/196)+12*smooth((y-380)/118)
          bar(inset,panel,y,256-panel,2)
          bar('#ffffff30',panel,y,3,2)
          if(y<252){
            // A two-tone shoulder yoke with piping that sweeps over the
            // deltoid. Taper into the underarm instead of ending abruptly.
            const edge=panel+(235-panel)*smooth((y-115)/123)
            bar(shoulder,edge,y,256-edge,2)
            bar(trim,edge,y,5,2)
            bar(piping,edge+7,y,2,2)
            if(y<152)bar('#ffffff24',edge+14,y,4,2)
          }
          if(!left&&y>260){
            const diag=(y-260)*.76
            for(let x=diag%29;x<panel-6;x+=29){
              const width=1+6*smooth((y-260)/194)
              bar('#f8faff22',x,y,width,2)
              bar('#031c362b',x+width,y,3,2)
            }
          }
          if(y>244&&y<458&&y%6===0){
            bar('#0715211f',panel+6,y,58,2)
            bar('#ffffff19',panel+3,y,2,2)
          }
        }
        if(kit===trousers){
          bar(inset,151,498,46,258)
          bar(trim,148,498,3,258)
          bar('#07172942',146,498,2,258)
          bar('#ffffff42',151,498,2,258)
        }
        // Tapered pairs of highlights and shadows at the pocket, knee
        // and boot. The texture follows the length of each trouser leg.
        if(c.quadraticCurveTo){
          const crease=(x:number,y:number,dx:number,dy:number,bow:number)=>{
            const shift=(left?1:-1)*sign
            for(let lift=0;lift<=4;lift+=2){
              c.fillStyle=lift?'#0611250d':'#ffffff18'
              const start=mid+sign*x,end=mid+sign*(x+dx),top=y+lift+shift
              c.beginPath()
              c.moveTo(start,top)
              c.quadraticCurveTo((start+end)/2,top+dy/2+bow,end,top+dy-3*shift)
              c.quadraticCurveTo((start+end)/2,top+dy/2+bow+5,start,top)
              c.fill()
            }
          }
          crease(146,509,-37,33,6)
          crease(135,549,-85,10,-3)
          crease(27,574,71,12,-6)
          crease(140,617,-62,11,-4)
          crease(36,632,65,-4,6)
          crease(130,650,-95,-6,-3)
          crease(42,718,97,-4,-7)
          crease(144,721,-62,6,3)
        }
        // Sleeve islands are reserved at the very edge of each panel.
        bar(shoulder,240,20,16,356)
        bar(piping,240,281,16,6)
        bar(kit,240,289,16,32)
        bar(trim,240,329,16,10)
        bar(complexion,240,376,16,123)
      }
    }
    // A separate colour strip per forearm, on the existing fabric mesh.
    // Wrist tape and undersleeves follow both bones through the elbow.
    const number=name?shirtNumber(name):0
    if(number){
      const sleeve=number%5
      const x=sleeve===1?0:1008
      if(sleeve===1||sleeve===4){
        rect(sleeve===1?'#e1e7ed':shoulder,x,376,16,122)
        for(let y=382;y<496;y+=4)rect('#21354218',x,y,16,1)
        rect(trim,x,459,16,4)
        rect(shoulder,x,464,16,9)
      }
      const tape=number%2?0:1008
      rect('#1f243644',tape,450,16,29)
      rect(number%3?'#f1eee3':shoulder,tape,452,16,25)
      rect(trim,tape,456,16,4)
      rect(number%3?shoulder:kit,tape,468,16,5)
      rect('#ffffff87',tape,473,16,2)
    }
    rect('#07111a60',0,498,1024,5)
    rect(trim,139,138,48,43)
    rect(inset,142,141,42,40)
    for(let j=0;j<8;j++){
      rect(trim,139+j*3,181+j*2,48-j*6,2)
      if(j<7)rect(inset,142+j*3,181+j*2,42-j*6,2)
    }
    texture.drawText('QC',144,173,'bold 24px Arial','#ffffff',null,true,false)
    for(let j=0;j<3;j++)rect(contrast,332+j*14,167-j*8,10,10+j*8)
    const type='italic bold 49px Arial'
    c.font=type
    texture.drawText('QUICKCRIC',258-c.measureText('QUICKCRIC').width/2,266,type,'#030e2450',null,true,false)
    texture.drawText('QUICKCRIC',256-c.measureText('QUICKCRIC').width/2,263,type,contrast,null,true,false)
    if(name){
      const surname=name.split(' ').at(-1)!.slice(0,10).toUpperCase()
      const label=(s:string,y:number,size:number)=>{
        const font=`bold ${size}px Arial`
        c.font=font
        texture.drawText(s,768-c.measureText(s).width/2,y,font,contrast,null,true,false)
      }
      label(surname,165,Math.min(42,Math.floor(399/surname.length)))
      label(String(number),363,209)
    }
    // Knit ribs, double-stitched hems and panel seams stay registered
    // with the print as the torso and sleeves move.
    for(const left of [0,512]){
      // Tapered pairs of light and shade model the compressed fabric at
      // the waist and the tension lines where the sleeves pull on the chest.
      if(c.quadraticCurveTo){
        const fold=(x:number,y:number,dx:number,dy:number,bend:number,width:number)=>{
          const middle=left+x+dx*.5
          for(const lift of [-.7,0,.48]){
            const top=y+width*lift
            c.fillStyle=lift<0?'#ffffff24':lift===0?'#07112821':'#06112c11'
            c.beginPath()
            c.moveTo(left+x,top)
            c.quadraticCurveTo(middle,top+dy*.5+bend,left+x+dx,top+dy)
            c.quadraticCurveTo(middle,top+dy*.5+bend+width,left+x,top)
            c.fill()
          }
        }
        fold(114,159,94,60,-22,12)
        fold(395,168,-101,72,-15,13)
        fold(397,282,-126,58,-6,15)
        fold(99,307,123,53,12,13)
        fold(126,390,226,25,29,15)
        fold(415,366,-172,57,-12,18)
        fold(112,432,105,43,-4,11)
        fold(397,437,-205,32,31,15)
        fold(179,69,26,74,-18,8)
      }
      for(let x=22;x<490;x+=5)rect('#eff6fd0b',left+x,4,1,488)
      for(let y=4;y<494;y+=5)rect('#0b13220c',left+20,y,472,1)
      for(let x=21;x<490;x+=8){
        rect('#f8fafc40',left+x,488,4,2)
        rect('#07172959',left+x,492,4,2)
      }
    }
    texture.update()
  }
  identify('')
  return {mat,identify}
}

export function makeUniform(scene:Scene,node:TransformNode,kit:string,skin:string,trousers:string,defaultBuild:number,size=512,compact=false,official=false){
  const {vertices,indices,colors,uvs,seams,sleeves,offsets}=compact
    ?compactCut??(compactCut=pattern(true)):cut??(cut=pattern())
  const drape=new Float32Array(sleeves.length*3)
  const data=new VertexData(),mesh=new Mesh('player uniform',scene)
  const p=new Float32Array(vertices.length*3), normals=new Float32Array(p.length)
  data.positions=p
  data.indices=indices
  data.normals=normals
  data.uvs=uvs
  data.colors=colors
  data.applyToMesh(mesh,true)
  mesh.parent=node
  const {mat,identify}=print(scene,kit,skin,trousers,size,official)
  mesh.material=mat
  let build=defaultBuild
  const frames:Frame[]=[]
  const skinPoint=(part:typeof vertices[number]['first'],w:number,k:number)=>{
    const frame=frames[part.bone]
    const {a,axis,right,front}=frame
    const x=part.x*build,z=part.z*build
    p[k]+=w*(a.x+axis.x*part.y+right.x*x+front.x*z)
    p[k+1]+=w*(a.y+axis.y*part.y+right.y*x+front.y*z)
    p[k+2]+=w*(a.z+axis.z*part.y+right.z*x+front.z*z)
  }
  function pose(body:TransformNode,joints:Limb[],width=build){
    build=width
    const q=Quaternion.FromEulerVector(body.rotation)
    const across=xAxis.clone().applyRotationQuaternionInPlace(q)
    const origin=body.position
    for(let i=0;i<2;i++){
      const {hip,knee,ankle,shoulder,bend,grip}=joints[i]
      const n=i*4
      frames[n]=frame(hip,knee,xAxis)
      frames[n+1]=frame(knee,ankle,xAxis)
      // Transport the sleeve from an outstretched arm. Projecting the
      // chest axis onto a raised arm reverses the front of the cloth,
      // squeezing the shoulder to a point as the bowler reaches overhead.
      const side=i?1:-1
      const upperAxis=bend.subtract(shoulder)
      const lift=Quaternion.FromUnitVectorsToRef(across.scale(side),upperAxis.normalizeToNew(),new Quaternion())
      const upper=frames[n+2]={a:shoulder,axis:upperAxis,
        right:new V(0,side,0).applyRotationQuaternionInPlace(q).applyRotationQuaternionInPlace(lift),
        front:new V(0,0,1).applyRotationQuaternionInPlace(q).applyRotationQuaternionInPlace(lift)}
      const axis=grip.subtract(bend)
      // Transport the sleeve frame through the elbow. Using the chest
      // axis again at the wrist can flip the skin inside out mid-swing.
      const turn=Quaternion.FromUnitVectorsToRef(upper.axis.normalizeToNew(),axis.normalizeToNew(),new Quaternion())
      frames[n+3]={a:bend,axis,right:upper.right.clone().applyRotationQuaternionInPlace(turn),
        front:upper.front.clone().applyRotationQuaternionInPlace(turn)}
    }
    frames[8]={a:origin,right:across,axis:new V(0,1,0).applyRotationQuaternionInPlace(q),
      front:new V(0,0,1).applyRotationQuaternionInPlace(q)}
    p.fill(0)
    for(let i=0;i<vertices.length;i++){
      const k=3*i
      const {weight,lower,twist,first,second,trunk}=vertices[i]
      if(weight<1){
        skinPoint(trunk,(1-weight)*twist,k)
        const w=(1-weight)*(1-twist)
        p[k]+=w*(origin.x+trunk.x*build)
        p[k+1]+=w*(origin.y+trunk.y)
        p[k+2]+=w*(origin.z+trunk.z*build)
      }
      if(weight>0){
        if(lower<1)skinPoint(first,weight*(1-lower),k)
        if(lower>0)skinPoint(second,weight*lower,k)
      }
    }
    for(let pass=0;pass<2;pass++){
      let k=0
      for(const {a,neighbors,relax} of sleeves){
        for(let j=0;j<3;j++){
          let sum=0
          for(const n of neighbors)sum+=p[n+j]
          drape[k++]=lerp(p[a+j],sum/neighbors.length,relax)
        }
      }
      k=0
      for(const {a,b} of sleeves)for(let j=0;j<3;j++)p[a+j]=p[b+j]=drape[k++]
    }
    clothNormals(p,offsets,normals)
    for(const {a,b} of seams){
      const x=normals[a]+normals[b],y=normals[a+1]+normals[b+1],z=normals[a+2]+normals[b+2]
      const length=Math.sqrt(x*x+y*y+z*z)||1
      normals[a]=normals[b]=x/length
      normals[a+1]=normals[b+1]=y/length
      normals[a+2]=normals[b+2]=z/length
    }
    mesh.updateVerticesData('position',p,true)
    mesh.updateVerticesData('normal',normals)
    // Updating extents in Babylon 6 resets the box to local coordinates.
    // Even with a stationary parent (umpire, batter at guard, paused replay)
    // the new bounds must return to the crease before frustum culling.
    mesh.computeWorldMatrix(true)
  }
  return {pose,identify,mesh,frames}
}
