import { ballRadius, ballScale, direct, type CameraPosition } from './director'
import { playerLens } from './playerLens'
import { RenderDensity } from './renderDensity'
import type { Quality } from '../arena/Picture'
import { Engine } from '@babylonjs/core/Engines/engine'
import { Scene } from '@babylonjs/core/scene'
import { Vector3 as V, Quaternion } from '@babylonjs/core/Maths/math.vector'
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color'
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera'
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight'
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { MeshBuilder as M } from '@babylonjs/core/Meshes/meshBuilder'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { upperStand } from './upperStand'
import { boards } from './boards'
import { sky, floodlights } from './lighting'
import { actionTimes, contact, decisionTime, deliveryPhysics, field, finish, keeperBall, keeperStation, lerp, release, secondsAt, stumping, trajectory, unit, type Point } from '@/game/flight'
import { brokenWicket, stumpWidth, wicketZ } from '@/game/bowled'
import { keeperRead, keeperTake } from '@/game/keeper'
import { runningPose, sculpt, shortHair, skinTone } from './athlete'
import { bowlingPose, bowlingRun, deliveryStride } from './bowling'
import { battingPose, charge, chargeStep } from './batting'
import { betweenWickets, crossed, partnerLeg, pivotAnkle, sprintProgress, strikerLeg, strikerZ, type Pivot } from './running'
import { reaction } from './reactions'
import { blinkAt, matchPortrait, playerNeck, portraitId, portraitSkin } from './portrait'
import { collar, makeUniform, playerBuild, shirtNumber, type Limb } from './uniform'
import { makeCap, makeHelmet, makePad, makeBlade, makeGrip } from './equipment'
import { bowlingGrip, glove, shoe, soleDrop } from './extremities'
import { contactShadows, passiveShadows } from './contactShadows'
import { innerRing, playingSurface } from './pitch'
import { scoreboard } from './scoreboard'
import { fieldingPlan, throwStep, type FieldingPlay } from './fielding'
import { stands } from './stands'
import type { Delivery } from '@/game/engine'

type Rig = 'striker' | 'bowler' | 'partner' | 'fielder' | 'keeper' | 'umpire'
type Cast = {striker:string;partner:string;bowler:string;keeper?:string;women?:ReadonlySet<string>}
const pi = Math.PI
// Babylon builds a torus in XZ. The bowler's seam runs between the
// index and middle fingers, in the hand's YZ plane.
const seamPlane=Quaternion.FromEulerAngles(0,0,-pi/2)
const up = new V(0,1,0)
const white = '#f5f7fa', navy = '#142035'
const v = (x: number, y: number, z: number) => new V(x,y,z)
const smooth=(t:number)=>unit(t)**2*(3-2*unit(t))

function gripRotation(x:V,wrist:V,carry:number){
  // Release the top glove before the bat rolls past the forearm. Rotate
  // the knuckles out through a quarter turn, then follow the running
  // wrist directly. The pose must also work on a backward replay seek.
  const releaseAt=.32
  let free:Quaternion|undefined
  if(carry>0){
    free=Quaternion.FromUnitVectorsToRef(up,wrist,new Quaternion())
    if(carry<1){
      const twist=pi*.5*smooth((1-carry)/(1-releaseAt))
      free.multiplyInPlace(Quaternion.RotationAxis(up,twist))
    }
    if(carry>=releaseAt)return free
  }
  const z=V.Cross(x,wrist).normalize()
  const held=Quaternion.RotationQuaternionFromAxis(x,V.Cross(z,x),z)
  return free?Quaternion.Slerp(held,free,smooth(carry/releaseAt)):held
}

export class CricketEngine {
  readonly spectators:number
  readonly ready:Promise<void>
  private engine: Engine
  private scene: Scene
  private camera: FreeCamera
  setPitch!: ReturnType<typeof playingSurface>
  setScore!: ReturnType<typeof scoreboard>
  private focus?: ReturnType<typeof playerLens>
  private mats = new Map<string,StandardMaterial>()
  private runner: ReturnType<CricketEngine['person']>
  private fielding?: ReturnType<typeof fieldingPlan>
  private ball: Mesh
  private trail: Mesh[] = []
  private batsman: ReturnType<CricketEngine['person']>
  private partner: ReturnType<CricketEngine['person']>
  private bowler: ReturnType<CricketEngine['person']>
  private umpire: ReturnType<CricketEngine['person']>
  private keeper: ReturnType<CricketEngine['person']>
  private substitutes=new Map<Rig,ReturnType<CricketEngine['person']>>()
  private players: TransformNode[] = []
  private middle!: Mesh
  private bails: Mesh[] = []
  private flashes: Mesh[] = []
  private observer?: ResizeObserver
  private last?: Delivery
  private progress = 0
  private angle:CameraPosition = false
  private supporters?:ReturnType<typeof stands>
  private upper?:ReturnType<typeof upperStand>
  private ribbons?:ReturnType<typeof boards>
  private power = false
  private stopped = false
  private density:RenderDensity
  private readonly compact:boolean
  private pictureHeight=0
  private verticalExpansion=1

  constructor(canvas: HTMLCanvasElement, bat: string, bowl: string, private night: boolean, renderer?: Engine, private women=false, private quality:Quality='Auto', cast?: Cast, private onFailure?:()=>void) {
    this.engine = renderer ?? new Engine(canvas, quality!=='Compact', { stencil:false, preserveDrawingBuffer:false })
    try {
      this.density=new RenderDensity(quality)
      this.resizeBuffer()
      const s = this.scene = new Scene(this.engine)
      s.clearColor = night ? new Color4(.025,.055,.115,1) : new Color4(.52,.73,.91,1)
      const cam = this.camera = new FreeCamera('director', v(0,11,-60), s)
      cam.minZ = .1
      cam.maxZ = 340
      if(quality==='Full')this.focus=playerLens(s,cam)
      const light = new HemisphericLight('sky',v(0,1,0),s)
      light.intensity = night?.64:.66
      light.diffuse = new Color3(.88,.93,1)
      light.groundColor = Color3.FromHexString('#736675')
      const key = new DirectionalLight('key',v(-.5,-1,.55),s)
      key.intensity = night?.85:.89
      key.diffuse=new Color3(1,.956,.905)
      const edge=new DirectionalLight('rim',v(.7,-.37,-.84),s)
      edge.intensity=night?.29:.21
      edge.diffuse=new Color3(.78,.86,1)
      // Low fill from the grandstand opposite the key. The opposing ends
      // should both read under the lights, including faces under a brim.
      const fill=new DirectionalLight('grandstand',v(.54,-.12,-1),s)
      fill.intensity=night?.32:.23
      fill.diffuse=new Color3(1,.941,.867)
      fill.specular=Color3.Black()
      this.ground(night,bat,bowl)
      const compact=this.compact=quality==='Compact'||(quality==='Auto'&&this.engine.getRenderWidth()<=950)
      if(this.engine.getCaps().instancedArrays)this.supporters=stands(s,bat,bowl,compact)
      this.spectators=this.supporters?(compact?1296:3312):0
      // Start with the active cast so opening readiness doesn't wait on
      // head maps for temporary stand-ins or the unused side of a mixed XI.
      const starter=(kind:keyof Omit<Cast,'women'>,kit:string,index:number)=>{
        const name=cast?.[kind]
        return this.person(kind,kit,index,false,name?cast?.women?.has(name):undefined,name)
      }
      this.batsman = starter('striker',bat,0)
      this.bowler = starter('bowler',bowl,1)
      this.partner = starter('partner',bat,2)
      this.runner = this.person('fielder',bowl,3)
      this.keeper=starter('keeper',bowl,4)
      this.players.push(this.keeper.node)
      for (let i = 1; i < 10; i++) {
        const rig = this.person('fielder',bowl,i,true)
        rig.pose(0)
        // Bake boots onto the outfield, two centimetres below the strip.
        rig.node.position.y=-.02
        rig.node.computeWorldMatrix(true)
        // The fielders share a material palette and move as units in wide shots.
        const parts=rig.node.getChildMeshes() as Mesh[]
        for(const part of parts){
          if(!part.isVerticesDataPresent('color'))part.setVerticesData('color',new Float32Array(part.getTotalVertices()*4).fill(1))
          if(!part.isVerticesDataPresent('uv'))part.setVerticesData('uv',new Float32Array(part.getTotalVertices()*2))
        }
        const merged = Mesh.MergeMeshes(parts,true,true,undefined,false,true)!
        rig.node.dispose()
        this.players.push(merged)
      }
      passiveShadows(s,this.players.slice(1),night)
      this.umpire=this.person('umpire','#d92947',10)
      if(cast)this.lineup(cast)
      this.umpire.node.position.set(.16,0,-11.55)
      this.ball = this.oval('#fffdf3',ballRadius,ballRadius,ballRadius)
      const leather=this.mat('#fffdf3')
      leather.emissiveColor=new Color3(.21,.21,.18)
      leather.specularColor=new Color3(.19,.19,.18)
      const seam=M.CreateTorus('seam',{diameter:.078,thickness:.0028,tessellation:20},s)
      seam.material=this.mat('#afa38d')
      seam.parent=this.ball
      for(let i=0;i<14;i++) {
        const radius = .034*(1-i/15)
        const dot = this.oval('#e0ff8a',radius,radius,radius)
        dot.material = this.mat('#e0ff8a',true)
        this.trail.push(dot)
      }
      this.observer = new ResizeObserver(()=>this.redraw(true))
      // Babylon's legacy requestPointerLock type differs from lib.dom's Element.
      this.observer.observe(canvas as unknown as Element)
      this.redraw()
      // Scene readiness covers pending image requests and shader compilation.
      // Paint again before the first delivery can start on the match clock.
      this.ready=s.whenReadyAsync().then(()=>this.redraw())
    } catch (error) {
      // Construction can fail before React receives a reference to dispose.
      // Engine disposal also releases a partially constructed scene.
      if (!this.stopped) {
        this.stopped = true
        this.observer?.disconnect()
        try { this.engine.dispose() } catch { /* Preserve the setup error. */ }
      }
      throw error
    }
  }
  private resizeBuffer(){
    const canvas=this.engine.getRenderingCanvas()
    const ratio=this.density.ratio(window.devicePixelRatio||1,canvas?.clientWidth||0,canvas?.clientHeight||0)
    if(this.engine.getHardwareScalingLevel()!==1/ratio)this.engine.setHardwareScalingLevel(1/ratio)
    else this.engine.resize()
    // Honour both the CSS footprint on high-DPI screens and the smaller
    // drawing buffer when Auto reduces resolution. Avoid layout reads in draw.
    const height=this.engine.getRenderHeight(true)
    this.pictureHeight=Math.min(height,canvas?.clientHeight||height)
    // Direction is composed for 16:9. Expand vertically on taller screens
    // to retain the horizontal edges, including the fielder on a wide shot.
    const width=this.engine.getRenderWidth(true)
    this.verticalExpansion=width>0?Math.max(1,16*height/(9*width)):1
  }
  frameInterval(ms:number){
    if(!this.stopped&&this.density.sample(ms))this.resizeBuffer()
  }
  // Resize, texture and scene callbacks can arrive while playback is paused
  // or after leaving the screen, outside the broadcast's animation loop.
  private redraw(resize=false) {
    if(this.stopped)return
    try {
      if(resize)this.resizeBuffer()
      this.draw(this.last,this.progress,this.angle,this.power)
    } catch(error) {
      // The same context loss can break teardown. The tracker must still
      // take over when an observer fires outside the playback loop.
      try { this.dispose() } catch { /* Keep the original draw failure. */ }
      if(!this.onFailure)throw error
      this.onFailure()
    }
  }
  private mat(hex: string,lit=false) {
    const key = hex + lit
    const existing = this.mats.get(key)
    if (existing) return existing
    const mat = new StandardMaterial(key,this.scene)
    mat.diffuseColor = Color3.FromHexString(hex)
    mat.specularColor = new Color3(.04,.04,.04)
    if(lit) {mat.emissiveColor = mat.diffuseColor;mat.disableLighting = true}
    this.mats.set(key,mat)
    return mat
  }
  private box(color:string,w:number,h:number,d:number,x=0,y=0,z=0) {
    const mesh = M.CreateBox('detail',{width:w,height:h,depth:d},this.scene)
    mesh.position.set(x,y,z)
    mesh.material = this.mat(color)
    return mesh
  }
  private oval(color:string,x:number,y:number,z:number) {
    const mesh = M.CreateSphere('curve',{segments:7,diameterX:x*2,diameterY:y*2,diameterZ:z*2},this.scene)
    mesh.material = this.mat(color)
    return mesh
  }
  private ground(night:boolean,bat:string,bowl:string) {
    const s = this.scene
    sky(s,night)
    this.setPitch=playingSurface(s,night)
    this.setScore=scoreboard(s,night)
    for (const side of [-1,1]) {
      for(const z of [8.84,wicketZ]) this.box(white,3.2,.01,.052,0,.026,z*side)
      for(const x of [-1.32,1.32]) this.box(white,.055,.01,2.5,x,.026,10.08*side)
      for (const x of [-.107,0,.107]) {
        const stump=this.box('#1751ad',stumpWidth,.71,stumpWidth,x,.37,wicketZ*side)
        this.box(white,.036,.08,.036,0,.23,0).parent=stump
        if(side===1&&x===0)this.middle=stump
      }
      for(const x of [-.055,.055]) {
        const bail = this.box('#ff723c',.112,.028,.027,x,.74,wicketZ*side)
        this.bails.push(bail)
      }
    }
    innerRing(s).material=this.mat(white)
    const rope=M.CreateTorus('rope',{diameter:132,thickness:.23,tessellation:128},s)
    rope.material=this.mat(white)
    // Continuous crowd terraces and digital perimeter boards, viewed from inside.
    function ring(r:number,h:number,y:number) {
      const wall=M.CreateCylinder('terrace',{diameterTop:r*2+h*.6,diameterBottom:r*2,height:h,tessellation:100,sideOrientation:Mesh.BACKSIDE,cap:Mesh.NO_CAP},s)
      wall.position.y=y
      return wall
    }
    const terrace = this.mat('#e9edfa',true)
    this.upper=upperStand(terrace,night,bat,bowl)
    for(let tier=0;tier<4;tier++){
      const bank=ring(74+tier*1.425,4.75,2.675+tier*4.75)
      bank.rotation.y=tier*.408
      bank.material=terrace
    }
    this.ribbons=boards(s,night)
    for(const y of [5.05,14.55])ring(73.8+y*.3,.3,y).material=this.mat(navy)
    if (night) {
      // Short, sparse camera flashes on the terraces during big shots.
      for(let i=0;i<24;i++){
        const angle=i*2.4, y=3+(i*7)%14, r=73+.3*y
        const flash=this.oval(white,.16,.16,.16)
        flash.position.set(Math.sin(angle)*r,y,Math.cos(angle)*r)
        flash.material=this.mat(white,true)
        this.flashes.push(flash)
      }
      floodlights(s)
      for (let i=0;i<8;i++) {
        const a = i*pi/4
        this.box(navy,1,32,1,81*Math.sin(a),16,81*Math.cos(a))
      }
    }
  }


  private person(kind:Rig, kit:string, index:number, passive=false, group=this.women, starter?:string) {
    const node=new TransformNode(kind,this.scene)
    const isBat=kind==='striker'||kind==='partner'
    const ump=kind==='umpire',keeper=kind==='keeper'
    const women=group&&!ump
    const named=isBat||kind==='bowler'
    const chasing=kind==='fielder'&&!passive
    const detailed=named||keeper||chasing
    const complexion=(id:number)=>detailed&&!women?portraitSkin(id):skinTone(id,women)
    let profile=starter?portraitId(starter):detailed&&keeper?2:index
    let skin=complexion(profile)
    const attach=(mesh:Mesh,root:TransformNode=node)=>{mesh.parent=root;return mesh}
    const body=new TransformNode('spine',this.scene)
    body.parent=node
    const oval=(col:string,x:number,y:number,z:number,rx:number,ry:number,rz:number,root:TransformNode=body)=>{
      const shape=attach(this.oval(col,rx,ry,rz),root)
      shape.position.set(x,y,z)
      return shape
    }
    let build=(women?.92:1)*[1,.975,.95,1.025,1.06][index%5]
    const uniform=makeUniform(this.scene,node,kit,skin,ump?navy:kit,build,passive?256:named?1024:512,this.compact)
    collar(this.scene,body,kit)
    const updateShadow=passive?undefined:contactShadows(this.scene,node,this.night,isBat)
    const headCentre=V.Zero()
    const neck=detailed?attach(playerNeck(this.scene),body):oval(skin,0,.564,.008,.069,.103,.074)
    if(detailed)neck.material=this.mat(skin)
    else{
      const neckPoints=neck.getVerticesData('position')!,neckShade=[]
      for(let i=1;i<neckPoints.length;i+=3){
        const shade=.92-.36*unit((neckPoints[i]+.022)/.09)
        neckShade.push(shade,shade,shade,1)
      }
      neck.setVerticesData('color',neckShade)
    }
    const head=new TransformNode('gaze',this.scene)
    head.parent=body
    head.position.set(0,.666,.017)
    let portrait:ReturnType<typeof matchPortrait>|undefined
    const makeFace=(id:number)=>{
      if(detailed)portrait=matchPortrait(this.scene,id,isBat||keeper||chasing,this.quality,women)
      return attach(portrait?.mesh??sculpt(this.scene,id,women,!passive),head)
    }
    let face=makeFace(profile)
    if(women&&!detailed) {
      oval('#2d211f',0,0,-.121,.062,.073,.063,head)
      oval('#2d211f',0,-.118,-.174,.046,.143,.052,head).rotation.x=.34
    }
    const eyes:Mesh[]=[]
    if(!detailed)for(const i of [-1,1]) {
      if(passive){
        oval('#311d15',.033*i,.016,.122,.011,.004,.007,head)
        continue
      }
      eyes.push(oval('#877669',.033*i,.016,.121,.012,.0041,.009,head),
        oval('#231b17',.033*i,.016,.13,.0054,.0041,.002,head))
    }
    if(isBat||keeper)makeHelmet(this.scene,head,kit)
    else if(chasing)makeCap(this.scene,head,kit)
    else if(kind==='bowler'){
      if(!detailed)attach(shortHair(this.scene,index),head)
    }
    else if(ump){
      const crown=attach(M.CreateCylinder('hat crown',{diameterTop:.191,diameterBottom:.226,height:.089,tessellation:28},this.scene),head)
      crown.position.set(0,.106,.022)
      crown.scaling.z=1.16
      crown.material=this.mat(white)
      const band=attach(M.CreateCylinder('hat band',{diameterTop:.22,diameterBottom:.229,height:.023,tessellation:28},this.scene),head)
      band.position.set(0,.078,.022)
      band.scaling.z=1.16
      band.material=this.mat(navy)
      oval(white,0,.064,.018,.195,.009,.221,head)
    }else {
      oval(kit,0,.103,0,.106,.068,.125,head)
      oval(kit,0,.068,.085,.105,.008,.128,head)
    }
    const bowlingHand=v(0,0,0)
    const handsOnBall:Mesh[]=[],feet:Mesh[]=[],joints:Limb[]=[]
    let closeHand:ReturnType<typeof bowlingGrip>|undefined
    const limbs=[-1,1].map((i,j)=>{
      const pad=isBat||keeper?makePad(this.scene,node,i,kit):null
      const foot=attach(shoe(this.scene,i,kit))
      const hand=attach(glove(this.scene,i,isBat?'bat':keeper?'keeper':'bare',skin,kit))
      const bowling=kind==='bowler'&&i>0
      if(bowling)closeHand=bowlingGrip(hand)
      handsOnBall.push(hand)
      feet.push(foot)
      return (hip:V,knee:V,ankle:V,shoulder:V,bend:V,grip:V,axis:V,carry:number,step:number,swing:number,load:number,plant:number,roll:number,footTurn:number)=>{
        // Pitch the trailing boot through toe-off. The catch and front
        // bowling foot stay pinned to their measured contact positions.
        const yaw=(isBat?i<0?.51-.41*load:1.02:keeper?i*.26:kind==='fielder'?i*.09+footTurn:0)*(1-step)
        const tilt=lerp(isBat&&i>0?.19*load:roll,Math.min(1.27,Math.max(-.14,swing)),step)
        const rotation=Quaternion.FromEulerAngles(tilt,yaw,0)
        const offset=v(0,-.031,.067).applyRotationQuaternionInPlace(rotation)
        const floor=(Math.abs(node.position.x)<1.8&&Math.abs(node.position.z)<11.6?.02:0)
        ankle.y=Math.max(ankle.y,floor+soleDrop(tilt)-offset.y)
        if(plant){
          // Solve after the boot rolls onto its toe. Raising the ankle
          // after this step would shorten the trailing shin on a drive.
          const along=ankle.subtract(hip),centre=V.Center(hip,ankle)
          const leg=isBat?.436:.468
          const radius=Math.sqrt(Math.max(0,leg**2-along.lengthSquared()*.25))
          along.normalize()
          const pole=knee.subtract(centre)
          // A nearly straight sampled leg can reverse its bend when
          // blending into the follow-through. Keep the kneecap forward.
          if(kind==='bowler')pole.set(.016*i,0,.18)
          const forward=pole.subtract(along.scale(V.Dot(pole,along))).normalize()
          const bent=centre.add(forward.scale(radius))
          knee.copyFrom(V.Lerp(knee,bent,plant))
        }
        joints[j]={hip,knee,ankle,shoulder,bend,grip}
        foot.position.copyFrom(ankle.add(offset))
        foot.rotationQuaternion=rotation
        pad?.(knee,ankle,yaw*.86)
        hand.position.copyFrom(grip)
        const wrist=bend.subtract(grip).normalize()
        if(kind==='bowler'||isBat){
          // On a cut the lower forearm can point straight down the
          // handle. Bias its roll reference outwards as the axes align.
          if(isBat&&i>0)wrist.x+=smooth((-V.Dot(axis,wrist)-.6)/.3)
          hand.rotationQuaternion=gripRotation(axis.scale(i),wrist,i<0?carry:0)
        }else if(keeper){
          const x=V.Cross(wrist,v(0,0,-1)).normalize()
          hand.rotationQuaternion=Quaternion.RotationQuaternionFromAxis(x,wrist,V.Cross(x,wrist))
        }else{
          const axis=V.Cross(wrist,bowling?v(.72,0,-.85):v(0,0,1))
          if(axis.lengthSquared()>.00001){
            axis.normalize()
            hand.rotationQuaternion=Quaternion.RotationQuaternionFromAxis(axis,wrist,V.Cross(axis,wrist))
          }else hand.rotationQuaternion=Quaternion.FromUnitVectorsToRef(up,wrist,new Quaternion())
        }
        if(kind==='bowler'&&i===1)bowlingHand.copyFrom(grip)
      }
    })
    let activeName=''
    // Striker and non-striker trade places. Their complexion, facial
    // proportions and kit lettering must travel with them on the next ball.
    const identify=(name:string)=>{
      if(name===activeName)return
      activeName=name
      build=playerBuild(name,women)
      neck.scaling.x=neck.scaling.z=1+(build-1)*.66
      // A subtle change in cranial proportions distinguishes team-mates
      // sharing a portrait. Scale the fitted helmet and hair with it.
      const number=shirtNumber(name)
      head.scaling.set(.956+.011*(number%9),.97+.01*(number%7),.98+.01*(number%5))
      const id=detailed?portraitId(name):(shirtNumber(name)+(isBat?4:1))%5
      if(id!==profile){
        profile=id
        const next=complexion(id)
        if(kind==='bowler'){
          const from=Color3.FromHexString(skin),to=Color3.FromHexString(next)
          for(const hand of handsOnBall){
            const rgba=hand.getVerticesData('color')!
            for(let k=0;k<rgba.length;k+=4){
              rgba[k]*=to.r/from.r
              rgba[k+1]*=to.g/from.g
              rgba[k+2]*=to.b/from.b
            }
            hand.setVerticesData('color',rgba)
          }
        }
        skin=next
        neck.material=this.mat(skin)
        face.material?.dispose()
        face.dispose()
        face=makeFace(id)
      }
      uniform.identify(name,skin)
    }
    const handle=isBat?attach(makeGrip(this.scene)):null
    const blade=isBat?attach(makeBlade(this.scene)):null
    // Solve elbow position in a plane through the shoulder and palm.
    // The pole selects which way the arm folds on a close take.
    const elbowAt=(shoulder:V,grip:V,pole:V)=>{
      const direction=grip.subtract(shoulder)
      const fold=Math.sqrt(Math.max(0,.35**2-direction.lengthSquared()/4))
      direction.normalize()
      pole.subtractInPlace(direction.scale(V.Dot(direction,pole)))
      return V.Center(shoulder,grip).add(pole.normalize().scale(fold))
    }
    const pose=(t:number,e?:Delivery,running=0,metres=0,play?:FieldingPlay,groundBat=0,pivot?:Pivot)=>{
      const bowler=kind==='bowler', striker=kind==='striker'
      const response=bowler||striker?reaction(e,t):undefined
      const boundary=striker&&response?.actor==='batter'?response:undefined
      const wicket=bowler&&response?.actor==='bowler'?response:undefined
      const open=boundary?.open??0
      closeHand?.(1-smooth((t-release-.003)/.012),wicket?.turn,1-(1-unit((t-release)/.0025))**2)
      const miss=striker&&e?.wicket_type==='Stumped'
      if(e&&named)identify(bowler?e.bowler:striker?e.batter:e.non_striker)
      const run=bowler&&e?unit(1-(t-release)*9):running
      const gait=runningPose(metres)
      // Transfer the pelvis back to the running gait after toe-off.
      const blend=bowler?running*(t<release?unit((release-t)*13):smooth((node.position.z+7.64)/.95)):running
      const delivery=bowler&&e?deliveryStride(node.position.z,e.outcome==='NB'):undefined
      const stride=Math.sin(t*(bowler?67:113))*run
      const carry=isBat?unit(metres/1.9):0
      const stance=striker?battingPose(e,t,shirtNumber(activeName),carry):undefined
      const load=stance?.load??0
      const breath=.008*Math.sin(t*13+index*3)*(1-blend)
      const close=keeper&&e?.wicket_type==='Stumped'?stumping(t):undefined
      const receive=keeper?play?.keeper:undefined
      const elapsed=keeper&&e?play?.elapsed??secondsAt(e,t)-actionTimes(e).hit:0
      const shuffle=keeper&&e&&!close&&!receive?keeperRead(e,elapsed):undefined
      const gatherBall=shuffle&&e&&keeperBall(e)?keeperTake(e,elapsed,deliveryPhysics(e).height,shuffle):undefined
      const take=close?unit((t-contact+.036)/.079):gatherBall?.hands??receive?.hands??0
      const crouching=keeper?unit((t-.18)*10)*(1-(close?unit((t-contact+.055)/.17):smooth((elapsed+.067)/.27))):0
      const rise=keeper&&!close?(gatherBall?.lift??receive?.lift??smooth((elapsed+.025)/.4)):0
      const fielding=kind==='fielder'?play?.pose:undefined
      const dive=kind==='fielder'?play?.dive:undefined
      const diving=dive?.weight??0
      const transfer=fielding&&play?.throwTurn
      const lunge=fielding?.lunge
      const gather=fielding?.gather??0
      const crouch=fielding?.crouch??(passive?[.18,.41,.065,.27][index%4]:0)
      const followThrough=fielding?.follow??0
      const dip=lunge?.brace ? .14-.085*running+.025*lunge.reach+.151*lunge.sink-.08*gather*(1-lunge.reach) :
        keeper?.384+.063*crouching-take*.12-rise*(.19-.048*take):isBat?(striker?.082:.046)-.042*running:ump?0:bowler?.025:
        .14-.085*running+.35*crouch-.085*gather*(1-crouch)+.06*followThrough
      const gaitHeight=(gait(0,0).y+gait(1,0).y)/2
      const height=lerp(.975-dip + Math.abs(stride)*.049 - (stance?.dip??0)+breath+.041*open,gaitHeight,blend)
      const waist=delivery?lerp(height,.949,delivery.settle):height-.068*(pivot?.crouch??0)
      const celebrate=e?.is_wicket?unit((t-decisionTime(e)-.03)*17):0
      const appeal=bowler&&e?.wicket_type==='Caught'?unit((t-finish-.006)/.032):celebrate
      // Stagger blinks between players and keep their eyes on the ball
      // through release, contact, the catch and the return.
      const blink=boundary||wicket?unit(1-Math.abs(t-(boundary?.927:.947))/.004):blinkAt(t,profile)
      const smile=wicket?wicket.turn:boundary?.lift??(chasing&&e?.wicket_type==='Caught'?celebrate:0)
      // Eyes lead the head for the first part of a shot. Follow the ball
      // in pitch coordinates, reversing the sign at the striker's end.
      const focus=e?unit((t-.09)/.145)*unit((contact+.06-t)/.06):0
      const track=e?unit((t-contact)/.044)*unit((.69-t)/.15)*Math.tanh(e.landing.x*.18):0
      const look=wicket?wicket.turn-wicket.settle:boundary?.actor==='batter'?-.4*boundary.nod:
        (bowler?1:-1)*track
      for(const eye of eyes)eye.scaling.y=1-.94*blink
      const action=bowler?bowlingPose(e,t,gait,running,appeal):undefined
      const lean=keeper?lerp(.598+.15*crouching-.15*take+(close?.take??0)*.28-.24*rise,.21,run):ump?.035:action?action.lean:
        isBat?lerp(stance?.lean??.121,.18,carry)+.42*groundBat:
        .166+crouch*1.035+followThrough*.34-(fielding?.windup??0)*.29+.32*groundBat
      body.position.set(stance?.hipX??0,waist,keeper?-.073:stance?.hipZ??0)
      const turn=stance?.turn??.56
      body.rotation.set(lean-.215*open, action?action.yaw:isBat?turn*(1-carry)-.69*open:-.22*stride,
        action?action.roll:striker?.016+.09*load:0)
      if(dive){
        body.position.y=lerp(waist,dive.waist,diving)
        body.rotation.x=lerp(lean,dive.lean,diving)
        body.rotation.y*=1-diving
      }
      // Counter-rotate at the neck so the eyes track the delivery even
      // as the front shoulder opens and the chest folds over the bat.
      const aim=Quaternion.FromEulerAngles(isBat?stance?.look??.035:keeper?.09+.09*crouching:.037+.33*diving,0,0)
      const gaze=Quaternion.FromEulerVector(body.rotation).conjugate().multiply(aim)
      head.rotation.copyFrom(gaze.toEulerAngles())
      if(fielding){
        body.rotation.y+=.68*fielding.windup-.49*followThrough
        head.rotation.set(lerp(-lean+fielding.look,-lean,gather*.74),-body.rotation.y,0)
        if(lunge){
          // Shift weight onto the leading shoe. Both hands reach to the
          // same side of the chest, so the far shoulder has to come across.
          body.position.x=.231*lunge.reach+.057*lunge.sink
          body.rotation.z=-.54*lunge.reach
          body.rotation.y+=.45*lunge.reach
          head.rotation.z=.38*lunge.reach
          head.rotation.x+=.28*lunge.sink
        }
      }
      if(striker&&e){
        head.rotation.y-=unit((t-contact)*8)*Math.atan2(e.landing.x,Math.max(12,8.15+e.landing.z))*(1-running)
        head.rotation.x+=.41*celebrate-(e.outcome==='6'?.4*unit((t-contact)*8):0)
        if(boundary){
          head.rotation.y=lerp(head.rotation.y,-.38+.47*boundary.lift,open)
          head.rotation.x=lerp(head.rotation.x,-.03+.16*boundary.nod-.13*boundary.lift,open)
        }
      }
      if(wicket){
        head.rotation.y+=.65*wicket.turn
        head.rotation.x+=.15*(wicket.pull-wicket.settle)
      }
      portrait?.expression(blink,smile,look,focus,head)
      const follow=stance?.follow??0
      const waggle=kind==='partner'?(1-carry)*Math.sin(t*31+.33*profile):0
      const lift=-.1-.093*waggle
      const {hands,dir}=stance?.bat(waist)??{
        hands:v(.317,waist+.024+.028*waggle,.18+.024*waggle),
        dir:v(.26,-Math.cos(lift),Math.sin(lift)).normalize()
      }
      if(boundary){
        const {lift,settle}=boundary
        const raise=lift*(1-.12*settle)
        hands.copyFrom(V.Lerp(hands,v(.335+.19*raise,.88+.46*raise,.29+.09*lift),open))
        // Rotate around the grip along a forward arc. Blending opposite
        // direction vectors would snap the blade through the wrists.
        const angle=-.12+2.97*lift-.16*lift*settle
        dir.copyFrom(V.Lerp(dir,v(.17+.09*lift,-Math.cos(angle),Math.sin(angle)),open).normalize())
      }
      if(carry){
        // Carry the bat in one hand, lowering its toe to the strip when
        // running through the popping crease. The blade tip is 78 cm away.
        // Sweep the handle forward and out past the pad. Blending two
        // nearly opposite directions flips the carrying glove mid-stride.
        const angle=lerp(Math.atan2(dir.z,-dir.y),lerp(-.95,.59,groundBat),smooth(carry))
        const side=(dir.x+.75*carry)*(1-carry)
        const span=Math.sqrt(1-side*side)
        dir.set(side,-Math.cos(angle)*span,Math.sin(angle)*span)
        hands.copyFrom(V.Lerp(hands,v(.275,lerp(waist-.05,.04+.78*Math.cos(angle),groundBat),
          lerp(-.12,.39,groundBat)),carry))
      }
      const torsoRotation=Quaternion.FromEulerVector(body.rotation)
      for(const [j,move] of Array.from(limbs.entries())){
        const i=j*2-1
        const advance=i*stride
        const foot=v(i*(isBat?.132:keeper?.333:.123),.118+Math.max(0,-advance)*.32,
          isBat?-i*(stance?.width??.196):advance*.51)
        if(keeper){
          const step=shuffle?.foot(i)
          foot.x+=step?.offset??0
          foot.y=(node.position.z<11.6?.118:.098)+(step?.lift??0)
        }
        if(stance){
          const step=i<0?stance.front:stance.rear
          foot.x+=step*(i<0?.078:.061)
          foot.z+=step*(i<0?stance.advance:-.135)
          foot.y+=Math.sin(pi*step)*.063
        }
        const brace=i<0&&delivery?delivery.brace:0
        if(brace&&delivery)foot.set(-.075,.118,delivery.ankle)
        if(pivot){
          if(i>0)foot.copyFrom(V.Lerp(foot,pivotAnkle(pivot,striker?strikerLeg:partnerLeg,1.02),pivot.plant))
          else foot.y+=.106*pivot.crouch
        }
        if(miss&&stance)foot.copyFrom(chargeStep(t,i,stance.width))
        let footTurn=0
        if(lunge){
          const step=i<0?lunge.trail:lunge.lead
          foot.x+=i*(i<0?.161:.391)*step
          foot.z+=i*.064*step
          foot.y+=Math.sin(step*pi)*.089
        }else if(transfer){
          footTurn=throwStep(transfer,i,gather,foot)
        }else if(fielding){
          foot.x+=i*(.12*gather+.11*crouch)
          foot.z-=i*(.13*gather+.106*followThrough)
        }
        const hipAngle=isBat?body.rotation.y*.62:0
        const hip=v(.096*i*Math.cos(hipAngle)+body.position.x,body.position.y,body.position.z-.096*i*Math.sin(hipAngle))
        const knee=V.Center(hip,foot).add(v(i*.023,0,.052+dip*.62+Math.max(0,advance)*.22))
        if(keeper){
          knee.x+=i*(.11+.05*crouching)
          knee.z-=.04
        }
        if(isBat){
          knee.x+=.083+load*.023
          knee.z+=load*(i<0?.119:-.037)
        }
        if(fielding)knee.x+=.127*i*crouch
        if(lunge){
          knee.x+=i*(.033*lunge.brace+.072*lunge.sink)
          knee.z+=.04*lunge.reach+.063*lunge.sink
        }
        const shoulder=v(.197*i*build,.454,0).applyRotationQuaternionInPlace(torsoRotation).add(body.position)
        // Raise the shoulder girdle together as the front leg braces, so
        // the bowling arm alone doesn't have to make up the drop in height.
        if(delivery)shoulder.y+=.045*delivery.settle
        let handAxis=dir
        let grip=shoulder.add(v(i*.068,-.56,.07))
        let bend=V.Center(shoulder,grip).add(v(i*.03,0,-.095))
        if (isBat) {
          grip=hands.add(dir.scale(i*.056))
          if(i>0&&groundBat)shoulder.z+=.096*groundBat
          // As the bat wraps across the body, let the shoulder blade
          // slide forwards so the wider builds can reach the same grip.
          if(follow>0){
            const across=grip.subtract(shoulder)
            const travel=Math.min(.045,Math.max(0,across.length()-.7))
            if(travel>0)shoulder.addInPlace(across.normalize().scale(travel))
          }
          const pole=v(.84*i,i<0?.76-.73*follow-.44*load:-.43,i<0?.2+.74*follow+.36*load:-.84)
          if(boundary&&i<0){
            const {pump,lift}=boundary
            grip=V.Lerp(grip,v(-.265-.09*pump,.88+.23*lift+.38*pump,.24+.15*pump),open)
            pole.copyFrom(V.Lerp(pole,v(-.7,-.85,-.48),open))
            handAxis=V.Lerp(dir,v(.96,-.21,.14),open).normalize()
          }
          if(i<0&&carry){
            // Release the top hand into the running arm swing. Solve the
            // elbow after blending targets to preserve both bone lengths.
            grip=V.Lerp(grip,V.Lerp(shoulder.add(v(-.095,-.5,.08)),gait(j,6),running),carry)
            const loose=V.Lerp(v(-.12,-.26,-.115),gait(j,5).subtract(shoulder),running)
            pole.copyFrom(V.Lerp(pole,loose,carry))
          }
          bend=elbowAt(shoulder,grip,pole)
        } else if (ump && e) {
          const signal=unit((t-.855)*15)
          let end:V|undefined
          if(e.outcome==='6'||(e.wicket_type==='LBW' && i===1))end=shoulder.add(v(i*.07,.65,.09))
          if(e.outcome==='WD'||(e.outcome==='NB' && i===1))end=shoulder.add(v(i*.66,0,0))
          if(e.outcome==='4'&&i===1){
            const a=(t-.90)*42
            end=shoulder.add(v(.56*Math.sin(a),-.1,.56*Math.cos(a)))
          }
          if(end) {
            grip=V.Lerp(grip,end,signal)
            bend=V.Center(shoulder,grip).add(v(i*.02,0,-.035))
          }
        } else if (kind==='fielder') {
          grip=shoulder.add(v(i*(.075-.28*crouch),-.48,.14+.12*crouch-advance*.36))
          if(fielding)grip=V.Lerp(grip,i<0?fielding.left:fielding.right,gather)
          bend=elbowAt(shoulder,grip,v(i*.68,-.72,-.44))
          if(dive){
            // Kick the trailing boots up as the shoulders fall, keeping
            // each knee flexed outwards and above the grass on landing.
            const {swing,lift,prop}=dive
            foot.set(i*(.16+.08*swing),.21+.32*lift,-.56-.345*swing+.08*i*lift)
            knee.copyFrom(V.Center(hip,foot).add(v(i*.22,.01,.26*(1-swing))))
            // Follow the ground with the palms and extend only as far
            // as the shoulder permits. Retract on both elbows to rise.
            const drop=Math.min(.51,shoulder.y-.075)
            const reach=.59+.096*swing-.21*prop
            grip=shoulder.add(v(i*.034,-drop,Math.sqrt(reach**2-drop**2)))
            bend=elbowAt(shoulder,grip,v(i*.82,-.35*prop,-.38))
          }
        } else if(action) {
          const arm=action.arm(j,shoulder)
          grip=arm.grip
          bend=arm.bend
          handAxis=arm.axis
        } else if(keeper) {
          grip=v(i*(.117-.061*take)+(gatherBall?.across??0),lerp(.379-.1*crouching+.31*rise,gatherBall?.y??.65,take),
            lerp(.55-.12*rise,gatherBall?.reach??.37,take))
          if(close){
            const [gx,gy,gz]=close.ball
            grip=V.Lerp(grip,v(i*.066+close.keeperX-gx,gy,close.keeperZ-gz),take)
          }
          if(receive)grip=V.Lerp(grip,receive.gloves.add(v(i*.065,0,0)),receive.hands)
          bend=elbowAt(shoulder,grip,v(i*.85,-.64,-.4))
        }
        const pump=keeper?blend:kind==='fielder'?blend*(1-gather)*(1-diving):0
        const step=running*(1-brace)*(i>0&&pivot?1-pivot.plant:1)*(1-diving)
        const pelvis=V.Lerp(hip,gait(j,0),blend*(1-diving))
        // Retain the sampled side-to-side rock about the braced waist.
        if(delivery)pelvis.y+=blend*(waist-gaitHeight)
        // Measure the boot pitch in one gait sample. Combining a planted
        // ankle with a running toe would reverse the roll at toe-off.
        const ankle=gait(j,2),toe=gait(j,3)
        const swing=Math.atan2(ankle.y-toe.y-.065,Math.max(.026,toe.z-ankle.z))
        move(pelvis,V.Lerp(knee,gait(j,1),step),V.Lerp(foot,ankle,step),
          V.Lerp(shoulder,gait(j,4),pump),V.Lerp(bend,gait(j,5),pump),V.Lerp(grip,gait(j,6),pump),
          handAxis,carry,step,swing,miss?0:stance?.front??0,
          isBat||keeper?1-running:bowler?1:transfer?gather:unit(3*diving),brace&&delivery?delivery.roll:1.27*diving,footTurn)
      }
      uniform.pose(body,joints,build)
      if(updateShadow){
        headCentre.copyFrom(head.position).applyRotationQuaternionInPlace(torsoRotation).addInPlace(body.position)
        updateShadow(feet,body.position,joints,headCentre,hands,dir)
      }
      if(handle&&blade){
        handle.position.copyFrom(hands.add(dir.scale(.025)))
        blade.position.copyFrom(hands.add(dir.scale(.49)))
        let across=v(1,0,0).subtract(dir.scale(dir.x)).normalize()
        // Turn the striking face about the handle without moving either glove.
        const wrist=stance?.wrist??0
        if(wrist)across=across.scale(Math.cos(wrist)).add(V.Cross(across,dir).scale(Math.sin(wrist)))
        const swingAxis=Quaternion.RotationQuaternionFromAxis(across,dir,V.Cross(across,dir))
        blade.rotationQuaternion=swingAxis
        handle.rotationQuaternion=swingAxis
      }
    }
    return {kind,kit,index,women,pose,node,bowlingHand,blade,handsOnBall,joints,feet,uniform,identify,get portrait(){return portrait}}
  }

  lineup({striker,partner,bowler,keeper,women}:Cast){
    // Custom sides can mix squads. Only allocate a second rig for a
    // role when required, then reuse it for strike changes and replays.
    const select=(rig:ReturnType<CricketEngine['person']>,name:string)=>{
      const group=women?.has(name)??this.women
      if(group!==rig.women){
        const alternate=this.substitutes.get(rig.kind)??this.person(rig.kind,rig.kit,rig.index,false,group)
        this.substitutes.set(rig.kind,rig)
        rig.node.setEnabled(false)
        rig=alternate
        rig.node.setEnabled(true)
      }
      rig.identify(name)
      return rig
    }
    this.batsman=select(this.batsman,striker)
    this.partner=select(this.partner,partner)
    this.bowler=select(this.bowler,bowler)
    if(keeper){
      this.keeper=select(this.keeper,keeper)
      this.players[0]=this.keeper.node
    }
  }

  // Keep the last delivery, score, camera and player poses exactly where
  // they stopped. Only advance spectator movement between deliveries.
  idle(seconds:number){
    if(this.stopped)return
    this.supporters?.(this.last,this.progress,seconds)
    const clock=(this.last?secondsAt(this.last,this.progress):0)+seconds
    this.upper?.(clock)
    this.ribbons?.(clock)
    this.scene.render()
  }

  draw(e?:Delivery,t=0,reverse:CameraPosition=false,power=false) {
    if(this.stopped) return
    if(this.last!==e||this.power!==power)this.fielding=e?fieldingPlan(e,power):undefined
    const play=this.fielding?.(t)
    this.last=e;this.progress=t;this.angle=reverse;this.power=power
    const cameraTime=t
    if(reverse==='opening')t=0 // Fly the camera over a stationary pre-match field.
    this.supporters?.(e,reverse==='opening'?cameraTime:t)
    const clock=e?secondsAt(e,t):reverse==='opening'?cameraTime*4:0
    this.upper?.(clock)
    this.ribbons?.(clock)
    const b = this.bowler.node, a=this.batsman.node
    const approach=bowlingRun(e,t)
    b.position.set(approach.x,0,approach.z)
    b.rotation.y=approach.yaw
    a.position.set(0,0,8.94);a.rotation.y=pi
    if(e?.wicket_type==='Stumped'){
      // Charge the spinner, miss the ball and get back too late.
      const step=charge(t)
      a.position.z-=step.z
      a.position.x+=step.x
    }
    this.partner.node.position.set(1.46,0,-9.08)
    this.partner.node.rotation.y=-.34
    const runs=e && (e.wicket_type==='Run out' || (e.runs>0&&e.runs<4&&!['NB','WD'].includes(e.outcome)))
    // A direct hit arrives while the striker is still short. Momentum takes
    // the runner through the crease just after the bails have come off.
    const sprint=runs?sprintProgress(t,e?.wicket_type==='Run out'):0
    const {distance,turn,speed,pivot}=betweenWickets(sprint,runs?e!.runs||1:1)
    if(e && sprint>0) {
      const leave=unit(distance*8)
      a.position.set(-.48*leave,0,strikerZ(distance))
      a.rotation.y=pi*(1-turn)
      this.partner.node.position.set(lerp(1.46,.95,leave),0,-9.08+partnerLeg*crossed(distance))
      this.partner.node.rotation.y=-pi*turn-.34*(1-leave)
    }
    this.umpire.pose(t,e)
    this.bowler.pose(t,e,approach.running,approach.metres)
    const metres=distance*strikerLeg
    const ground=unit((.18-Math.abs(distance-Math.max(1,Math.round(distance))))/.1)
    const running=unit(distance*12)*unit((1-sprint)*12)*(1-ground*.64)*speed
    this.batsman.pose(t,e,running,metres,undefined,ground,pivot)
    this.partner.pose(t,e,running,metres,undefined,ground,pivot)
    const live=e&&t>=release
    const pos=live?play&&t>contact?play.ball:trajectory(e,t):b.position.add(this.bowler.bowlingHand).asArray() as Point
    this.ball.setEnabled(true)
    this.ball.position.set(...pos)
    // Don't roll the seam inside the grip. Start the spin at separation
    // and blend out the wrist angle over the first fraction of a frame.
    const flight=live?t-release:0
    const spin=Quaternion.FromEulerAngles(flight*(e?.spin?92:161),.26,flight*9-pi/2)
    this.ball.rotationQuaternion=flight>=.005?spin:Quaternion.Slerp(
      this.bowler.handsOnBall[1].rotationQuaternion!.multiply(seamPlane),spin,smooth(flight/.005))
    const chase=!!play
    const fielders=field(e,power)
    const [x,,target]=play?play.end.asArray():e?trajectory(e,finish):[0,0,0]
    this.runner.node.setEnabled(chase)
    if(play){
      this.runner.node.position.copyFrom(play.position)
      this.runner.node.rotation.y=play.facing
      this.runner.pose(t,e,play.run,play.metres,play)
    }
    fielders.forEach((point,i)=>{
      const player=this.players[i]
      player.setEnabled(i!==play?.index)
      player.position.set(...point)
      if(i===0){
        player.rotation.y=pi
        if(play?.keeper){
          player.position.set(play.keeper.x,0,play.keeper.z)
          player.rotation.y=play.keeper.yaw
        }else player.position.set(...keeperStation(e,t))
        this.keeper.pose(t,e,play?.keeper?.run,play?.keeper?.metres,play)
        return
      }
      player.rotation.y=Math.atan2(-player.position.x,8-player.position.z)
    })
    this.flashes.forEach((flash,i)=>{
      const tick=Math.floor(t*17)+i*13+(e?.ball??0)
      flash.setEnabled(!!e && t>finish && (e.is_wicket||e.runs>=4) && tick%11===0)
    })
    const broken=e?.wicket_type==='Bowled'&&t>decisionTime(e)?
      brokenWicket(e.speed_kmh,secondsAt(e,t)-secondsAt(e,decisionTime(e))):undefined
    this.middle.position.set(0,broken?.stump.y??.37,broken?.stump.z??wicketZ)
    this.middle.rotation.x=broken?.stump.angle??0
    this.bails.forEach((bail,i)=>{
      const atStriker=i>=2
      if(atStriker&&broken){
        const {x,y,z,angle}=broken.bails[i-2]
        bail.position.set(x,y,z)
        bail.rotation.z=angle
        return
      }
      const dislodged=atStriker ? e?.wicket_type==='Stumped' : e?.wicket_type==='Run out'
      const s=dislodged&&e?unit((t-decisionTime(e))/(finish-contact)*(atStriker?3:6)):0
      bail.position.set((i%2?1:-1)*(.055+s*.67),.74+s*(2.6-3.3*s),(atStriker?1:-1)*(wicketZ+s))
      bail.rotation.z=9*s
    })
    const lens=direct(e,cameraTime,reverse,pos,[x,0,target],!!this.supporters,play)
    if(this.verticalExpansion>1)lens.fov=2*Math.atan(Math.tan(lens.fov/2)*this.verticalExpansion)
    this.camera.position.set(...lens.eye)
    this.camera.setTarget(V.FromArray(lens.focus))
    this.camera.fov=lens.fov
    this.focus?.(lens,t)
    // Give lofted shots a longer tracer against the stands. Ease back to
    // the original scale at the catch without changing the flight path.
    const airborne=e?.outcome==='6'||play?.kind==='catch'
    const lift=airborne?unit(Math.min((t-contact-.01)/.04,(finish-t)/.035)):0
    const scale=live?ballScale(lens,pos,this.pictureHeight,2.4+1.2*lift):1
    this.ball.scaling.setAll(scale)
    this.trail.forEach((dot,i)=>{
      const age=(.008+.007*lift)*(i+1)
      const point=t>contact+.012&&play&&play.elapsed>=age&&play.trail(age)
      dot.setEnabled(!!point)
      if(point){
        dot.position.set(...point)
        dot.scaling.setAll(lerp(1,Math.max(1,scale*.64),lift))
      }
    })
    if (e?.outcome==='6' && Math.hypot(pos[0],pos[2])>71) {
      this.ball.setEnabled(false)
      for(const dot of this.trail)dot.setEnabled(false)
    }
    this.scene.render()
  }
  dispose(){
    if(this.stopped)return
    this.stopped=true
    this.observer?.disconnect()
    try { this.scene.dispose() }
    finally { this.engine.dispose() }
  }
}
