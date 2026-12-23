const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {VertexData}=require('@babylonjs/core/Meshes/mesh.vertexData')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {advance,current,showcase}=require('../src/game/engine')
const {contact,release}=require('../src/game/flight')

function stadium(quality){
  global.window={devicePixelRatio:2,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:600,renderHeight:338,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(){},measureText(){return {width:150}}
  })})
  return new CricketEngine({},'#004BA0','#FFCB05',true,engine,false,quality)
}

function snapshot(mesh){
  return {
    positions:mesh.getVerticesData('position').slice(),
    normals:mesh.getVerticesData('normal').slice(),
    uvs:mesh.getVerticesData('uv').slice(),
    indices:Array.from(mesh.getIndices()),
  }
}
const point=(p,i)=>[p[i],p[i+1],p[i+2]].join(',')

function verifyNormals({positions:p,normals:n,indices}){
  const reference=new Float32Array(p.length)
  VertexData.ComputeNormals(p,indices,reference)
  // The UV islands duplicate the same vertex, then share the seam light
  // after normal generation. Compare the unmerged normals everywhere else.
  const uses=new Map()
  for(let i=0;i<p.length;i+=3){
    const key=point(p,i)
    uses.set(key,(uses.get(key)??0)+1)
  }
  let checked=0
  for(let i=0;i<p.length;i+=3){
    assert.ok(Math.abs(Math.hypot(n[i],n[i+1],n[i+2])-1)<1e-5)
    if(uses.get(point(p,i))!==1)continue
    for(let j=i;j<i+3;j++)assert.ok(Math.abs(n[j]-reference[j])<1e-6)
    checked++
  }
  assert.ok(checked>.8*p.length/3)
}

test('phone Auto and Compact preserve Full kit dimensions, UV joins and normal direction through a rewind',()=>{
  const [dot]=current(advance(showcase('win'),'innings')).events
  const saved={}
  for(const quality of ['Compact','Full','Auto']){
    const tv=stadium(quality)
    try {
      tv.draw(dot,release,'player')
      const shirt=tv.bowler.uniform.mesh
      const start=saved[quality]=snapshot(shirt)
      verifyNormals(start)
      tv.draw(dot,contact,'player')
      assert.notDeepEqual(shirt.getVerticesData('position'),start.positions)
      verifyNormals(snapshot(tv.batsman.uniform.mesh))
      tv.draw(dot,release,'player')
      assert.deepEqual(snapshot(shirt),start)
    } finally { tv.dispose() }
  }
  const {Compact,Full,Auto}=saved
  assert.deepEqual(Auto,Compact)
  assert.ok(Compact.indices.length<Full.indices.length*.85)
  assert.ok(Compact.positions.length<Full.positions.length*.85)
  // Removing intermediate samples around the arms must leave each retained
  // point in the same position, with the original texture coordinates.
  function vertices({positions:p,uvs}){
    return Array.from({length:p.length/3},(_,i)=>point(p,3*i)+','+uvs[2*i]+','+uvs[2*i+1])
  }
  const full=new Set(vertices(Full))
  for(const v of vertices(Compact))assert.ok(full.has(v))
})
