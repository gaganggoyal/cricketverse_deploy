import type { Scene } from '@babylonjs/core/scene'
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import { Vector3, type Quaternion } from '@babylonjs/core/Maths/math.vector'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder'
import '@babylonjs/core/Meshes/instancedMesh'
import '@babylonjs/core/Shaders/ShadersInclude/instancesDeclaration'
import '@babylonjs/core/Shaders/ShadersInclude/instancesVertex'

interface Joints {
  knee:Vector3
  shoulder:Vector3
  bend:Vector3
  grip:Vector3
}
interface Boot { position:Vector3; rotationQuaternion:Quaternion|null }

// The nine background fielders have identical, stationary foot placements.
// Keep contact under the boots in local space and the diffuse body shadow
// aligned to the key in stadium space, regardless of each fielder's yaw.
// Instances share a single quad and material, with no per-frame pose work.
export function passiveShadows(scene:Scene,fielders:readonly TransformNode[],night:boolean){
  const ray=(scene.getLightByName('key') as DirectionalLight|null)?.direction
  const axis=new Vector3(ray?.x??-.5,0,ray?.z??.55).normalize()
  const material=new ShaderMaterial('fielder shadow',scene,{
    vertexSource:`
      attribute vec3 position;
      #include<instancesDeclaration>
      uniform mat4 viewProjection;
      uniform vec3 axis;
      varying vec2 ground, body;
      void main() {
        #include<instancesVertex>
        ground = position.xz;
        vec2 p = (finalWorld * vec4(position, 0.)).xz;
        body = vec2(dot(p, vec2(-axis.z,axis.x)) / .36, (dot(p,axis.xz) - .54) / .80);
        gl_Position = viewProjection * finalWorld * vec4(position, 1.);
      }`,
    fragmentSource:`
      precision mediump float;
      varying vec2 ground, body;
      uniform float density;
      void main() {
        vec2 boot = (vec2(abs(ground.x),ground.y) - vec2(.13,.067)) / vec2(.16,.27);
        float contact = .49 * (1. - smoothstep(.04,1.,dot(boot,boot)));
        float shade = density * (1. - smoothstep(.04,1.,dot(body,body)));
        gl_FragColor = vec4(.035,.047,.078,contact + (1. - contact) * shade);
      }`
  },{
    attributes:['position'],uniforms:['world','viewProjection','axis','density'],needAlphaBlending:true
  })
  material.disableDepthWrite=true
  material.setVector3('axis',axis).setFloat('density',axis.lengthSquared()===0?0:night?.16:.29)
  const quad=CreateGround('fielder shadows',{width:2.7,height:2.7},scene)
  quad.material=material
  quad.isPickable=quad.isVisible=false
  // The WebGL 1 fallback cannot count on an instance matrix attribute.
  const hardware=scene.getEngine().getCaps().instancedArrays
  for(const player of fielders){
    const shadow=hardware?quad.createInstance('fielder shadow'):quad.clone('fielder shadow')
    shadow.parent=player
    shadow.isVisible=true
    shadow.isPickable=false
  }
}

// One translucent surface per moving player. Computing the union in the
// fragment shader avoids dark bands where the projected limbs overlap.
const vertexSource = `
attribute vec3 position;
uniform mat4 worldViewProjection;
uniform vec4 bounds;
uniform vec4 sole[4];
varying vec4 leftHeel, leftToe, rightHeel, rightToe;
varying vec2 point;
void main() {
  point = bounds.xy + position.xz * bounds.zw;
  leftHeel = sole[0];
  rightHeel = sole[1];
  leftToe = sole[2];
  rightToe = sole[3];
  gl_Position = worldViewProjection * vec4(position, 1.);
}`

const fragmentSource = `
precision highp float;
varying vec2 point;
varying vec4 leftHeel, leftToe, rightHeel, rightToe;
#ifdef CRICKET_BAT
uniform vec4 joint[15];
#else
uniform vec4 joint[13];
#endif
uniform float density;

// xy is the projected joint, z the radius, w the penumbra.
float limb(vec4 a, vec4 b) {
  vec2 v = b.xy - a.xy;
  float t = clamp(dot(point - a.xy, v) / max(dot(v,v), .00001), 0., 1.);
  vec4 p = mix(a,b,t);
  float d = length(point - p.xy) - p.z;
  return (1. - smoothstep(-p.w, p.w, d)) * min(1., p.z / p.w);
}
float shoe(vec4 heel, vec4 toe) {
  vec2 axis = toe.xy - heel.xy;
  float t = clamp(dot(point - heel.xy,axis) / max(dot(axis,axis),.00001), 0., 1.);
  vec4 foot = mix(heel,toe,t);
  return foot.z * (1. - smoothstep(.015, foot.w, length(point - foot.xy)));
}
void main() {
  float silhouette = limb(joint[4],joint[11]);
  silhouette = max(silhouette, limb(joint[11],joint[12]));
  silhouette = max(silhouette, limb(joint[5],joint[6]));
  silhouette = max(silhouette, limb(joint[0],joint[2]));
  silhouette = max(silhouette, limb(joint[1],joint[3]));
  silhouette = max(silhouette, limb(joint[2],joint[4]));
  silhouette = max(silhouette, limb(joint[3],joint[4]));
  silhouette = max(silhouette, limb(joint[5],joint[7]));
  silhouette = max(silhouette, limb(joint[6],joint[8]));
  silhouette = max(silhouette, limb(joint[7],joint[9]));
  silhouette = max(silhouette, limb(joint[8],joint[10]));
#ifdef CRICKET_BAT
  silhouette = max(silhouette, limb(joint[10],joint[13]));
  silhouette = max(silhouette, limb(joint[13],joint[14]));
#endif
  float contact = max(shoe(leftHeel,leftToe), shoe(rightHeel,rightToe));
  float opacity = 1. - (1. - contact) * (1. - density * silhouette);
  gl_FragColor = vec4(.035, .047, .078, opacity);
}`

export function contactShadows(scene:Scene,node:TransformNode,night:boolean,bat=false) {
  const light = scene.getLightByName('key') as DirectionalLight | null
  const material = new ShaderMaterial('player shadow', scene, {vertexSource,fragmentSource}, {
    attributes:['position'], uniforms:['worldViewProjection','bounds','joint','sole','density'],
    defines:bat?['#define CRICKET_BAT']:[],
    needAlphaBlending:true
  })
  material.disableDepthWrite = true
  material.setFloat('density',night ? .19 : .33)
  const mesh = CreateGround('player shadow',{width:1,height:1},scene)
  mesh.parent = node
  mesh.material = material
  mesh.isPickable = false
  // Supply the four boot endpoints through the vertex shader. Even the
  // batting variant fits the WebGL 1 minimum of 16 fragment uniform vectors.
  const joint = new Array<number>(bat?60:52), sole = new Array<number>(16), bounds = new Array<number>(4)
  const sample=Vector3.Zero()
  material.setArray4('joint',joint).setArray4('sole',sole).setArray4('bounds',bounds)

  return (feet:readonly Boot[],pelvis:Vector3,joints:readonly Joints[],head:Vector3,hands:Vector3,dir:Vector3) => {
    // Undo the player's yaw to keep the light fixed in the stadium as the
    // batter turns or a fielder changes direction during a chase.
    const cos = Math.cos(node.rotation.y), sin = Math.sin(node.rotation.y)
    const ray = light?.direction
    const vertical = Math.max(.1,-(ray?.y ?? -1))
    const dx = ((ray?.x ?? -.5)*cos - (ray?.z ?? .55)*sin)/vertical
    const dz = ((ray?.x ?? -.5)*sin + (ray?.z ?? .55)*cos)/vertical
    let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity
    function include(x:number,z:number,r:number) {
      minX=Math.min(minX,x-r); maxX=Math.max(maxX,x+r)
      minZ=Math.min(minZ,z-r); maxZ=Math.max(maxZ,z+r)
    }
    function project(i:number,x:number,y:number,z:number,r:number) {
      const blur = .028 + y*(night ? .079 : .044)
      x+=dx*y; z+=dz*y
      joint[4*i]=x; joint[4*i+1]=z; joint[4*i+2]=r; joint[4*i+3]=blur
      include(x,z,r+blur)
    }
    project(4,pelvis.x,pelvis.y,pelvis.z,.17)
    const floor=Math.abs(node.position.x)<1.8&&Math.abs(node.position.z)<11.6?.02:0
    for(let i=0;i<2;i++){
      const {position:foot,rotationQuaternion}=feet[i]
      // Keep the shadow under the studs during turns and let the heel
      // fade before the toe when the bowler pushes off.
      for(let end=0;end<2;end++){
        sample.set(0,-.067,end?.105:-.086)
        if(rotationQuaternion)sample.applyRotationQuaternionInPlace(rotationQuaternion)
        sample.addInPlace(foot)
        const lift=Math.max(0,sample.y-floor)
        const k=4*(i+2*end)
        sole[k]=sample.x; sole[k+1]=sample.z
        sole[k+2]=.52*Math.max(0,1-lift/.21)**2
        sole[k+3]=.118+Math.min(.14,lift)
        include(sample.x,sample.z,sole[k+3])
      }
      const {knee,shoulder,bend,grip}=joints[i]
      project(i,foot.x,foot.y,foot.z,.083)
      project(2+i,knee.x,knee.y,knee.z,.092)
      project(5+i,shoulder.x,shoulder.y,shoulder.z,.107)
      project(7+i,bend.x,bend.y,bend.z,.067)
      project(9+i,grip.x,grip.y,grip.z,.063)
    }
    const a=joints[0].shoulder,b=joints[1].shoulder
    project(11,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,.163)
    project(12,head.x,head.y,head.z,bat?.144:.126)
    if(bat){
      // Project the blade shoulder and toe from the same grip as the mesh.
      project(13,hands.x+dir.x*.25,hands.y+dir.y*.25,hands.z+dir.z*.25,.047)
      project(14,hands.x+dir.x*.78,hands.y+dir.y*.78,hands.z+dir.z*.78,.049)
    }

    // Restrict fragment work to the silhouette and clear the painted lines.
    const nearPitch=Math.abs(node.position.x)<2.8 && Math.abs(node.position.z)<12.8
    bounds[0]=(minX+maxX)/2; bounds[1]=(minZ+maxZ)/2
    bounds[2]=maxX-minX; bounds[3]=maxZ-minZ
    mesh.position.set(bounds[0],nearPitch ? .034 : 0,bounds[1])
    mesh.scaling.set(bounds[2],1,bounds[3])
  }
}
