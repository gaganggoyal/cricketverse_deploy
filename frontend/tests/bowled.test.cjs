const {test}=require('node:test')
const assert=require('node:assert/strict')
const {advance,current,showcase}=require('../src/game/engine')
const {decisionTime,deliveryTrace,finish,secondsAt,trajectory}=require('../src/game/flight')
const {brokenWicket,ricochet}=require('../src/game/bowled')

const delivery=current(advance(showcase('win'),'innings')).events[3]

test('the field trace includes the wood contact and follows the ricochet even during the hold',()=>{
  const impact=decisionTime(delivery)
  assert.equal(delivery.wicket_type,'Bowled')
  assert.ok(Math.abs(impact-.48394)<1e-9)
  const point=trajectory(delivery,impact)
  assert.ok(Math.abs(point[2]+.039+.0175-10.06)<1e-9)
  assert.ok(trajectory(delivery,impact-.001)[2]<point[2])
  assert.ok(trajectory(delivery,impact+.001)[2]<point[2])
  for(const end of [.49,.58,.73,finish,.89,1]){
    const trace=deliveryTrace(delivery,end)
    assert.ok(trace.some(p=>p.every((v,i)=>Math.abs(point[i]-v)<1e-8)))
    assert.deepEqual(trace.at(-1),trajectory(delivery,end))
    assert.deepEqual(trace.at(-1),ricochet(146,secondsAt(delivery,end)-secondsAt(delivery,impact)))
  }
})

test('a spinner tips the stump, pace uproots it and the parts clear both grass and surviving stumps',()=>{
  assert.ok(ricochet(146,.24)[0]>ricochet(82,.24)[0])
  for(const speed of [70,82,119,120,146,160]){
    let lastX=0
    for(let frame=0;frame<=500;frame++){
      const dt=frame/240
      const [x,y,z]=ricochet(speed,dt)
      assert.ok(x>=lastX&&y>=.039-1e-8&&z<10.06-.0175)
      assert.ok(Math.hypot(x-.107,10.06-z)>.039+.018)
      lastX=x
      const {stump,bails}=brokenWicket(speed,dt)
      assert.ok(stump.y-.355*Math.abs(Math.cos(stump.angle))-.0175*Math.abs(Math.sin(stump.angle))>=.015-1e-8)
      for(const bail of bails){
        assert.ok(bail.y-.056*Math.abs(Math.sin(bail.angle))-.014*Math.abs(Math.cos(bail.angle))>=.02-1e-8)
      }
    }
    assert.ok(lastX>3)
    assert.deepEqual(ricochet(speed,2.2),ricochet(speed,5))
    assert.deepEqual(brokenWicket(speed,1),brokenWicket(speed,5))
    assert.equal(brokenWicket(speed,1).stump.angle,(speed>=120?1.5:.5)*Math.PI)
  }
})
