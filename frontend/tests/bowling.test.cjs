const test=require('node:test')
const assert=require('node:assert/strict')
const {Vector3:V,Quaternion}=require('@babylonjs/core/Maths/math.vector')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {runningPose}=require('../src/components/match/athlete')
const {bowlingPose}=require('../src/components/match/bowling')
const {advance,current,showcase}=require('../src/game/engine')
const {actionTimes,playback,release}=require('../src/game/flight')

const [opening,pace]=current(advance(showcase('win'),'innings')).events
const spin={...pace,spin:true,speed_kmh:86}
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b)

test('pace and spin keep arm lengths, shoulder spacing and continuous wrists through the delivery',()=>{
  for(const event of [opening,pace,spin]){
    const {approach,total}=actionTimes(event)
    let previous
    for(let tick=-120;tick<=96;tick++){
      const seconds=tick/120
      const t=playback(event,(approach+seconds)/total)
      const gait=runningPose(10.6+seconds*(event.spin?2.75:5.9))
      const action=bowlingPose(event,t,gait,1,0)
      const q=Quaternion.FromEulerAngles(action.lean,action.yaw,action.roll)
      const hands=[-1,1].map((side,j)=>{
        const shoulder=new V(.192*side,.454,0).applyRotationQuaternionInPlace(q).add(new V(0,.99,0))
        const {bend,grip,axis}=action.arm(j,shoulder)
        near(V.Distance(shoulder,bend),.34)
        near(V.Distance(bend,grip),.36)
        near(axis.length(),1)
        near(V.Dot(axis,grip.subtract(bend)),0)
        if(previous){
          assert.ok(V.Dot(previous[j].axis,axis)>.94,'wrist flip at '+seconds)
          assert.ok(V.Distance(previous[j].grip,grip)<.22,'hand jump at '+seconds)
        }
        return {shoulder,grip,axis}
      })
      const span=V.Distance(hands[0].shoulder,hands[1].shoulder)
      assert.ok(span>.35&&span<.46)
      assert.ok(V.Distance(hands[0].grip,hands[1].grip)>.13)
      previous=hands
    }
  }
})

test('the leading arm pulls down and the bowling hand carries the ball through release on a rewind',t=>{
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  for(const event of [opening,pace,spin]){
    const {approach,total}=actionTimes(event)
    const draw=seconds=>{
      tv.draw(event,seconds===0?release:playback(event,(approach+seconds)/total))
      const [left,right]=tv.bowler.joints
      const position=tv.bowler.handsOnBall[1].getAbsolutePosition()
      if(seconds<=0)near(V.Distance(position,tv.ball.position),0)
      if(seconds>=-.06&&seconds<=.04)near(V.Distance(right.shoulder,right.grip),.7)
      return [left.grip.asArray(),right.grip.asArray()]
    }
    const gather=draw(-.19)
    assert.ok(gather[0][1]>1.95&&gather[1][1]<1.1)
    const rising=draw(-.06)
    assert.ok(rising[1][2]<0)
    const delivered=draw(0)
    assert.ok(delivered[0][1]<1.2)
    assert.ok(draw(.04)[1][2]>delivered[1][2])
    assert.ok(draw(.21)[1][0]<-.2)
    assert.deepEqual(draw(-.19),gather)
    assert.deepEqual(draw(0),delivered)
  }
})

test('individual gathers converge at release while pace and spin variations turn the wrist independently',()=>{
  const gait=runningPose(10.6)
  const pose=(e,s)=>{
    const {approach,total}=actionTimes(e)
    return bowlingPose(e,playback(e,(approach+s)/total),gait,1,0)
  }
  const bowlers=Array.from({length:40},(_,i)=>({...pace,bowler:'Bowler '+i}))
  const gathers=bowlers.map(e=>pose(e,-.2).yaw)
  assert.ok(Math.max(...gathers)-Math.min(...gathers)>.3)
  for(const e of bowlers)near(pose(e,0).yaw,pose(pace,0).yaw)
  for(const [event,base,left,right] of [[spin,'Arm ball','Slider','Leg break'],[pace,'Seam up','Outswing','Change-up']]){
    const hand=(delivery_type,s)=>pose({...event,delivery_type},s).arm(1,new V(.17,1.49,.06))
    const straight=hand(base,.025),a=hand(left,.025),b=hand(right,.025)
    near(V.Distance(a.grip,straight.grip),0)
    near(V.Distance(b.grip,straight.grip),0)
    assert.ok(V.Dot(a.axis,straight.axis)<.96)
    assert.ok(V.Dot(b.axis,straight.axis)<.9)
    assert.ok(V.Dot(a.axis,b.axis)<.72)
    // A spinner takes 26% longer to complete the arm action.
    for(const s of [-.23,.26])near(V.Distance(hand(left,s).axis,hand(right,s).axis),0)
  }
})

test('both runners brake, plant and turn on doubles and triples, including on rewind',t=>{
  const {betweenWickets}=require('../src/components/match/running')
  const {contact,finish}=require('../src/game/flight')
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  for(const runs of [2,3]){
    const event={...pace,outcome:String(runs),runs,cue:undefined}
    for(let end=1;end<runs;end++){
      const at=offset=>{
        const sprint=(end+offset)/runs
        tv.draw(event,contact+(.095+sprint/1.12)*(finish-contact))
        return [tv.batsman,tv.partner].map(r=>{
          const shoe=r.feet[1]
          shoe.computeWorldMatrix(true)
          return shoe.getAbsolutePosition().clone()
        })
      }
      const centre=at(0)
      near(betweenWickets(end/runs,runs).speed,0)
      near(betweenWickets(end/runs,runs).distance,end)
      for(const offset of [-.029,-.015,.015,.029,0]){
        at(offset).forEach((p,j)=>{
          const slip=V.Distance(centre[j],p)
          assert.ok(slip<.002,'shoe slid '+slip+' m at '+end+' for runner '+j)
        })
      }
    }
  }
})
