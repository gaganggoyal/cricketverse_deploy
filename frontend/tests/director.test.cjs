const {test}=require('node:test')
const assert=require('node:assert/strict')
const { NullEngine }=require('@babylonjs/core/Engines/nullEngine')
const { Vector3:V, Matrix }=require('@babylonjs/core/Maths/math.vector')
const { Frustum }=require('@babylonjs/core/Maths/math.frustum')
const { Viewport }=require('@babylonjs/core/Maths/math.viewport')
const { CricketEngine }=require('../src/components/match/MatchEngine3D')
const { direct }=require('../src/components/match/director')
const { fieldingPlan }=require('../src/components/match/fielding')
const { advance, current, createGame, quickSetup, showcase }=require('../src/game/engine')
const { contact, decisionTime, deliveryPhysics, release, actionTimes, playback, secondsAt, trajectory }=require('../src/game/flight')
const { frameStep, replayPose, replayFraction, reviewPoint }=require('../src/game/replay')
const pilot=ending=>current(advance(showcase(ending),'innings')).events
const [dot,drive,single,bowled,square,six]=pilot('win')
const caught=pilot('catch').at(-1),saved=pilot('saved').at(-1)
const runout={...bowled,wicket_type:'Run out',cue:undefined}
const stumped={...bowled,wicket_type:'Stumped',spin:true,speed_kmh:84,delivery_type:'Leg break',cue:undefined}
const events=[dot,drive,single,bowled,square,six,caught,saved,runout,stumped]
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+' differs from '+b)
const at=(e,elapsed)=>playback(e,(actionTimes(e).hit+elapsed)/actionTimes(e).total)

test('review clock covers every pose once, reverses accurately and slows down at the bat',()=>{
  const sample=current(advance(createGame(quickSetup('MI','CSK','T20'),'timing',2153),'innings')).events
  for(const e of events.concat(sample)){
    let prev=-1
    for(let i=0;i<=100;i++){
      const p=replayPose(e,i/100)
      assert.ok(p>prev&&p<=1)
      close(replayFraction(e,p),i/100)
      prev=p
    }
    close(replayPose(e,.45),contact)
    const ahead=frameStep(e,contact,1)
    close(secondsAt(e,ahead)-secondsAt(e,contact),1/60)
    close(frameStep(e,ahead,-1),contact)
    close(frameStep(e,0,-1),0)
    close(frameStep(e,1,1),1)
    assert.ok(7400*(replayFraction(e,ahead)-.45)>1000/60)
  }
  for(const [e,name] of [[drive,'Rope'],[six,'Rope'],[caught,'Catch'],[saved,'Save'],[stumped,'Wicket'],[bowled,'Wicket'],[runout,'Wicket']]){
    assert.deepEqual(reviewPoint(e),[name,decisionTime(e)])
  }
})

test('TV cuts follow the physical events through the hands, throw, crease, signal and crowd',()=>{
  for(const e of events){
    const plan=fieldingPlan(e,false)
    const shot=(t,side=false)=>{
      const play=plan?.(t)
      const ball=t>contact&&play?play.ball:trajectory(e,t)
      return direct(e,t,side,ball,[e.landing.x,0,-e.landing.z],true,play)
    }
    if(e===dot){
      assert.equal(shot(0).name,'guard')
      assert.equal(shot(.15).name,'approach')
      assert.equal(shot(.2).name,'bowler')
      assert.equal(shot(.95).name,'reset')
    }
    assert.equal(shot(release).name,'bowler')
    assert.equal(shot(contact,true).name,'square')
    assert.equal(shot(contact,'stumps').name,'stumps')
    if(e.runs>=4){
      assert.equal(shot(decisionTime(e)).name,'track')
      assert.equal(shot(.91).name,'signal')
      assert.equal(shot(.96).name,'terrace')
    }
    if(e===caught)assert.equal(shot(decisionTime(e)).name,'catch')
    if(e===stumped)assert.equal(shot(decisionTime(e)).name,'keeper')
    if(plan&&['return','runout'].includes(plan(0).kind)){
      const {pickup,release:send,arrival}=plan(0)
      assert.equal(shot(at(e,pickup)).name,'pickup')
      assert.equal(shot(at(e,send+.03)).name,'throw')
      assert.equal(shot(at(e,arrival)).name,'crease')
    }
  }
})

test('the TV lens includes the far boards and holds the striker with the departing ball for half a second',()=>{
  const viewport=new Viewport(0,0,1,1)
  for(const e of [dot,drive,single,square,six,caught,saved,runout]){
    const plan=fieldingPlan(e,false)
    for(const angle of [false,'player']){
      const lens=t=>direct(e,t,angle,t>contact&&plan?plan(t).ball:trajectory(e,t),
        [e.landing.x,0,-e.landing.z],true,plan?.(t))
      const start=lens(contact)
      for(const t of [release,contact,...Array.from({length:30},(_,i)=>at(e,(i+1)/60))]){
        if(angle==='player'&&t===release)continue
        const {name,eye,focus,fov}=lens(t)
        assert.equal(name,start.name)
        assert.deepEqual(eye,start.eye)
        const view=Matrix.LookAtLH(V.FromArray(eye),V.FromArray(focus),V.Up())
        const projection=Matrix.PerspectiveFovLH(fov,16/9,.1,340)
        const ball=t>contact&&plan?plan(t).ball:trajectory(e,t)
        const points=[ball,[0,1.8,8.94],[0,0,8.94]]
        if(!angle&&t<=contact)points.push([0,1,69])
        for(const point of points){
          const {x,y,z}=V.Project(V.FromArray(point),Matrix.Identity(),view.multiply(projection),viewport)
          assert.ok(x>0&&x<1&&y>0&&y<.82&&z>0&&z<1,[name,e.outcome,t,point,x,y,z].join(' '))
        }
      }
      if(e.runs>=4||e===caught)assert.equal(lens(at(e,.52)).name,'track')
      assert.deepEqual(lens(contact),start)
    }
  }
})

test('fast shots stay in view from impact to the tracker and through ground pickups',()=>{
  const viewport=new Viewport(0,0,1,1)
  const sample=current(advance(createGame(quickSetup('MI','CSK','T20'),'timing',9),'innings')).events
  const checked=new Set()
  for(const e of events.concat(sample)){
    const plan=fieldingPlan(e,false)
    const hit=e.runs>=4||e.wicket_type==='Caught'
    if(!plan&&!hit)continue
    const times=Array.from({length:12},(_,i)=>contact+i*.002)
    if(plan&&['return','runout'].includes(plan(0).kind)){
      for(let i=0;i<=12;i++)times.push(at(e,plan(0).pickup-.57+i*.05))
    }
    for(const t of times){
      const play=plan?.(t)
      const point=t>contact&&play?play.ball:trajectory(e,t)
      for(const angle of [false,true,'player']){
        const {name,eye,focus,fov}=direct(e,t,angle,point,[e.landing.x,0,-e.landing.z],true,play)
        if(angle==='player'&&hit)assert.ok(['stroke','track'].includes(name),name)
        // On twos and threes the Player angle deliberately stays with the runner.
        if(name==='running'&&angle==='player')continue
        checked.add(name)
        const view=Matrix.LookAtLH(V.FromArray(eye),V.FromArray(focus),V.Up())
        const projection=Matrix.PerspectiveFovLH(fov,16/9,.1,340)
        const {x,y,z}=V.Project(V.FromArray(point),Matrix.Identity(),view.multiply(projection),viewport)
        assert.ok(x>0&&x<1&&y>0&&y<.82&&z>0&&z<1,[name,e.outcome,t,x,y,z].join(' '))
      }
    }
  }
  for(const name of ['track','pickup'])assert.ok(checked.has(name))
})

test('Player follows the delivery arm, keeps the ball in frame through the cut and reverses cleanly',()=>{
  const viewport=new Viewport(0,0,1,1)
  const wide={...dot,spin:true,speed_kmh:87,outcome:'WD',cue:undefined}
  for(const e of events.concat(wide)){
    const lens=t=>direct(e,t,'player',trajectory(e,t),[0,0,0],true)
    assert.equal(lens(.19).name,'run-up')
    const start=lens(release)
    assert.equal(start.name,'run-up')
    assert.equal(lens(contact).name,'stroke')
    for(let i=0;i<=100;i++){
      const t=release+(contact-release)*i/100
      const {eye,focus,fov}=lens(t)
      const view=Matrix.LookAtLH(V.FromArray(eye),V.FromArray(focus),V.Up())
      const projection=Matrix.PerspectiveFovLH(fov,16/9,.1,340)
      const {x,y,z}=V.Project(V.FromArray(trajectory(e,t)),Matrix.Identity(),view.multiply(projection),viewport)
      assert.ok(x>.03&&x<.97&&y>.03&&y<.82&&z>0&&z<1,[e.cue,i,x,y,z].join(' '))
    }
    assert.deepEqual(lens(release),start)
  }
})

test('Player cuts to the right participant only after the decision and leaves run-outs at the crease',()=>{
  for(const e of events){
    const plan=fieldingPlan(e,false)
    const lens=t=>direct(e,t,'player',plan?.(t).ball??trajectory(e,t),[e.landing.x,0,-e.landing.z],true,plan?.(t))
    const decision=lens(decisionTime(e))
    assert.ok(!['acknowledgement','celebration'].includes(decision.name))
    if(e===drive||e===six)assert.equal(lens(.96).name,'acknowledgement')
    if([caught,bowled,stumped].includes(e))assert.equal(lens(.96).name,'celebration')
    if(e===runout)assert.equal(lens(.96).name,'crease')
    assert.deepEqual(lens(decisionTime(e)),decision)
  }
})

test('TV and Player hold on the bowled striker between the wicket and the celebration',()=>{
  for(const e of [bowled,{...bowled,cue:undefined}]){
    for(const angle of [false,'player',true,'aerial','stumps']){
      const lens=t=>direct(e,t,angle,trajectory(e,t),[0,0,0],true)
      const impact=lens(decisionTime(e))
      assert.equal(impact.name,angle==='aerial'?'aerial':'bails')
      if(angle===false||angle==='player'){
        assert.equal(lens(.65).name,'bails')
        const held=lens(.66)
        assert.equal(held.name,'dismissal')
        assert.deepEqual(lens(.9),held)
        assert.equal(lens(.96).name,'celebration')
        assert.deepEqual(lens(.76),held)
      }else assert.equal(lens(.76).name,impact.name)
      assert.deepEqual(lens(decisionTime(e)),impact)
    }
  }
})

test('Stumps clears the striker, Side includes the keeper and Aerial follows the ball in both directions',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}})})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  const view=new Viewport(0,0,1,1)
  const project=p=>V.Project(p,Matrix.Identity(),tv.scene.getTransformMatrix(),view)
  for(const e of [dot,six,stumped]){
    for(const time of [release,deliveryPhysics(e).landAt,contact]){
      tv.draw(e,time,true)
      for(const player of [tv.batsman,tv.keeper]){
        const {x,y}=project(player.node.position)
        assert.ok(x>.03&&x<.97&&y<.82,[e.cue,time,x,y].join(' '))
      }
    }
    tv.draw(e,release,'stumps')
    const head=actor=>project(actor.portrait.mesh.getAbsolutePosition())
    assert.ok(head(tv.batsman).x-head(tv.bowler).x>.18)
    tv.draw(e,release,'aerial')
    assert.ok(project(tv.bowler.node.position).y-head(tv.bowler).y>.04)
  }
  for(const e of [six,caught,square,drive]){
    const poses=[.71,.83,.91,.71]
    for(const t of poses){
      tv.draw(e,t,'stumps')
      const eye=tv.camera.position.clone()
      tv.draw(e,t,true)
      assert.ok(V.Distance(eye,tv.camera.position)>2,[e.cue,t].join(' '))
      tv.draw(e,t,'aerial')
      const {x,y}=project(tv.ball.position)
      // After a six clears the seats, the director holds the landing
      // section below it rather than panning away from the ground.
      if(e===six&&Math.hypot(tv.ball.position.x,tv.ball.position.z)>71){
        assert.ok(Math.abs(x-.5)<.001&&y>.03&&y<.5)
      }else assert.ok(Math.hypot(x-.5,y-.5)<.001)
    }
  }
})

test('wide angles keep the ball visible on a small display without moving it or inflating close-ups',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  let resize
  global.ResizeObserver=class {constructor(callback){resize=callback} observe(){} disconnect(){}}
  const options={renderWidth:640,renderHeight:360,textureSize:2048}
  const engine=new NullEngine(options)
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}})})
  const canvas={clientWidth:320,clientHeight:180}
  engine.getRenderingCanvas=()=>canvas
  const tv=new CricketEngine(canvas,'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  for(const [width,buffer] of [[320,640],[640,512],[960,960],[320,320]]){
    canvas.clientWidth=width
    canvas.clientHeight=width*9/16
    options.renderWidth=buffer
    options.renderHeight=buffer*9/16
    resize()
    const w=Math.min(width,buffer)
    const viewport=new Viewport(0,0,w,w*9/16)
    for(const angle of ['aerial','stumps',true,'player',false]){
      for(const time of [release,deliveryPhysics(drive).landAt,contact,decisionTime(drive)]){
        tv.draw(drive,time,angle)
        const centre=tv.ball.position
        assert.ok(V.Distance(centre,V.FromArray(trajectory(drive,time)))<.001)
        // Measure against the actual camera transform, along its vertical axis.
        const up=tv.camera.getDirection(V.Up()).scale(.039*tv.ball.scaling.y)
        const project=point=>V.Project(point,Matrix.Identity(),tv.scene.getTransformMatrix(),viewport).y
        const diameter=project(centre.subtract(up))-project(centre.add(up))
        assert.ok(diameter>2.39,[angle,time,width,buffer,diameter].join(' '))
        if(angle==='player'&&time===contact)assert.equal(tv.ball.scaling.y,1)
      }
    }
  }
})

test('the ball clears the score strip at release, bounce, impact and every decisive play in 16:9',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}})})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  const viewport=new Viewport(0,0,1,1)
  const misses=[]
  for(const angle of [false,'player']){
    // The score strip is outside the WebGL canvas. Check the soles,
    // including the forward toe, rather than just the ankle joint.
    for(const [e,actor,poses] of [
      [dot,tv.bowler,[.24,.27,.29,release,.31]],
      [stumped,tv.bowler,[release]],
      [six,tv.batsman,[contact,.47,.48]],
      [caught,tv.runner,[.82,.83,.84,.85,.86,.87,.88,.89,.9]],
    ]){
      for(const t of poses){
        tv.draw(e,t,angle)
        const matrix=tv.scene.getTransformMatrix()
        for(const foot of actor.feet){
          const vertices=foot.getVerticesData('position')
          const world=foot.getWorldMatrix()
          for(let i=0;i<vertices.length;i+=3){
            const {x,y}=V.Project(V.FromArray(vertices,i),world,matrix,viewport)
            if(x<.01||x>.99||y<.01||y>.82)assert.fail([e.cue,angle,t,x,y].join(' '))
          }
        }
      }
    }
    const actor=tv.batsman
    const project=mesh=>V.Project(mesh.getAbsolutePosition(),Matrix.Identity(),tv.scene.getTransformMatrix(),viewport)
    let before
    for(const t of [.66,.72,.76,.8,.84,.88,.9]){
      tv.draw(bowled,t,angle)
      const head=project(actor.portrait.mesh)
      for(const {x,y} of [head,...actor.handsOnBall.map(project)]){
        assert.ok(x>.2&&x<.8&&y>.1&&y<.8,[angle,t,x,y].join(' '))
      }
      if(t===.72)before=head.y
      if(t===.88)assert.ok(head.y>before+.04)
      for(const {shoulder,bend,grip} of actor.joints){
        close(V.Distance(shoulder,bend),.35)
        close(V.Distance(bend,grip),.35)
      }
    }
  }
  // Keep both wickets visible without advancing the run-up during the flyover.
  let previousHeight=Infinity
  for(let i=0;i<=20;i++){
    tv.draw(undefined,i/20,'opening',true)
    assert.ok(tv.camera.position.y<previousHeight)
    previousHeight=tv.camera.position.y
    close(tv.bowler.node.position.z,-19)
    for(const end of [-10.06,10.06]){
      const p=V.Project(new V(0,0,end),Matrix.Identity(),tv.scene.getTransformMatrix(),viewport)
      assert.ok(p.x>.05&&p.x<.95&&p.y>.05&&p.y<.85&&p.z>0&&p.z<1)
    }
  }
  // Repeating a pose with no parent movement used to cull the uniform
  // while leaving the umpire's head, hands and shoes on screen.
  for(const t of [.22,.22,.295,.22]){
    tv.draw(dot,t,'player')
    const planes=Frustum.GetPlanes(tv.scene.getTransformMatrix())
    for(const actor of [tv.umpire,tv.bowler]){
      assert.ok(actor.uniform.mesh.isInFrustum(planes))
      const centre=actor.uniform.mesh.getBoundingInfo().boundingBox.centerWorld
      assert.ok(Math.abs(centre.z-actor.node.position.z)<1)
    }
  }
  for(const e of events){
    const poses=[release,deliveryPhysics(e).landAt,contact]
    if(e.runs>=4||e.is_wicket)poses.push(decisionTime(e))
    const play=fieldingPlan(e,false)?.(0)
    if(play&&['return','runout'].includes(play.kind))poses.push(...[play.pickup,play.release,play.arrival].map(s=>at(e,s)))
    for(const angle of [false,true,'stumps','aerial','player']){
      for(const pose of poses){
        tv.draw(e,pose,angle)
        const {x,y,z}=V.Project(tv.ball.position,Matrix.Identity(),tv.scene.getTransformMatrix(),viewport)
        if(!(x>.03&&x<.97&&y>.03&&y<.82&&z>0&&z<1))misses.push([e.cue||e.wicket_type,angle,pose,x,y,z])
      }
    }
  }
  assert.deepEqual(misses,[])
})

test('the portrait lens follows the approach and restores deep focus before release',t=>{
  const {playerLens,playerFocus}=require('../src/components/match/playerLens')
  const {Scene}=require('@babylonjs/core/scene')
  const {FreeCamera}=require('@babylonjs/core/Cameras/freeCamera')
  const engine=new NullEngine()
  const scene=new Scene(engine)
  const camera=new FreeCamera('preview',new V(0,1,-1),scene)
  t.after(()=>{scene.dispose();engine.dispose()})
  assert.equal(playerLens(scene,camera),undefined)
  // Exercise the render graph independently of GPU shader compilation.
  engine._webGLVersion=2
  engine.getCaps().textureHalfFloatRender=true
  const update=playerLens(scene,camera)
  const lens=(e,t,angle='player')=>direct(e,t,angle,trajectory(e,t),[0,0,0],true)
  const start=lens(dot,.1)
  update(start,.1)
  assert.ok(scene.postProcessesEnabled)
  assert.ok(playerFocus(start,.1).distance>playerFocus(lens(dot,.18),.18).distance)
  for(const time of [release,contact,decisionTime(six)]){
    update(lens(six,time),time)
    assert.equal(scene.postProcessesEnabled,false)
  }
  update(lens(six,.99),.99)
  assert.ok(scene.postProcessesEnabled)
  assert.equal(lens({...dot,cue:undefined,ball:1},.1,false).name,'run-up')
  assert.equal(lens({...dot,cue:undefined,ball:1},release,false).name,'bowler')
})

test('Player follows the striker at each crease turn without hiding the final return or the showcase save',()=>{
  const {finish}=require('../src/game/flight')
  for(const runs of [2,3]){
    const e={...single,cue:undefined,runs,outcome:String(runs)}
    const lens=(event,t,angle='player')=>direct(event,t,angle,trajectory(event,t),[0,0,0],true)
    for(let leg=1;leg<runs;leg++){
      const t=contact+(.095+leg/runs/1.12)*(finish-contact)
      const view=lens(e,t)
      assert.equal(view.name,'running')
      close(view.focus[2],leg===1?-9.24:8.94)
      close(replayPose(e,replayFraction(e,t)),t)
      assert.notEqual(lens(e,t,false).name,'running')
      assert.notEqual(lens(saved,t).name,'running')
      assert.deepEqual(lens(e,t),view)
    }
    assert.notEqual(lens(e,finish).name,'running')
  }
})
