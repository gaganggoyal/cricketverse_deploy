const test=require('node:test')
const assert=require('node:assert/strict')
const { NullEngine }=require('@babylonjs/core/Engines/nullEngine')
const { Scene }=require('@babylonjs/core/scene')
const { advance, current, showcase }=require('../src/game/engine')
const { contact, decisionTime, secondsAt, playback }=require('../src/game/flight')
const { stands }=require('../src/components/match/stands')

const over=ending=>current(advance(showcase(ending),'innings')).events
const [,four,,,,six]=over('win')
const caught=over('catch').at(-1)
const saved=over('saved').at(-1)
const reaction=(event,seconds)=>playback(event,(secondsAt(event,decisionTime(event))+seconds)/secondsAt(event,1))
const transforms=mesh=>mesh._thinInstanceDataStorage.matrixData
const colours=mesh=>mesh.getVertexBuffer('instanceColor').getData()

function setup(t,compact){
  const engine=new NullEngine()
  const scene=new Scene(engine)
  t.after(()=>engine.dispose())
  const draw=stands(scene,'#0000ff','#ff0000',compact)
  draw(undefined,0)
  return {draw,part:name=>scene.getMeshByName('fans-'+name)}
}

// The two wrist positions of the same supporter should bracket the sign,
// including while it is tilted halfway between their lap and the air.
function grips(arms,cards) {
  let seat=0
  for(let i=0;i<cards.length;i+=16){
    const up=cards[i+5],back=-cards[i+9]
    assert.ok(Math.abs(up*up+back*back-1)<1e-6,'sign must keep its full height')
    const miss=(j,side)=>Math.hypot(...[0,1,2].map(axis=>
      arms[j+12+axis]+arms[j+4+axis]-cards[i+12+axis]-side*.249*cards[i+axis]))
    while(seat<arms.length&&miss(seat,-1)>.0001)seat+=32
    assert.ok(seat<arms.length && miss(seat+16,1)<.0001,'sign should sit between both hands')
    seat+=32
  }
}

for(const [mode,compact,count] of [['compact',true,1296],['full',false,3312]]){
  test(mode+' flags loop through the opening shot and stay in the back row supporters’ hands',t=>{
    const {draw,part}=setup(t,compact)
    const flags=part('flag'),arms=transforms(part('arms')),poles=transforms(flags)
    const resting=poles.slice(),tints=colours(flags)
    assert.ok(flags.thinInstanceCount>=10&&flags.thinInstanceCount<60)
    assert.equal(tints.length,flags.thinInstanceCount*4)
    assert.ok(tints.some((v,i)=>i%4===0&&v===1))
    assert.ok(tints.some((v,i)=>i%4===2&&v===1))
    assert.ok(flags.getTotalVertices()<32)
    const check=()=>{
      let seat=(count-(compact?432:552))*32+16
      for(let i=0;i<poles.length;i+=16){
        const miss=()=>Math.hypot(...[0,1,2].map(axis=>
          arms[seat+12+axis]+arms[seat+4+axis]-poles[i+12+axis]))
        while(seat<arms.length&&miss()>.0001)seat+=32
        assert.ok(seat<arms.length,'back-row right hand grips the flag')
        seat+=64 // leave at least one seat between flags
        assert.ok(Math.abs(Math.hypot(...poles.subarray(i+4,i+7))-1)<1e-6)
      }
    }
    let uploads=0
    const upload=flags.thinInstanceBufferUpdated.bind(flags)
    flags.thinInstanceBufferUpdated=kind=>{uploads++;upload(kind)}
    draw(undefined,.25)
    check()
    assert.notDeepEqual(poles,resting)
    draw(undefined,.251)
    assert.equal(uploads,1,'camera frames share a lower-rate crowd sample')
    draw(undefined,1)
    assert.deepEqual(poles,resting)
    draw(six,1)
    check()
    const lifted=poles.slice()
    draw(caught,1)
    check()
    assert.notDeepEqual(poles,lifted)
    draw(six,1)
    assert.equal(transforms(flags),poles)
    assert.deepEqual(poles,lifted)
  })

  test(mode+' terraces keep face details visible and separate instance colours from vertex shading',t=>{
    const {part}=setup(t,compact)
    const terrace=part(mode)
    assert.ok(terrace.getVerticesData('normal')[1]>.99,'top faces up')
    assert.ok(terrace.getVerticesData('normal').at(-1)<-.95,'risers face inward')
    let triangles=0
    for(const name of ['head','arms','jersey','hair','shoes','thighs']){
      const mesh=part(name)
      const instances=name==='arms'?count*2:count
      assert.equal(mesh.thinInstanceCount,instances)
      triangles+=mesh.getTotalIndices()/3*instances
      assert.equal(mesh.getVerticesData('color').length,mesh.getTotalVertices()*4)
      assert.equal(colours(mesh).length,instances*4)
      assert.ok(colours(mesh).every((n,i)=>i%4===3?n===1:n>=0&&n<=1))
    }
    assert.ok(triangles<=count*175,'shared crowd geometry stays within the per-seat triangle budget')
    const hair=transforms(part('hair')),head=transforms(part('head'))
    let caps=0
    for(let i=0;i<head.length;i+=16){
      if(Math.hypot(hair[i+8],hair[i+10])<1.5)continue
      caps++
      assert.ok(hair[i+13]-.011*hair[i+5]>head[i+13]+.032,'cap should clear the eyes')
    }
    assert.ok(caps>count*.15)
  })

  test(mode+' spectators pivot at fixed knees with the toes and heels on the lower step',t=>{
    const {draw,part}=setup(t,compact)
    const shoes=part('shoes'),legs=transforms(shoes),planted=legs.slice()
    const thighs=transforms(part('thighs')),hips=transforms(part('jersey'))
    const points=shoes.getVerticesData('position')
    const knee=Math.max(...points.filter((_,i)=>i%3===1))
    const toe=Math.min(...points.filter((_,i)=>i%3===2))
    const heel=Math.max(...points.filter((_,i)=>i%3===2))
    const radius=(m,j)=>Math.hypot(m[j+12],m[j+14])
    const seats=compact?432:552
    for(let j=0;j<legs.length;j+=16){
      const row=Math.floor(j/16/seats),r=70.30+row*.68
      assert.ok(Math.abs(legs[j+13]-(1.10+row*.49))<1e-6)
      assert.ok(radius(legs,j)+toe>r-(row?1.02:.71),'toe inside lower tread')
      assert.ok(radius(legs,j)+heel<(r-.34)*Math.cos(Math.PI/96),'heel clear of faceted riser')
      if(row>0){
        for(const offset of [0,row%2?1:-1]){
          const k=16*((row-1)*seats+(j/16+seats+offset)%seats)
          const clearance=Math.abs(legs[j+12]*hips[k+14]-legs[j+14]*hips[k+12])/radius(hips,k)
          assert.ok(clearance>.35,'shoe sits between the two people on the next tread')
        }
      }
      for(let axis=0;axis<3;axis++)
        assert.ok(Math.abs(legs[j+12+axis]+knee*legs[j+4+axis]-thighs[j+12+axis])<1e-5)
    }
    let updates=0
    shoes.thinInstanceBufferUpdated=()=>{updates++}
    for(const [event,pose] of [[six,.65],[six,reaction(six,.5)],[six,1],[caught,1],[six,0]]){
      draw(event,pose)
      assert.deepEqual(legs,planted)
      for(let j=0;j<legs.length;j+=16){
        const length=Math.hypot(thighs[j+4],thighs[j+5],thighs[j+6])
        assert.ok(Math.abs(length-.475)<1e-6,'fixed thigh length')
        for(let axis=0;axis<3;axis++)
          assert.ok(Math.abs(thighs[j+12+axis]+thighs[j+4+axis]-hips[j+12+axis])<1e-5)
      }
    }
    assert.equal(updates,0,'shins and shoes need one static upload only')
  })

  test(mode+' idle motion leaves the decision clock alone and seeking restores the exact pose',t=>{
    const {draw,part}=setup(t,compact)
    const arms=transforms(part('arms')),heads=transforms(part('head'))
    const opening=arms.slice()
    draw(undefined,0,.4)
    assert.notDeepEqual(arms,opening)
    const at=decisionTime(six)
    draw(six,at)
    const held=arms.slice(),faces=heads.slice()
    draw(six,at,3)
    assert.notDeepEqual(arms,held)
    assert.notDeepEqual(heads,faces)
    assert.equal(part('six').isEnabled(),false,'idle cannot bring up a sign before the ball crosses')
    draw(six,at)
    assert.deepEqual(arms,held)
    assert.deepEqual(heads,faces)
    draw(undefined,0)
    assert.deepEqual(arms,opening)
  })

  test(mode+' crowd delays boundary signs until the rope, keeps both hands on them and rewinds cleanly',t=>{
    const {draw,part}=setup(t,compact)
    const arms=transforms(part('arms'))
    for(const [e,name,other] of [[six,'six','four'],[four,'four','six']]){
      const card=part(name)
      assert.ok(card.getVerticesData('normal').every((n,i)=>i%3!==2||n<-.99),'digit faces pitch')
      draw(e,decisionTime(e))
      assert.ok(!card.isEnabled()&&!part(other).isEnabled())
      const mid=reaction(e,.46)
      draw(e,mid)
      assert.ok(card.isEnabled()&&!part(other).isEnabled())
      assert.ok(card.thinInstanceCount>count*.04)
      const signs=transforms(card)
      assert.ok(signs.some((v,i)=>i%16===5&&v>.05&&v<.95),'supporters lift at different times')
      grips(arms,signs)
      const snapshot=signs.slice(),pose=arms.slice()
      draw(e,1)
      grips(arms,signs)
      assert.ok(signs.every((v,i)=>i%16!==5||v===1))
      draw(caught,1)
      assert.ok(!card.isEnabled()&&!part(other).isEnabled())
      draw(e,mid)
      assert.deepEqual(signs,snapshot)
      assert.deepEqual(arms,pose)
    }
  })

  test(mode+' supporters for opposite teams rise for the six or the successful defence',t=>{
    const {draw,part}=setup(t,compact)
    const shirts=colours(part('jersey'))
    const heads=transforms(part('head'))
    draw(six,1)
    const win=heads.slice()
    for(const e of [caught,saved]){
      draw(e,1)
      assert.ok(!part('four').isEnabled()&&!part('six').isEnabled())
      let batting=0,bowling=0
      for(let i=0;i<count;i++){
        const j=i*16+13,delta=win[j]-heads[j]
        if(shirts[i*4+2]===1){batting++;assert.ok(delta>.1)}
        if(shirts[i*4]===1){bowling++;assert.ok(delta<-.1)}
      }
      assert.ok(batting>count*.2&&bowling>count*.2)
    }
  })

  test(mode+' fans lean with the same beat and rise in anticipation before a six is decided',t=>{
    const {draw,part}=setup(t,compact)
    const shirts=transforms(part('jersey'))
    // Compare the same seat and clock on a ground shot and a lofted one,
    // after all rows have noticed the ball but before either hits the rope.
    const ground={...six,outcome:'4',runs:4}
    const atFlight=e=>playback(e,(secondsAt(e,contact)+1.25)/secondsAt(e,1))
    draw(ground,atFlight(ground))
    const seated=shirts.slice()
    draw(six,atFlight(six))
    const airborne=shirts.slice()
    for(let j=0;j<shirts.length;j+=16){
      assert.ok(Math.abs(airborne[j+13]-seated[j+13]-.126)<1e-6)
      assert.ok(Math.hypot(airborne[j+12],airborne[j+14])<Math.hypot(seated[j+12],seated[j+14]))
      for(let i=0;i<12;i++)assert.equal(airborne[j+i],seated[j+i],'same sway')
    }
    draw(six,1)
    assert.ok(shirts.some((value,i)=>i%16===4&&value!==airborne[i]),'supporters sway as they cheer')
    draw(six,atFlight(six))
    assert.deepEqual(shirts,airborne)
  })

  test(mode+' spectators follow the lofted ball and the section near the shot reacts first',t=>{
    const {draw,part}=setup(t,compact)
    const heads=transforms(part('head'))
    const shirts=colours(part('jersey'))
    draw(six,.42)
    const before=heads.slice()
    draw(six,.67)
    // Faces look along local -Z. Its world Y should be positive at the apex.
    assert.ok(heads.every((n,i)=>i%16!==9||n<-.08))
    assert.ok(!part('six').isEnabled())
    const apex=heads.slice()
    draw(six,reaction(six,.5))
    const {x,z}=six.landing
    const near=[],far=[]
    for(let j=0;j<heads.length;j+=16){
      if(shirts[j/4+2]!==1)continue
      const alignment=(heads[j+12]*x-heads[j+14]*z)/(Math.hypot(x,z)*Math.hypot(heads[j+12],heads[j+14]))
      const rise=heads[j+13]-before[j+13]
      if(alignment>.8)near.push(rise)
      if(alignment<-.8)far.push(rise)
    }
    const average=values=>values.reduce((sum,v)=>sum+v,0)/values.length
    assert.ok(average(near)>average(far)+.08)
    draw(six,.67)
    assert.deepEqual(heads,apex)
    assert.ok(!part('six').isEnabled())
  })
}
