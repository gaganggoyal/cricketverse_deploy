import '@babylonjs/core/Meshes/thinInstanceMesh'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import type { Scene } from '@babylonjs/core/scene'
import { contact, decisionTime, playback, secondsAt, trajectory, unit } from '@/game/flight'
import type { Delivery } from '@/game/engine'
import { crowdPart } from './crowdGeometry'

function batch(scene:Scene,material:StandardMaterial,part:string,count:number) {
  const mesh=crowdPart(scene,part)
  mesh.material=material
  mesh.alwaysSelectAsActiveMesh=true
  mesh.isPickable=false
  const matrices=new Float32Array(count*16), colors=new Float32Array(count*4)
  for(let j=15;j<matrices.length;j+=16)matrices[j]=1
  function place(i:number,x:number,y:number,z:number,sin:number,cos:number,w:number,h:number,d:number,lean=0,tilt=0,level=1) {
    const j=i*16
    matrices[j]=w*cos;matrices[j+2]=-w*sin
    matrices[j+4]=lean*cos+h*tilt*sin;matrices[j+5]=h*level;matrices[j+6]=-lean*sin+h*tilt*cos
    matrices[j+8]=d*sin*level;matrices[j+9]=-d*tilt;matrices[j+10]=d*cos*level
    matrices[j+12]=x;matrices[j+13]=y;matrices[j+14]=z
  }
  function flush() {
    if(mesh.thinInstanceCount)mesh.thinInstanceBufferUpdated('matrix')
    else {
      mesh.thinInstanceSetBuffer('matrix',matrices,16,false)
      mesh.thinInstanceSetBuffer('color',colors,4,true)
    }
  }
  return {place,colors,flush,matrices,mesh}
}

// Fit the bent arm between shoulder and target palm. The local Y axis points
// at the palm. Bend the elbow down and out, more as the hand moves closer.
function arm(m:Float32Array,j:number,x:number,y:number,z:number,sin:number,cos:number,
             side:number,dx:number,dy:number,dz:number) {
  const length=Math.sqrt(dx*dx+dy*dy+dz*dz)
  const bx=dy*.75+dz,by=dz*side*.79-dx*.75,bz=-dx-dy*side*.79
  const scale=1/Math.max(1e-6,Math.sqrt(bx*bx+by*by+bz*bz))
  const rx=bx*scale, ry=by*scale, rz=bz*scale
  const bend=(.33-length*.35)/Math.max(1e-6,length)
  const ex=(ry*dz-rz*dy)*bend,ey=(rz*dx-rx*dz)*bend,ez=(rx*dy-ry*dx)*bend
  m[j]=rx*cos+rz*sin;m[j+1]=ry;m[j+2]=rz*cos-rx*sin
  m[j+4]=dx*cos+dz*sin;m[j+5]=dy;m[j+6]=dz*cos-dx*sin
  m[j+8]=ex*cos+ez*sin;m[j+9]=ey;m[j+10]=ez*cos-ex*sin
  m[j+12]=x;m[j+13]=y;m[j+14]=z
}

// Fold a rigid sign up from the lap. Its centre and both wrists follow the
// same arc. Local -Z rotates from facing up to facing the playing field.
function placard(m:Float32Array,j:number,x:number,y:number,z:number,sin:number,cos:number,lift:number) {
  const up=Math.sin(lift*Math.PI*.5),back=Math.cos(lift*Math.PI*.5)
  m[j]=cos;m[j+2]=-sin
  m[j+4]=back*sin;m[j+5]=up;m[j+6]=back*cos
  m[j+8]=up*sin;m[j+9]=-back;m[j+10]=up*cos
  m[j+12]=x;m[j+13]=y;m[j+14]=z
}

// Rotate the flag about the supporter's wrist in the plane of the stand.
function waveFlag(m:Float32Array,j:number,x:number,y:number,z:number,sin:number,cos:number,angle:number){
  const s=Math.sin(angle),c=Math.cos(angle)
  m[j]=c*cos;m[j+1]=-s;m[j+2]=-c*sin
  m[j+4]=s*cos;m[j+5]=c;m[j+6]=-s*sin
  m[j+8]=sin;m[j+10]=cos
  m[j+12]=x;m[j+13]=y;m[j+14]=z
}

function smooth(x:number) {
  const k=unit(x)
  return k*k*(3-2*k)
}

export function stands(scene:Scene,bat:string,bowl:string,compact:boolean) {
  const seats=compact?432:552, count=seats*(compact?3:6)
  const material=new StandardMaterial('supporters',scene)
  material.specularColor=Color3.Black()
  const terrace=crowdPart(scene,compact?'compact':'full')
  terrace.material=material
  terrace.isPickable=false
  const shirts=batch(scene,material,'jersey',count),heads=batch(scene,material,'head',count)
  const hair=batch(scene,material,'hair',count),arms=batch(scene,material,'arms',count*2)
  const shoes=batch(scene,material,'shoes',count),thighs=batch(scene,material,'thighs',count)
  const thighLength=.475
  const trousers=[[.31,.37,.47,1],[.47,.45,.41,1],[.31,.33,.37,1]]
  const palette=[bat,bowl,'#d9d7d3','#aa5049','#307779','#38465a','#c58153','#467e99']
  const colours=palette.map(hex=>Color3.FromHexString(hex).asArray().concat(1))
  const skin=['#af7149','#814625','#df945d','#efb383','#a36140','#f2c497'].map(hex=>Color3.FromHexString(hex).asArray().concat(1))
  // Seeded once per stand, independent of the scorer and of the replay clock.
  let seed=7951,cardCount=0,flagCount=0
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
  const fans=Array.from({length:count},(_,i)=>{
    const row=Math.floor(i/seats)
    // Stagger adjacent rows and limit seat jitter so shoes fit between
    // the hips of the two supporters on the tread below.
    const a=2*Math.PI*(i%seats+.5*(row%2)+.045*(random()-.5))/seats
    const sin=Math.sin(a),cos=Math.cos(a),r=70.3+row*.68
    const x=r*sin,z=r*cos
    // Neighbouring sections favour one team without wearing identical kits.
    const side=Number(random()>.5+.31*Math.cos(a*9))
    const build=.84+.32*random(),width=.84+.29*random()
    const cap=random()<.23
    const top=random()<.63?side:2+Math.floor(random()*6)
    const face=skin[Math.floor(random()*skin.length)]
    shirts.colors.set(colours[top],4*i)
    heads.colors.set(face,4*i)
    hair.colors.set(cap?colours[side]:random()>.91?[.64,.57,.5,1]:[.11,.08,.06,1],4*i)
    arms.colors.set(face,8*i);arms.colors.set(face,8*i+4)
    const card=side===0&&random()<.16?cardCount++:-1
    const floor=1.10+.49*row
    const seat=floor+.495+.05*(random()-.5)+(random()<.14?.026:0)
    const delay=.07+row*.021+.22*random(),phase=random()*6.28,pace=1.7+random()*1.1
    const style=random(),hairLength=cap?1:.86+random()**3*1.2
    // Leave gaps between poles and keep the sightlines of lower rows clear.
    const flag=i>=count-seats&&i%2===0&&card<0&&style>.87?flagCount++:-1
    const kneeX=x-thighLength*sin,kneeZ=z-thighLength*cos
    shoes.place(i,kneeX,floor,kneeZ,sin,cos,width,(seat-floor)/.425,1)
    const tint=trousers[Math.floor(phase/6.28*trousers.length)]
    shoes.colors.set(tint,4*i);thighs.colors.set(tint,4*i)
    // Keep one object shape for every seat in the animation loop.
    return {sin,cos,kneeX,kneeZ,y:seat,side,build,width,cap,card,
      delay,phase,pace,style,hairLength,flag}
  })
  shoes.flush()
  const flags=batch(scene,material,'flag',flagCount)
  for(const {flag,side} of fans)if(flag>=0)flags.colors.set(colours[side],4*flag)
  const four=batch(scene,material,'four',cardCount),six=batch(scene,material,'six',cardCount)
  four.colors.fill(1);six.colors.fill(1)
  four.mesh.setEnabled(false);six.mesh.setEnabled(false)

  let previous:Delivery|undefined,last=-1,lastIdle=-1
  return function draw(e:Delivery|undefined,t:number,idleSeconds=0) {
    // Sample by absolute time, including when seeking backwards. The idle
    // crowd can run at a lower update rate than the players in the foreground.
    // The four-second opening shot has no delivery yet. Loop the sway
    // back to the resting pose as the camera settles on the wicket.
    const elapsed=e?secondsAt(e,t):4*(unit(t)%1)
    const hz=!e||t<contact?(compact?10:12):(compact?18:24)
    const now=Math.floor(elapsed*hz)/hz
    const idle=Math.floor(idleSeconds*hz)/hz
    if(e===previous&&now===last&&idle===lastIdle)return
    previous=e;last=now;lastIdle=idle
    const boundary=e?.outcome==='4'||e?.outcome==='6'
    const fielding=e?.is_wicket||e?.cue==='saved'
    const cheeringSide=Number(fielding)
    const after=e?now-secondsAt(e,decisionTime(e)):-1
    const reacting=after>0&&(fielding||boundary)
    const card=after<=0?undefined:e?.outcome==='4'?four:e?.outcome==='6'?six:undefined
    four.mesh.setEnabled(card===four);six.mesh.setEnabled(card===six)
    const airTime=e&&(e.outcome==='6'||e.wicket_type==='Caught')?now-secondsAt(e,contact):-1
    // Sample the same point at every seek, independent of the frame rate.
    const [bx,by,bz]=e?trajectory(e,playback(e,now/secondsAt(e,1))):[0,1,0]
    const attention=1-smooth((after-.26)/1.35)
    const track=attention*Math.min(1,72/Math.max(1,Math.hypot(bx,bz)))
    const angle=e?Math.atan2(e.landing.x,-e.landing.z):0
    const sx=Math.sin(angle),sz=Math.cos(angle)
    // Keep the gaze and the timing of signs locked to the ball during a
    // hold. Only the body rhythm continues between deliveries.
    const time=now+idle+((e?.over??0)*6+(e?.ball??0))*7
    for(let i=0;i<count;i++){
      const {sin,cos,kneeX,y,kneeZ,phase,pace,delay,side,build,width,cap,hairLength,style,card:slot,flag}=fans[i]
      // No seat can react before the decision. The sway and the airborne
      // anticipation still run independently while the ball is in flight.
      const age=reacting?after-delay-.19*(1-sx*sin-sz*cos):0
      const support=side===cheeringSide
      const react=age>0?smooth(age/.36):0
      const cheer=support?react:0, slump=support?0:react
      const anticipation=airTime<0?0:smooth((airTime-delay)/.69)*(1-smooth(age/.4))
      const beat=phase+time*(e?pace:pace<2.4?Math.PI*.5:Math.PI)
      const sway=Math.sin(beat)
      const jump=cheer?cheer*(.045+.051*Math.sin(beat*4)):0
      const rise=.019+.011*sway+.126*anticipation+cheer*(style<.23?.11:.339)+jump-.018*slump
      // Rotate both thighs around the planted knees. The waist follows
      // the same arc as the legs straighten, keeping their length fixed.
      const back=Math.sqrt(Math.max(0,thighLength*thighLength-rise*rise))
      const x=kneeX+back*sin,z=kneeZ+back*cos,height=y+rise
      thighs.place(i,kneeX,y,kneeZ,sin,cos,width,thighLength,1,0,back/thighLength,rise/thighLength)
      const lean=.061*sway+(cheer?.12*cheer*Math.sin(beat*1.7):0)
      const forward=.028+.045*style+.063*anticipation+.079*slump
      const hx=x-forward*sin+lean*.58*cos,hz=z-forward*cos-lean*.58*sin
      const hy=height+.619*build-.07*slump
      shirts.place(i,x,height,z,sin,cos,width,build,1,lean)
      // Turn toward the ball as it travels. Blending some of the pitch into
      // the sightline avoids a sudden neck flip as a six passes overhead.
      const focus=track*(.45+.28*style)
      const vx=x-focus*bx,vz=z-focus*bz
      const radial=Math.sqrt(vx*vx+vz*vz)
      const yawSin=vx/radial,yawCos=vz/radial
      const vy=(by-hy)*attention-3*slump
      const scale=1/Math.sqrt(radial*radial+vy*vy)
      const tilt=vy*scale,level=radial*scale
      heads.place(i,hx,hy,hz,yawSin,yawCos,1,1,1,lean,tilt,level)
      const capOffset=cap?-.039:.028
      const hem=cap?.069:-.052*(hairLength-1)
      const depth=capOffset*level+hem*tilt
      hair.place(i,hx+depth*yawSin,hy+hem*level-capOffset*tilt,hz+depth*yawCos,
        yawSin,yawCos,1.02,cap?.66:hairLength,cap?1.52:1.01,lean,tilt,level)

      const shoulderY=height+.421*build
      const shoulderX=x+.42*lean*cos,shoulderZ=z-.42*lean*sin
      const displaying=slot>=0&&card
      const clap=style<.33
      const handsOnHead=style>.55?slump:0
      const lift=cheer+handsOnHead
      const high=.472+.044*sway
      const palmY=-.395+(.395+high)*cheer
      const palmZ=-.255+.045*cheer-.68*cheer*(1-cheer)
      if(displaying){
        placard(displaying.matrices,slot*16,shoulderX+palmZ*sin,shoulderY+palmY,shoulderZ+palmZ*cos,sin,cos,cheer)
      }
      for(let j=0;j<2;j++){
        const sign=2*j-1
        const offset=.194*width*sign
        // Between deliveries some supporters clasp their hands, lean
        // on a palm or wave. Move both hands back onto a sign in unison.
        const waving=slot<0&&style>.83&&sign>0
        const chin=slot<0&&style<.19&&sign<0
        const restX=waving?.08+.054*sway:chin?-.16:.035-.208*style
        const restY=waving?.35+.062*sway:chin?.089:-.387+.109*style+.026*sway*sign
        const restZ=waving?-.22:chin?-.174:-.255-.088*style
        let dx=restX,dy=restY,dz=restZ
        if(flag>=0&&j){
          const sweep=Math.sin(beat*(e?1.7+.18*style:2))
          dx=.075+(.058+.08*cheer)*sweep
          dy=.277+.15*cheer-.457*slump+.06*sway
          dz=-.248-.089*slump
          waveFlag(flags.matrices,flag*16,shoulderX+(offset+dx)*cos+dz*sin,
            shoulderY+dy,shoulderZ-(offset+dx)*sin+dz*cos,sin,cos,
            .08+.45*slump+(.19+.24*cheer)*sweep)
        }else if(displaying){
          dx=.249-.194*width;dy=palmY;dz=palmZ
        }else if(lift){
          // Clap at chest height, cover the temples, pump a fist or wave.
          if(handsOnHead){
            dx=.125-.194*width;dy=.215;dz=-.108
          }else if(clap){
            dx=.044-.194*width+.07*(1+Math.sin(beat*6.7))
            dy=.036+.06*sway;dz=-.352
          }else if(style>.78&&j){
            dx=.093;dy=-.239;dz=-.319
          }else{
            dx=.134+.116*Math.sin(beat*2+sign)
            dy=.467+.091*Math.sin(beat*4+j);dz=-.163
          }
          dx=restX+(dx-restX)*lift;dy=restY+(dy-restY)*lift
          dz=restZ+(dz-restZ)*lift-.68*lift*(1-lift)
        }
        arm(arms.matrices,(i*2+j)*16,shoulderX+offset*cos,shoulderY,shoulderZ-offset*sin,
          sin,cos,sign,sign*dx,dy,dz)
      }
    }
    thighs.flush();shirts.flush();heads.flush();arms.flush();hair.flush();flags.flush();card?.flush()
  }
}
