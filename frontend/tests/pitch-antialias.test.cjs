const test=require('node:test')
const assert=require('node:assert/strict')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')

test('every picture mode requests smooth field markings on WebGL 2 and fallback contexts',t=>{
  if(!global.navigator){
    global.navigator={userAgent:'test'}
    t.after(()=>{delete global.navigator})
  }
  for(const quality of ['Auto','Compact','Full']){
    const requests=[]
    const canvas=new EventTarget()
    canvas.getContext=(type,options)=>{
      requests.push({type,antialias:options.antialias})
      return null // Force Babylon to attempt its fallback contexts too.
    }
    assert.throws(()=>new CricketEngine(canvas,'#004BA0','#FFCB05',true,undefined,false,quality),/WebGL not supported/)
    assert.ok(requests.some(r=>r.type==='webgl2')&&requests.some(r=>r.type==='webgl'))
    for(const {type,antialias} of requests)assert.equal(antialias,true,quality+' '+type)
  }
})
