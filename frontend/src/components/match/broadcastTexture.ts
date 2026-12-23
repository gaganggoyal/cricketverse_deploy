import type { Scene } from '@babylonjs/core/scene'
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial'
import { Texture } from '@babylonjs/core/Materials/Textures/texture'

type Apply=(texture:Texture)=>void
type Entry={waiting:Apply[];texture?:Texture;failed?:boolean}
const cache=new WeakMap<Scene,Map<string,Entry>>()

// A pending diffuse map hides the entire mesh. Babylon can also mark a
// failed image ready after replacing it with its checkerboard. Keep using
// the material's own colours until a real image has reached the GPU.
export function broadcastTexture(material:StandardMaterial,path:string,apply:Apply){
  const scene=material.getScene()
  let maps=cache.get(scene)
  if(!maps){maps=new Map();cache.set(scene,maps)}
  const existing=maps.get(path)
  if(existing?.texture){apply(existing.texture);return}
  if(existing?.failed)return
  const entry:Entry=existing??{waiting:[]}
  entry.waiting.push(texture=>{
    // A change of strike may have disposed the original head already.
    if(scene.materials.includes(material))apply(texture)
  })
  if(existing)return
  maps.set(path,entry)
  function load(retry:boolean){
    if(scene.isDisposed)return
    // Use a fresh URL for the single shared retry. Reopening the original
    // URL can return Babylon's cached replacement even after a network fix.
    const texture=new Texture(retry?path+'?retry=1':path,scene,false,true,
      Texture.TRILINEAR_SAMPLINGMODE,null,()=>{
        if(!retry)load(true)
        else {entry.failed=true;entry.waiting=[]}
      })
    const attach=()=>{
      if(scene.isDisposed||texture.loadingError||!texture.isReady())return
      entry.texture=texture
      for(const use of entry.waiting)use(texture)
      entry.waiting=[]
    }
    if(texture.isReady())attach()
    else texture.onLoadObservable.addOnce(attach)
  }
  load(false)
}
