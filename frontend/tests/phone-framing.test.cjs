const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Vector3,Matrix}=require('@babylonjs/core/Maths/math.vector')
const {Viewport}=require('@babylonjs/core/Maths/math.viewport')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {advance,current,showcase}=require('../src/game/engine')
const {release,deliveryPhysics,contact,decisionTime}=require('../src/game/flight')

test('portrait, fullscreen and rotated replay keep the directed delivery in frame without stretching',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  let resize
  global.ResizeObserver=class {constructor(f){resize=f} observe(){} disconnect(){}}
  const size={renderWidth:640,renderHeight:360,textureSize:2048}
  const engine=new NullEngine(size)
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}})})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  const events=current(advance(showcase('win'),'innings')).events
  const original=[]
  for(const [width,height] of [[640,360],[372,279],[390,487],[844,390],[844,283],[640,360]]){
    size.renderWidth=width
    size.renderHeight=height
    resize()
    const view=new Viewport(0,0,width,height)
    let i=0
    for(const e of events)for(const camera of [false,'player'])for(const time of [release,deliveryPhysics(e).landAt,contact,decisionTime(e)]){
      tv.draw(e,time,camera)
      const {x,y,z}=Vector3.Project(tv.ball.position,Matrix.Identity(),tv.scene.getTransformMatrix(),view)
      const {fov}=tv.camera
      const span=Math.tan(fov/2)
      if(!original[i])original.push({span,x:x/width,y:y/height})
      const ref=original[i++]
      const expansion=Math.max(1,height*16/(width*9))
      assert.ok(Math.abs(span-ref.span*expansion)<1e-6)
      assert.ok(Math.abs((x/width-.5)*expansion*width/height-(ref.x-.5)*16/9)<1e-4)
      assert.ok(Math.abs((y/height-.5)*expansion-(ref.y-.5))<1e-4)
      assert.ok(x>0&&x<width&&y>0&&y<height&&z>0&&z<1,[e.cue,camera,time,width,height,x,y,z].join(' '))
    }
  }
})
