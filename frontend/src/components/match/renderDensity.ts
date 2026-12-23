import type { Quality } from '../arena/Picture'

// Auto adjusts the drawing buffer only. Keep the canvas layout, scene,
// cameras and current delivery intact, including when the device rotates.
export class RenderDensity {
  private step=0
  private frames=0
  private elapsed=0
  private slowWindows=0
  private fastWindows=0

  constructor(private quality:Quality) {}

  ratio(dpr:number,width:number,height:number){
    if(this.quality!=='Auto')return Math.min(dpr,this.quality==='Compact'?1:2)
    const budget=Math.sqrt(1920*1080/Math.max(1,width*height))
    const maximum=Math.min(dpr,1.6,budget)
    return Math.min(maximum,Math.max(.8,maximum*.8**this.step))
  }

  // Two slow seconds to drop a step, six smooth seconds to recover one.
  // The caller excludes pauses, cuts between deliveries and scrubbing.
  sample(ms:number){
    if(this.quality!=='Auto'||!(ms>0)||ms>250)return false
    this.frames++
    this.elapsed+=ms
    if(this.elapsed<1000)return false
    const average=this.elapsed/this.frames
    this.frames=this.elapsed=0
    this.slowWindows=average>37?this.slowWindows+1:0
    this.fastWindows=average<20?this.fastWindows+1:0
    const next=this.slowWindows>=2?Math.min(3,this.step+1)
      :this.fastWindows>=6?Math.max(0,this.step-1):this.step
    if(next===this.step)return false
    this.step=next
    this.slowWindows=this.fastWindows=0
    return true
  }
}
