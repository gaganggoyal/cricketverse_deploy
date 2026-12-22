import type { Scene } from '@babylonjs/core/scene'
import type { Camera } from '@babylonjs/core/Cameras/camera'
import '@babylonjs/core/Rendering/depthRendererSceneComponent'
import '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent'
import { DepthOfFieldEffect } from '@babylonjs/core/PostProcesses/depthOfFieldEffect'
import { PostProcessRenderPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/postProcessRenderPipeline'
import type { direct } from './director'
import { unit } from '@/game/flight'

type Shot = ReturnType<typeof direct>

// Follow the subject along the optical axis. Pull back to deep focus
// during the gather, well before a ball can travel towards the camera.
export function playerFocus({name,eye,focus}:Shot,t:number) {
  const strength=name==='run-up'?unit((.236-t)/.056):
    name==='guard'||name==='acknowledgement'||name==='celebration'?1:0
  if(!strength)return
  const distance=Math.hypot(eye[0]-focus[0],eye[1]-focus[1],eye[2]-focus[2])*1000
  const focalLength=180
  // Keep the distant rows equally soft as the bowler runs towards us.
  return {distance,focalLength,fStop:focalLength**2/((distance-focalLength)*1.3*strength)}
}

export function playerLens(scene:Scene,camera:Camera) {
  const engine=scene.getEngine()
  if(engine.webGLVersion<2||!engine.getCaps().textureHalfFloatRender)return
  const depth=scene.enableDepthRenderer(camera)
  const map=depth.getDepthMap()
  // Everything behind the rope is already at maximum blur. Avoid a
  // second draw of the animated spectators and digital boards.
  map.renderListPredicate=mesh=>mesh.name!=='terrace'&&!mesh.name.startsWith('fans-')
  const effect=new DepthOfFieldEffect(scene,map)
  const pipe=new PostProcessRenderPipeline(engine,'player')
  pipe.addEffect(effect)
  const manager=scene.postProcessRenderPipelineManager
  manager.addPipeline(pipe)
  manager.attachCamerasToRenderPipeline(pipe.name,camera)
  const passes=effect.getPostProcesses(camera)
  return (shot:Shot,t:number)=>{
    const focus=playerFocus(shot,t)
    // This is the only post-process in the match scene. Keep it attached
    // across cuts and skip both passes while tracking play or compiling.
    const active=!!focus&&effect.isSupported&&!!passes?.every(p=>p.isReady())
    depth.enabled=scene.postProcessesEnabled=active
    if(!active||!focus)return
    const width=engine.getRenderWidth(),height=engine.getRenderHeight()
    const size=map.getSize()
    if(size.width!==width||size.height!==height)map.resize({width,height})
    effect.focusDistance=focus.distance
    effect.focalLength=effect.lensSize=focus.focalLength
    effect.fStop=focus.fStop
  }
}
