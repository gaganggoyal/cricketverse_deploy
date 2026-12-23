const test=require('node:test')
const assert=require('node:assert/strict')
const {RenderDensity}=require('../src/components/match/renderDensity')
const {FrameMeter}=require('../src/components/arena/Picture')

test('Auto adapts on sustained slow playback and requires longer to restore sharpness',()=>{
  const density=new RenderDensity('Auto')
  const ratio=()=>density.ratio(3,900,500)
  const sample=(count,elapsed)=>{
    let changed=0
    for(let i=0;i<count;i++)if(density.sample(elapsed))changed++
    return changed
  }
  assert.equal(ratio(),1.6)
  assert.equal(sample(40,1000),0)
  assert.equal(sample(20,50),0)
  assert.equal(sample(30,1000/30),0)
  assert.equal(sample(39,50),0)
  assert.equal(sample(1,50),1)
  assert.ok(ratio()<1.6)
  assert.equal(sample(250,16),0)
  assert.equal(sample(150,16),1)
  assert.equal(ratio(),1.6)
  sample(400,50)
  assert.ok(ratio()>=.8)
  assert.equal(density.ratio(1,800,600),.8)
})

test('Auto caps pixels on a large display while manual modes retain the selected density',()=>{
  assert.equal(new RenderDensity('Auto').ratio(2,3840,2160),.5)
  for(const [quality,ratio] of [['Full',2],['Compact',1]]){
    const density=new RenderDensity(quality)
    for(let i=0;i<300;i++)assert.equal(density.sample(66),false)
    assert.equal(density.ratio(3,3840,2160),ratio)
  }
})

test('only continuous active intervals feed the quality controller',()=>{
  const meter=new FrameMeter(),a={},b={}
  meter.setup('3D')
  assert.equal(meter.draw(a,10,960,540),0)
  assert.equal(meter.draw(a,27,960,540),17)
  assert.equal(meter.draw(b,227,960,540),0)
  meter.pause()
  assert.equal(meter.draw(b,551,960,540),0)
  assert.equal(meter.draw(b,610,540,960),0)
})
