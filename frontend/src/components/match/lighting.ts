import type { Scene } from '@babylonjs/core/scene'
import { Color3 } from '@babylonjs/core/Maths/math.color'
import { Mesh } from '@babylonjs/core/Meshes/mesh'
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder'
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder'
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial'
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture'

// One camera-centred dome. Compute the horizon haze and directional light
// on the vertices so the sky costs only a colour interpolation per pixel.
export function sky(scene:Scene,night:boolean){
  const dome=CreateSphere('sky dome',{diameter:540,segments:24,sideOrientation:Mesh.BACKSIDE},scene)
  dome.infiniteDistance=true
  dome.isPickable=false
  const colour=new ShaderMaterial('sky gradient',scene,{
    vertexSource:`
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      uniform vec3 haze, middle, topColour;
      varying vec3 tint;
      void main() {
        vec3 dir = normalize(position);
        float h = max(0.,dir.y);
        float light = .5 + .5 * dot(dir.xz,vec2(.67,-.74));
        vec3 low = mix(haze * (.77 + .23*light), middle, smoothstep(.02,.53,h));
        tint = mix(low, topColour, smoothstep(.25,.94,h));
        gl_Position = worldViewProjection * vec4(position,1.);
      }`,
    fragmentSource:`
      precision mediump float;
      varying vec3 tint;
      void main() { gl_FragColor = vec4(tint,1.); }`
  },{attributes:['position'],uniforms:['worldViewProjection','haze','middle','topColour']})
  colour.setColor3('haze',Color3.FromHexString(night?'#5a7598':'#f1efe1'))
  colour.setColor3('middle',Color3.FromHexString(night?'#182f58':'#80b8ed'))
  colour.setColor3('topColour',Color3.FromHexString(night?'#070f28':'#326fb4'))
  dome.material=colour
}

// The lit panel is 13 m wide and 5 m tall. Store the spill around it in
// the same texture. No post-processing pass or extra lights on the players.
export function lampPixels(){
  const pixels=new Uint8Array(512*256*4)
  for(let j=0;j<256;j++)for(let i=0;i<512;i++){
    const x=i+.5-256,y=j+.5-128
    const dx=Math.abs(x)-156,dy=Math.abs(y)-60
    const halo=Math.exp(-Math.hypot(Math.max(0,dx),Math.max(0,dy))/22)
    const p=(j*512+i)*4
    if(dx>0||dy>0){
      pixels[p]=173;pixels[p+1]=216;pixels[p+2]=255
      pixels[p+3]=Math.round(130*halo)
      continue
    }
    // 15 columns in three groups with five circular reflectors per column.
    const u=x+150,v=y+50
    const cx=(u%20)-10,cy=(v%20)-10
    const d2=cx*cx+cy*cy
    const gap=u<0||v<0||u>=300||v>=100||Math.abs(u%100-50)>48
    const light=gap?0:.21+.79*Math.min(1,Math.exp((39-d2)/32))
    pixels[p]=Math.min(255,38+238*light)
    pixels[p+1]=Math.min(255,57+233*light)
    pixels[p+2]=Math.min(255,83+223*light)
    pixels[p+3]=255
  }
  return pixels
}

export function floodlights(scene:Scene){
  const texture=RawTexture.CreateRGBATexture(lampPixels(),512,256,scene,true)
  texture.hasAlpha=true
  const lamps=new StandardMaterial('lamp grid',scene)
  lamps.disableLighting=true
  lamps.diffuseColor=Color3.Black()
  lamps.emissiveColor=Color3.Black()
  lamps.emissiveTexture=texture
  lamps.diffuseTexture=texture
  lamps.useAlphaFromDiffuseTexture=true
  for(let i=0;i<8;i++){
    const angle=i*Math.PI/4
    const panel=CreatePlane('floodlights',{width:512/24,height:256/24},scene)
    panel.rotation.y=angle
    panel.rotation.x=-.31
    panel.position.set(80.68*Math.sin(angle),34,80.68*Math.cos(angle))
    panel.material=lamps
    panel.isPickable=false
  }
}
