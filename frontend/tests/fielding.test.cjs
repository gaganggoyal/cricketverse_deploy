const test=require('node:test')
const assert=require('node:assert/strict')
const { NullEngine }=require('@babylonjs/core/Engines/nullEngine')
const { Vector3:V }=require('@babylonjs/core/Maths/math.vector')
const { CricketEngine }=require('../src/components/match/MatchEngine3D')
const { fieldingPlan }=require('../src/components/match/fielding')
const { current, advance, showcase, createGame, quickSetup }=require('../src/game/engine')
const { actionTimes, contact, decisionTime, finish, playback, trajectory }=require('../src/game/flight')
const pilot=ending=>current(advance(showcase(ending),'innings')).events
const [dot,drive,single,bowled,square,saved]=pilot('saved')
const caught=pilot('catch').at(-1)
const runout={...bowled,wicket_type:'Run out',cue:undefined}
const stumped={...bowled,wicket_type:'Stumped',cue:undefined,spin:true,speed_kmh:84,delivery_type:'Leg break'}

function stadium(){
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}})})
  return new CricketEngine({},'#004BA0','#FFCB05',true,engine)
}
function at(e,elapsed){
  const {hit,total}=actionTimes(e)
  return playback(e,(hit+elapsed)/total)
}
const world=mesh=>V.TransformCoordinates(V.Zero(),mesh.computeWorldMatrix(true))
const palms=player=>V.Center(...player.handsOnBall.map(world))
const toe=player=>V.TransformCoordinates(new V(0,.29,0),player.blade.computeWorldMatrix(true))
function near(a,b,tolerance=.001){
  const d=V.Distance(a,b)
  assert.ok(d<tolerance,`Distance ${d} exceeds ${tolerance} between ${a} and ${b}`)
}

test('pickup, transfer, overarm release and return connect to the rendered hands, including after a seek',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  for(const e of [single,square,saved,runout]){
    const plan=fieldingPlan(e,false)
    const {pickup,release,arrival,end}=plan(0)
    assert.ok(pickup<release&&release<arrival)
    const draw=elapsed=>game.draw(e,at(e,elapsed))
    draw(pickup)
    const position=game.runner.node.position.clone()
    near(game.ball.position,end)
    near(palms(game.runner),game.ball.position,.036)
    const hands=game.runner.handsOnBall.map(world)
    draw(pickup+.6*(release-pickup))
    near(world(game.runner.handsOnBall[1]),game.ball.position)
    draw(release-.05)
    near(world(game.runner.handsOnBall[1]),game.ball.position)
    draw(release)
    near(world(game.runner.handsOnBall[1]),game.ball.position)
    draw((release+arrival)/2)
    assert.ok(game.ball.position.y>1.2)
    draw(arrival)
    if(e===runout)near(game.ball.position,new V(0,.38,-10.06))
    else near(game.ball.position,palms(game.keeper))
    draw(pickup)
    near(game.runner.node.position,position)
    near(game.ball.position,end)
    game.runner.handsOnBall.forEach((mesh,i)=>near(world(mesh),hands[i]))
  }
})

test('fielders reach the turf without stretching and take the ball around the throwing shoulder',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  const {runner}=game
  for(const e of [single,square,saved,runout]){
    const plan=fieldingPlan(e,false)
    const {pickup,release}=plan(0)
    let previous
    // Sample the rig at 120 Hz in player coordinates to isolate the arm
    // motion from the sprint and the turn towards the receiving wicket.
    for(let tick=-54;tick<=(release-pickup)*120;tick++){
      const time=at(e,pickup+tick/120)
      const play=plan(time)
      runner.pose(time,e,play.run,play.metres,play)
      for(const {shoulder,bend,grip} of runner.joints){
        assert.ok(V.Distance(shoulder,bend)<.365&&V.Distance(bend,grip)<.365,'arm stretch at '+tick)
      }
      const {shoulder,bend,grip}=runner.joints[1]
      if(tick>=0){
        assert.ok(V.Distance(shoulder,grip)>.25,'ball folded into shoulder at '+tick)
        if(previous)assert.ok(V.Distance(previous,bend)<.09,'elbow jumped at '+tick)
        previous=bend.clone()
      }
    }
  }
})

test('a throwing fielder steps one foot at a time and braces both boots through the follow-through',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  const {runner}=game
  for(const e of [single,square,saved,runout]){
    const {pickup,release}=fieldingPlan(e,false)(0)
    const spikes=phase=>{
      game.draw(e,at(e,pickup+phase*(release-pickup)))
      return runner.feet.map(boot=>{
        const matrix=boot.computeWorldMatrix(true)
        return [-.11,.125].map(z=>V.TransformCoordinates(new V(0,-.067,z),matrix))
      })
    }
    const gather=spikes(0),brace=spikes(1)
    let last=gather
    for(let frame=0;frame<=60;frame++){
      const phase=frame/40
      const current=spikes(phase)
      for(const [j,foot] of current.entries()){
        const planted=phase<=(j===0?.42:.07)?gather:phase>=(j===0?.75:.40)?brace:null
        for(const [k,point] of foot.entries()){
          if(planted)near(point,planted[j][k])
          assert.ok(point.y>-.001&&point.y<.1)
          if(Math.abs(phase-(j===0?.58:.235))<.02)assert.ok(point.y>.08)
          assert.ok(V.Distance(point,last[j][k])<.06,'boot jumped at '+phase)
        }
        const {hip,knee,ankle}=runner.joints[j]
        for(const end of [hip,ankle])assert.ok(Math.abs(V.Distance(end,knee)-.468)<.001)
      }
      assert.ok(Math.min(current[0][0].y,current[1][0].y)<.001)
      last=current
    }
    spikes(0).forEach((foot,j)=>foot.forEach((point,k)=>near(point,gather[j][k])))
  }
})

test('a boundary catch stays inside the rope, is taken with both hands and is held up',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  const pickup=fieldingPlan(caught,false)(0).pickup
  const body=game.runner.node.getChildren().find(p=>p.name==='spine')
  const shoes=game.runner.node.getChildMeshes().filter(m=>m.material?.name==='#f5f7fafalse')
  assert.equal(shoes.length,2)
  game.draw(caught,at(caught,pickup-.06))
  const planted=shoes.map(world)
  assert.equal(game.runner.joints.length,2)
  for(let i=-12;i<=32;i++){
    game.draw(caught,at(caught,pickup+i/30))
    for(const [j,foot] of shoes.entries()){
      const centre=world(foot)
      assert.ok(Math.hypot(centre.x,centre.z)+.16<65.88)
      if(i>=-1&&i<10)near(centre,planted[j])
    }
    for(const {hip,knee,ankle,shoulder,bend,grip} of game.runner.joints){
      assert.ok(V.Distance(hip,knee)<.545&&V.Distance(knee,ankle)<.545,'leg reach at '+i)
      assert.ok(V.Distance(shoulder,bend)<.381&&V.Distance(bend,grip)<.381,'arm reach at '+i)
    }
  }
  game.draw(caught,finish)
  assert.ok(body.rotation.z<-.4)
  assert.ok(body.position.x>.2)
  near(game.ball.position,palms(game.runner))
  near(game.ball.position,V.FromArray(trajectory(caught,finish)))
  assert.ok(game.runner.node.position.length()<65.6)
  game.draw(caught,1)
  near(game.ball.position,world(game.runner.handsOnBall[1]))
  assert.ok(game.ball.position.y>1.8)
})

test('bails, grounded bats and keeper gloves agree with the decision at each crease',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  for(const e of [bowled,runout,stumped]){
    const when=decisionTime(e),bail=game.bails[e===runout?0:2]
    game.draw(e,when)
    assert.equal(bail.position.y,.74)
    assert.ok(Math.abs(game.ball.position.z-bail.position.z)<.001)
    if(e===runout){
      const tip=toe(game.batsman)
      assert.ok(tip.z> -8.84&&tip.z< -8.1&&tip.y<.055,tip.toString())
    }else if(e===stumped){
      assert.ok(game.batsman.node.position.z<8.1)
      near(palms(game.keeper),game.ball.position)
      for(const x of [.51,.56,.61,.72,.8]){
        game.draw(e,x)
        near(palms(game.keeper),game.ball.position)
      }
    }
    game.draw(e,when+.04)
    assert.ok(bail.position.y>.74)
    if(e===runout)assert.ok(game.ball.position.y<.12&&game.ball.position.x<-.8)
    game.draw(e,when-.016)
    assert.equal(bail.position.y,.74)
  }
  game.draw(single,finish)
  const tip=toe(game.batsman)
  assert.ok(tip.z< -8.84&&tip.y<.055,tip.toString())
  assert.ok(toe(game.partner).z>8.84)
})

test('fielders fit the available sprint, leave the keeper in place and never teleport during a return',()=>{
  assert.equal(fieldingPlan(dot,false),undefined)
  assert.equal(fieldingPlan(drive,false)(1).kind,'chase')
  const events=current(advance(createGame(quickSetup('MI','CSK','T20'),'sample',438),'innings')).events
  const oblique={...caught,landing:{x:30*Math.sin(2.6),z:30*Math.cos(2.6)}}
  for(const e of [...events,saved,caught,runout,oblique]){
    const power=e.over<6
    const sample=fieldingPlan(e,power)
    if(!sample) continue
    const {hit,total}=actionTimes(e)
    let prev=sample(contact)
    assert.ok(prev.index>0&&prev.index<=9)
    if(power&&prev.index<8)assert.ok(prev.position.length()<=26.001)
    if(['return','runout'].includes(prev.kind))assert.ok(prev.arrival<=total-hit+.001)
    for(let i=1;i<=(total-hit)*30;i++){
      const now=sample(at(e,i/30))
      assert.ok(now.ball.every(Number.isFinite))
      assert.ok(V.Distance(prev.position,now.position)*30<7.11)
      assert.ok(V.Distance(V.FromArray(now.ball),V.FromArray(prev.ball))*30<55)
      prev=now
    }
  }
})
test('keeper clears the batter, gathers wides and no balls, and misses byes that reach a fielder',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  game.draw(dot,contact)
  assert.ok(Math.abs(game.keeper.node.position.x-game.batsman.node.position.x)>.7)
  for(const outcome of ['WD','NB']){
    const e={...dot,outcome,runs:1}
    game.draw(e,.54)
    near(palms(game.keeper),game.ball.position)
  }
  const {bowl,chances}=require('../src/game/engine')
  const start=createGame(quickSetup(),'extras',139)
  let floor=0
  for(const [outcome,p] of chances(start)){
    if(outcome==='B'||outcome==='LB'){
      const e=current(bowl(start,()=>floor+p/2)).events[0]
      assert.equal(e.outcome,outcome)
      const plan=fieldingPlan(e,true)
      assert.equal(plan(0).kind,'return')
      assert.ok(plan(0).end.length()>12)
      if(outcome==='B'){
        const {pickup}=plan(0)
        for(let i=0;i<60;i++){
          game.draw(e,at(e,pickup*i/60),false,true)
          if(Math.abs(game.ball.position.z-14)<.5)assert.ok(Math.abs(game.ball.position.x-game.keeper.node.position.x)>.5)
        }
      }
      game.draw(e,finish,false,true)
      assert.ok(toe(game.batsman).z< -8.84)
    }
    floor+=p
  }
  game.draw(bowled,finish)
  assert.ok(game.ball.position.y<.05&&game.ball.position.x>1)
})
test('delivery stride plants the front heel behind the line except on a no-ball and releases from the hand',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  const {release}=require('../src/game/flight')
  const shoe=game.bowler.node.getChildMeshes().find(m=>m.material?.name==='#f5f7fafalse')
  const heel=()=>V.TransformCoordinates(new V(0,0,-.158),shoe.computeWorldMatrix(true))
  for(const ball of [dot,stumped,{...dot,spin:false,speed_kmh:101,delivery_type:'Change-up'}]){
    for(const outcome of ['0','NB']){
      const e={...ball,cue:undefined,outcome}
      game.draw(e,release)
      const front=heel()
      const z=game.bowler.node.position.z
      assert.ok(outcome==='NB'?front.z>-8.84:front.z< -8.84)
      assert.ok(Math.abs(front.y-.067-.02)<.002)
      near(world(game.bowler.handsOnBall[1]),game.ball.position)
      for(const seconds of [.025,.05,.09]){
        const {approach,total}=actionTimes(e)
        game.draw(e,playback(e,(approach-seconds)/total))
        near(heel(),front)
      }
      game.draw(e,release+.03)
      assert.ok(game.bowler.node.position.z>z)
      game.draw(e,release)
      near(heel(),front)
    }
  }
})

test('pace and spin roll off the planted spikes without stretching the legs or reversing the boot',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  game.lineup({striker:dot.batter,partner:dot.non_striker,bowler:dot.bowler})
  const actor=game.bowler,shoe=actor.feet[0]
  const spike=()=>V.TransformCoordinates(new V(0,-.067,.125),shoe.computeWorldMatrix(true))
  for(const ball of [dot,stumped])for(const outcome of ['0','NB']){
    const e={...ball,cue:undefined,outcome}
    const {approach,total}=actionTimes(e)
    const draw=seconds=>game.draw(e,playback(e,(approach+seconds)/total))
    draw(0)
    const planted=spike()
    let last=0
    for(const ms of [-320,-200,-170,-150,-120,-90,-50,0,8,16,25,33,42,50,58,67,75,90,120]){
      draw(ms/1000)
      const [left,right]=actor.joints
      assert.ok(V.Distance(left.shoulder,right.shoulder)<.45,'shoulder span at '+ms+' ms')
      for(const {hip,knee,ankle} of actor.joints){
        for(const end of [hip,ankle]){
          assert.ok(Math.abs(V.Distance(end,knee)-.468)<.001,'leg at '+ms+' ms')
        }
      }
      if(ms<0)continue
      const angle=shoe.rotationQuaternion.toEulerAngles().x
      // Once airborne the boot starts unwinding for the next stride.
      if(ms<=75)assert.ok(angle>last-.05,'toe roll at '+ms+' ms')
      if(ms<=16)near(spike(),planted)
      last=angle
    }
    assert.ok(last>.95)
    draw(0)
    near(spike(),planted)
  }
})

test('a stumping starts from the regular guard, with planted steps out and back on replay',t=>{
  const game=stadium()
  t.after(()=>game.dispose())
  const actor=game.batsman
  const feet=()=>actor.feet.map(world)
  game.draw({...stumped,wicket_type:undefined,is_wicket:false,outcome:'0'},0)
  const guard=feet()
  game.draw(stumped,contact)
  const advanced=feet()
  assert.ok(advanced.every(p=>p.z<8.84))
  for(const time of [0,.27,.31,.35,.36,.37,.38,.39,.41,.43,contact,.65,.68,.72,.76,.79,.81,.84,.87,.9,.35]){
    game.draw(stumped,time)
    const [left,right]=feet()
    if(time<=.36||time>=.8)near(left,guard[0])
    if(time<=.295||time>=.885)near(right,guard[1])
    if(time>=.39&&time<=.76)near(right,advanced[1])
    if(time>=.45&&time<=.675)near(left,advanced[0])
    assert.ok(V.Distance(left,right)>.21)
    for(const {hip,knee,ankle} of actor.joints){
      for(const end of [hip,ankle])assert.ok(Math.abs(V.Distance(end,knee)-.436)<.001)
    }
  }
})
