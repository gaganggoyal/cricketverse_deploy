import type { Scene } from '@babylonjs/core/scene'
import type { DirectionalLight } from '@babylonjs/core/Lights/directionalLight'
import type { Vector3 } from '@babylonjs/core/Maths/math.vector'
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder'

interface Joints {
  knee:Vector3
  shoulder:Vector3
  bend:Vector3
  grip:Vector3
}

// One translucent surface per moving player. Computing the union in the
// fragment shader avoids dark bands where the projected limbs overlap.
const vertexSource = `
attribute vec3 position;
uniform mat4 worldViewProjection;
uniform vec4 bounds;
varying vec2 point;
void main() {
  point = bounds.xy + position.xz * bounds.zw;
  gl_Position = worldViewProjection * vec4(position, 1.);
}`

const fragmentSource = `
precision highp float;
varying vec2 point;
uniform vec4 joint[13];
uniform vec4 sole[2];
uniform float density;

// xy is the projected joint, z the radius, w the penumbra.
float limb(vec4 a, vec4 b) {
  vec2 v = b.xy - a.xy;
  float t = clamp(dot(point - a.xy, v) / max(dot(v,v), .00001), 0., 1.);
  vec4 p = mix(a,b,t);
  float d = length(point - p.xy) - p.z;
  return (1. - smoothstep(-p.w, p.w, d)) * min(1., p.z / p.w);
}
float shoe(vec4 foot) {
  vec2 d = point - foot.xy;
  d.y -= clamp(d.y, -.078, .09);
  return foot.z * (1. - smoothstep(.015, foot.w, length(d)));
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
  float contact = max(shoe(sole[0]), shoe(sole[1]));
  float opacity = 1. - (1. - contact) * (1. - density * silhouette);
  gl_FragColor = vec4(.035, .047, .078, opacity);
}`

export function contactShadows(scene:Scene,node:TransformNode,night:boolean) {
  const light = scene.getLightByName('key') as DirectionalLight | null
  const material = new ShaderMaterial('player shadow', scene, {vertexSource,fragmentSource}, {
    attributes:['position'], uniforms:['worldViewProjection','bounds','joint','sole','density'],
    needAlphaBlending:true
  })
  material.disableDepthWrite = true
  material.setFloat('density',night ? .19 : .33)
  const mesh = CreateGround('player shadow',{width:1,height:1},scene)
  mesh.parent = node
  mesh.material = material
  mesh.isPickable = false
  const joint = new Array<number>(52), sole = new Array<number>(8), bounds = new Array<number>(4)
  material.setArray4('joint',joint).setArray4('sole',sole).setArray4('bounds',bounds)

  return (leftFoot:Vector3,rightFoot:Vector3,pelvis:Vector3,joints?:readonly Joints[]) => {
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
    for(let i=0;i<2;i++){
      const foot=i ? rightFoot : leftFoot
      const side=i ? 1 : -1
      const pose=joints?.[i]
      // The sole is 67 mm below the boot centre. The contact patch
      // broadens and fades as the trailing shoe leaves the surface.
      const lift=Math.max(0,foot.y-.087)
      sole[4*i]=foot.x; sole[4*i+1]=foot.z
      sole[4*i+2]=.52*Math.max(0,1-lift/.21)**2
      sole[4*i+3]=.138+Math.min(.14,lift)
      include(foot.x,foot.z,sole[4*i+3]+.09)
      project(i,foot.x,foot.y,foot.z,.083)
      if(pose){
        const {knee,shoulder,bend,grip}=pose
        project(2+i,knee.x,knee.y,knee.z,.092)
        project(5+i,shoulder.x,shoulder.y,shoulder.z,.107)
        project(7+i,bend.x,bend.y,bend.z,.067)
        project(9+i,grip.x,grip.y,grip.z,.063)
      }else{
        project(2+i,(foot.x+pelvis.x)/2,(foot.y+pelvis.y)/2,(foot.z+pelvis.z)/2,.092)
        project(5+i,pelvis.x+.19*side,pelvis.y+.44,pelvis.z,.107)
        project(7+i,pelvis.x+.24*side,pelvis.y+.16,pelvis.z,.067)
        project(9+i,pelvis.x+.26*side,pelvis.y-.12,pelvis.z,.063)
      }
    }
    // Extend the spine through the shoulders to follow crouches and dives.
    const a=joints?.[0]?.shoulder,b=joints?.[1]?.shoulder
    const x=a&&b ? (a.x+b.x)/2 : pelvis.x
    const y=a&&b ? (a.y+b.y)/2 : pelvis.y+.44
    const z=a&&b ? (a.z+b.z)/2 : pelvis.z
    project(11,x,y,z,.163)
    project(12,x+.52*(x-pelvis.x),y+.52*(y-pelvis.y),z+.52*(z-pelvis.z),.126)

    // Restrict fragment work to the silhouette and clear the painted lines.
    const nearPitch=Math.abs(node.position.x)<2.8 && Math.abs(node.position.z)<12.8
    bounds[0]=(minX+maxX)/2; bounds[1]=(minZ+maxZ)/2
    bounds[2]=maxX-minX; bounds[3]=maxZ-minZ
    mesh.position.set(bounds[0],nearPitch ? .034 : 0,bounds[1])
    mesh.scaling.set(bounds[2],1,bounds[3])
  }
}
