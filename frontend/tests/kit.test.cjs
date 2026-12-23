const test=require('node:test')
const assert=require('node:assert/strict')
const {NullEngine}=require('@babylonjs/core/Engines/nullEngine')
const {Scene}=require('@babylonjs/core/scene')
const {Vector3:V,Matrix}=require('@babylonjs/core/Maths/math.vector')
const {Viewport}=require('@babylonjs/core/Maths/math.viewport')
const {sculpt,shortHair}=require('../src/components/match/athlete')
const {matchPortrait,portraitId,playerNeck,blinkAt}=require('../src/components/match/portrait')
const {CricketEngine}=require('../src/components/match/MatchEngine3D')
const {advance,current,showcase}=require('../src/game/engine')
const {contact}=require('../src/game/flight')
const {uniformWeights}=require('../src/components/match/uniform')
const base=require('../src/data/face.json')
const fs=require('node:fs')
const path=require('node:path')

function inspect(mesh){
  const p=mesh.getVerticesData('position'),c=mesh.getVerticesData('color'),n=mesh.getVerticesData('normal')
  assert.equal(c.length,mesh.getTotalVertices()*4)
  assert.equal(n.length,p.length)
  assert.ok(p.every(Number.isFinite)&&n.every(Number.isFinite))
  assert.ok(c.every((v,i)=>i%4===3?v===1:v>=0&&v<=1.5))
  assert.ok(mesh.getIndices().every(i=>i>=0&&i<p.length/3))
  const samples=Array.from({length:p.length/3},(_,i)=>({
    x:Math.abs(p[i*3]),y:p[i*3+1],z:p[i*3+2],nz:n[i*3+2],
    r:c[i*4],g:c[i*4+1],b:c[i*4+2]
  }))
  return samples
}
function checkUVs(mesh){
  const uv=mesh.getVerticesData('uv')
  assert.equal(uv.length,mesh.getTotalVertices()*2)
  assert.ok(uv.every(value=>value>=0&&value<=1))
}
function stadium(t){
  const printed=[]
  global.window={devicePixelRatio:1,addEventListener(){},removeEventListener(){}}
  global.ResizeObserver=class {observe(){} disconnect(){}}
  const engine=new NullEngine({renderWidth:960,renderHeight:540,textureSize:2048})
  engine.createCanvas=(width,height)=>({width,height,getContext:()=>({
    clearRect(){},fillRect(){},fillText(text){printed.push(text)},measureText(){return {width:150}}
  })})
  const tv=new CricketEngine({},'#004BA0','#FFCB05',true,engine)
  t.after(()=>tv.dispose())
  return {tv,printed}
}

test('the close-up fielder wears one fitted cap through pickup, windup and return',t=>{
  const {tv}=stadium(t)
  const e=current(advance(showcase('saved'),'innings')).events[4]
  const {node,portrait}=tv.runner
  const cap=node.getChildMeshes().find(m=>m.name==='fielding cap')
  assert.equal(cap.parent,portrait.mesh.parent)
  const crown=inspect(cap)
  assert.ok(crown.some(p=>p.y>.17))
  assert.ok(crown.some(p=>p.z>.22 && p.y>.046))
  assert.equal(tv.scene.meshes.filter(m=>m.name==='fielding cap').length,1)
  for(const time of [.88,.896,.907,.93,.88]){
    tv.draw(e,time,'player',true)
    assert.ok(cap.isEnabled())
    assert.ok(V.Distance(cap.getAbsolutePosition(),portrait.mesh.getAbsolutePosition())<1e-6)
  }
})
test('the fitted kit bends through contact, rewinds and keeps player identity on a change of ends',t=>{
  const {tv,printed}=stadium(t)
  const [dot]=current(advance(showcase('win'),'innings')).events
  function find(rig,name){
    const matches=rig.node.getChildMeshes().filter(m=>m.name===name)
    assert.equal(matches.length,1,name)
    return matches[0]
  }
  const face=rig=>find(rig,'head').material.diffuseTexture.name
  tv.draw(dot,.04)
  const nameA=face(tv.batsman),nameB=face(tv.partner)
  assert.notEqual(nameA,nameB)
  assert.equal(nameA,'/arena/portrait-'+portraitId(dot.batter)+'.webp')
  assert.notEqual(face(tv.bowler),nameA)
  assert.notEqual(face(tv.keeper),nameA)
  const kit=find(tv.batsman,'player uniform')
  const knit=inspect(find(tv.batsman,'rib collar'))
  assert.ok(knit.some(v=>v.r===0&&v.b>v.g)&&knit.some(v=>v.r===1&&v.g>v.b))
  checkUVs(kit)
  assert.equal(kit.material.diffuseTexture.name,'uniform print')
  assert.ok(printed.includes('SETHI')&&printed.includes('46'))
  const guard=kit.getVerticesData('position').slice()
  tv.draw(dot,contact)
  inspect(kit)
  assert.ok(kit.getVerticesData('position').some((v,i)=>Math.abs(v-guard[i])>.12))
  for(const {hip,knee,ankle} of tv.batsman.joints){
    for(const end of [hip,ankle])assert.ok(Math.abs(V.Distance(end,knee)-.436)<.005)
  }
  tv.draw({...dot,batter:dot.non_striker,non_striker:dot.batter},.04)
  assert.equal(face(tv.batsman),nameB)
  assert.equal(face(tv.partner),nameA)
  tv.draw({...dot,bowler:dot.batter},.04)
  assert.equal(face(tv.bowler),nameA)
  assert.equal(tv.bowler.node.getChildMeshes().filter(m=>m.name==='short hair').length,0)
  tv.draw(dot,.04)
  assert.equal(face(tv.batsman),nameA)
  assert.deepEqual(kit.getVerticesData('position'),guard)
})

test('reaction shots keep faces and the raised bat clear of the score strip and rewind the rig',t=>{
  const {tv}=stadium(t)
  const balls=current(advance(showcase('win'),'innings')).events
  const six=balls.at(-1)
  assert.equal(six.winningBoundary,true)
  const caught=current(advance(showcase('catch'),'innings')).events.at(-1)
  const viewport=new Viewport(0,0,1,1)
  const inShot=(p,label)=>{
    const {x,y,z}=V.Project(p,Matrix.Identity(),tv.scene.getTransformMatrix(),viewport)
    assert.ok(x>.06&&x<.94&&y>.04&&y<.8&&z>0&&z<1,label+' '+[x,y,z])
  }
  for(const e of [six,balls[1],balls[3],caught]){
    const actor=e.is_wicket?tv.bowler:tv.batsman
    tv.draw(e,.88,'player')
    const face=actor.portrait.mesh
    const state=()=>[...face.getVerticesData('position'),...actor.joints.flatMap(j=>j.grip.asArray())]
    const rest=state()
    for(let i=181;i<=200;i++){
      tv.draw(e,i/200,'player')
      const centre=face.getAbsolutePosition()
      for(const y of [.19,-.125])inShot(centre.add(new V(0,y,0)),e.cue+' face '+i)
      for(const {shoulder,bend,grip} of actor.joints){
        assert.ok(Math.abs(V.Distance(shoulder,bend)-(e.is_wicket?.34:.35))<1e-5)
        assert.ok(Math.abs(V.Distance(bend,grip)-(e.is_wicket?.36:.35))<1e-5)
      }
      if(!e.is_wicket){
        const {blade,joints}=actor
        const held=V.TransformCoordinates(new V(0,-.434,0),blade.getWorldMatrix())
        assert.ok(V.Distance(held,actor.handsOnBall[1].getAbsolutePosition())<1e-5)
        if(i>=192){
          const toe=V.TransformCoordinates(new V(0,.29,0),blade.getWorldMatrix())
          if(e===six){
            assert.ok(toe.y>centre.y+.3)
            inShot(toe,'raised bat '+i)
          }else assert.ok(toe.y<.3)
          assert.ok(V.Distance(joints[0].grip,joints[1].grip)>.45)
        }
      }
    }
    const end=state()
    if(e!==balls[1])assert.notDeepEqual(end.slice(0,-6),rest.slice(0,-6))
    tv.draw(e,.88,'player')
    assert.deepEqual(state(),rest)
    tv.draw(e,1,'player')
    assert.deepEqual(state(),end)
  }
})

test('all six close-up heads fit the helmet and rewind a blink without shifting the rest of the face',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine)
  for(let index=0;index<6;index++){
    const {mesh,blink}=matchPortrait(scene,index,true)
    const samples=inspect(mesh)
    checkUVs(mesh)
    assert.ok(mesh.getTotalIndices()/3<2500)
    const map=mesh.material.diffuseTexture.name
    const file=fs.readFileSync(path.join(__dirname,'../public',map))
    assert.equal(file.toString('ascii',8,12),'WEBP')
    assert.ok(file.length<48000)
    const full=matchPortrait(scene,index,true,'Full').mesh
    const hd=full.material.diffuseTexture.name
    assert.equal(hd,map.replace('.webp','-hd.webp'))
    const detail=fs.readFileSync(path.join(__dirname,'../public',hd))
    assert.equal(detail.toString('ascii',8,12),'WEBP')
    assert.ok(detail.length>file.length&&detail.length<125000)
    assert.equal(mesh.material.bumpTexture,null)
    const normal=full.material.bumpTexture
    assert.equal(normal.name,map.replace('.webp','-normal.webp'))
    const surface=fs.readFileSync(path.join(__dirname,'../public',normal.name))
    assert.ok(surface.length<125000)
    assert.equal(surface.toString('ascii',8,12),'WEBP')
    assert.equal(normal.gammaSpace,false)
    const tangents=full.getVerticesData('tangent'), n=full.getVerticesData('normal')
    assert.equal(tangents.length,full.getTotalVertices()*4)
    for(let j=0;j<tangents.length;j+=4){
      const tangent=V.FromArray(tangents,j)
      assert.ok(Math.abs(tangent.length()-1)<.01)
      assert.ok(Math.abs(V.Dot(tangent,V.FromArray(n,j*3/4)))<.015)
      assert.equal(Math.abs(tangents[j+3]),1)
    }
    assert.deepEqual(full.getVerticesData('position'),mesh.getVerticesData('position'))
    assert.ok(samples.every(p=>p.z<.154&&p.y>-.137))
    assert.ok(samples.filter(p=>p.y>.046).every(p=>
      Math.hypot(p.x/.106,(p.y-.046)/.11,(p.z-.018)/.128)<1.00001))
    const rest=Array.from(mesh.getVerticesData('position'))
    blink(1)
    const moved=Array.from(mesh.getVerticesData('position')).flatMap((p,i)=>
      Math.abs(p-rest[i])>1e-6?[i]:[])
    assert.ok(moved.length>10)
    assert.ok(moved.every(i=>i%3===1&&Math.abs(rest[i]-.014)<.018&&rest[i+1]>.096))
    for(const side of [-1,1])assert.ok(moved.some(i=>Math.sign(rest[i-1])===side))
    blink(0)
    assert.deepEqual(Array.from(mesh.getVerticesData('position')),rest)
  }
})
test('hair stays on the head and grows only on uncovered regions, with a lower cost compact mode',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine)
  for(let index=0;index<6;index++){
    const profile=quality=>matchPortrait(scene,index,false,quality).mesh
    const compact=profile('Compact')
    assert.equal(compact.getChildMeshes().length,0)
    assert.equal(compact.material.bumpTexture,null)
    const full=profile('Full'),auto=profile('Auto')
    const [hair]=full.getChildMeshes()
    assert.equal(hair.name,'hair')
    assert.equal(hair.parent,full)
    assert.ok(hair.getTotalVertices()<30000)
    assert.ok(auto.getChildMeshes()[0].getTotalVertices()<hair.getTotalVertices())
    const samples=inspect(hair)
    assert.ok(samples.some(v=>v.y>.1))
    assert.ok(samples.every(v=>v.x<.13&&v.y<.19&&v.y>-.15&&v.z<.17))
    const helmet=matchPortrait(scene,index,true,'Full').mesh
    assert.equal(full.material.bumpTexture,helmet.material.bumpTexture)
    const beard=helmet.getChildMeshes()
    assert.equal(beard.length,index===0||index===4?1:0)
    if(beard.length)assert.ok(inspect(beard[0]).every(v=>v.y<.015))
    assert.ok(blinkAt(.072+.041*(index%4),index)>.999)
    assert.equal(blinkAt(.295,index),0)
    full.dispose()
    assert.ok(hair.isDisposed())
  }
  const neck=inspect(playerNeck(scene))
  assert.ok(neck.some(p=>p.z>.07&&p.nz>.9))
  assert.ok(neck.every(p=>p.x<.07&&p.z<.09))
})
test('the sleeve, elbow and tapered wrist move with both arms and export normalised skin weights',t=>{
  const {tv}=stadium(t)
  const event=current(advance(showcase('win'),'innings')).events.at(-1)
  const weights=uniformWeights()
  for(const v of weights){
    assert.ok(v.joints.every(j=>Number.isInteger(j)&&j>=0&&j<10))
    assert.ok(v.weights.every(w=>w>=0&&w<=1))
    assert.ok(Math.abs(v.weights.reduce((a,b)=>a+b,0)-1)<1e-6)
  }
  for(const t of [.04,.295,contact,.52]){
    tv.draw(event,t)
    for(const player of [tv.batsman,tv.bowler]){
      const {mesh,frames}=player.uniform
      const p=mesh.getVerticesData('position')
      assert.equal(weights.length,mesh.getTotalVertices())
      for(const bone of [2,6]){
        const {a,axis}=frames[bone+1]
        const unit=axis.normalizeToNew()
        const rings=[[],[]]
        weights.forEach((w,i)=>{
          if(w.joints[1]!==bone+1||w.weights[1]!==1)return
          const v=V.FromArray(p,3*i).subtract(a)
          const along=V.Dot(v,unit)
          const r=v.subtract(unit.scale(along)).length()
          const f=along/axis.length()
          if(Math.abs(f-.21)<.002)rings[0].push(r)
          if(Math.abs(f-.79)<.002)rings[1].push(r)
        })
        assert.ok(rings.every(r=>r.length>=12))
        assert.ok(Math.min(...rings[0])>Math.max(...rings[1]))
      }
    }
  }
})
test('the arms clear the head during the backlift, impact and follow-through on every pilot ball',t=>{
  const {tv}=stadium(t)
  for(const e of current(advance(showcase('win'),'innings')).events){
    for(let i=36;i<=62;i++){
      tv.draw(e,i/100)
      const rig=tv.batsman
      const head=rig.node.getChildMeshes().find(m=>m.name==='head')
      const centre=V.TransformCoordinates(head.getAbsolutePosition(),rig.node.computeWorldMatrix(true).clone().invert())
      for(const {shoulder,bend,grip} of rig.joints){
        for(const [a,b] of [[shoulder,bend],[bend,grip]]){
          const axis=b.subtract(a)
          const u=Math.max(0,Math.min(1,V.Dot(centre.subtract(a),axis)/axis.lengthSquared()))
          assert.ok(V.Distance(centre,a.add(axis.scale(u)))>.16,e.cue+' at '+i)
          assert.ok(axis.length()<.36,e.cue+' arm length at '+i)
        }
      }
    }
  }
})
test('fictional player heads vary in shape and retain skin, eye socket and hair detail',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine)
  const widths=new Set(),maps=new Set()
  for(const women of [false,true])for(let i=0;i<5;i++){
    const mesh=sculpt(scene,i,women)
    const head=inspect(mesh)
    checkUVs(mesh)
    maps.add(mesh.material.diffuseTexture.name)
    // Lip colour comes from the skin map. Avoid adding red a second time.
    const lip=head.filter((v,j)=>v.z>.13&&v.x<.015&&Math.abs(base.positions[j*3+1]+51)<4)
    assert.ok(lip.length>0&&lip.every(v=>v.r<v.g&&v.g<v.b))
    assert.equal(head.length>base.positions.length/3,!women&&i!==2)
    assert.ok(head.some(v=>v.y>.095&&v.g<.23))
    assert.ok(head.some(v=>v.z>.115&&v.x>.022&&v.x<.045&&v.y>.01&&v.y<.025&&v.r<.8))
    widths.add(Math.max(...head.filter(v=>v.y<-.08).map(v=>v.x)))
  }
  assert.ok(widths.size>=8)
  assert.equal(maps.size,6)
  const hair=shortHair(scene,1)
  checkUVs(hair)
  assert.ok(hair.material.diffuseTexture.hasAlpha)
  maps.add(hair.material.diffuseTexture.name)
  for(const name of maps){
    const file=fs.readFileSync(path.join(__dirname,'../public',name))
    assert.equal(file.toString('ascii',8,12),'WEBP')
  }
})

test('opening lineup and player proportions survive a change of ends before the first ball',t=>{
  const {tv,printed}=stadium(t)
  const cast={striker:'Ari Sethi',partner:'Joel Reed',bowler:'Luca Fox',keeper:'Sid Rai'}
  tv.lineup(cast)
  tv.draw()
  const shape=rig=>rig.portrait.mesh.parent.scaling.asArray()
  const shirt=rig=>rig.uniform.mesh.getVerticesData('position').slice()
  const head=shape(tv.batsman),uniform=shirt(tv.batsman)
  for(const [role,name] of Object.entries(cast)){
    const actor=role==='striker'?tv.batsman:tv[role]
    assert.equal(actor.portrait.mesh.material.diffuseTexture.name,'/arena/portrait-'+portraitId(name)+'.webp')
    assert.ok(printed.includes(name.split(' ')[1].toUpperCase()))
  }
  tv.lineup({...cast,striker:cast.partner,partner:cast.striker})
  tv.draw()
  assert.deepEqual(shape(tv.partner),head)
  assert.notDeepEqual(shape(tv.batsman),head)
  assert.notDeepEqual(shirt(tv.batsman),uniform)
  tv.lineup(cast)
  tv.draw()
  assert.deepEqual(shirt(tv.batsman),uniform)
})

test('the cut edge of each throat stays inside the collar as the keeper crouches and the striker tracks a six',t=>{
  const {tv}=stadium(t)
  const six=current(advance(showcase('win'),'innings')).events.at(-1)
  const profiles=require('../src/data/portraits.json')
  // Weld the UV seams before looking for open edges on the source head.
  function throat(source){
    const {positions,indices}=source
    const keys=Array.from({length:positions.length/3},(_,i)=>positions.slice(i*3,i*3+3).join())
    const edges=new Set()
    for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
      const edge=[keys[indices[i+j]],keys[indices[i+(j+1)%3]]].sort().join('/')
      if(!edges.delete(edge))edges.add(edge)
    }
    const rim=new Set([...edges].flatMap(s=>s.split('/')))
    const offsets=keys.flatMap((key,i)=>rim.has(key)&&positions[i*3+1]<-100?[3*i]:[])
    assert.ok(offsets.length>=40)
    return offsets
  }
  const names=[]
  for(let i=0;i<100;i++)names[portraitId('Player '+i)]='Player '+i
  assert.equal(new Set(names).size,6)
  for(const [index,name] of names.entries())for(const woman of [true,false]){
    const offsets=throat(woman?base:profiles[index])
    tv.lineup({striker:name,partner:six.non_striker,bowler:six.bowler,keeper:name,women:new Set(woman?[name]:[])})
    const event={...six,batter:name}
    for(const time of [.3,.72,.98,.3]){
      tv.draw(event,time,'player')
      for(const actor of [tv.keeper,tv.batsman]){
        const face=actor.portrait.mesh
        const neck=actor.node.getChildMeshes().find(m=>m.name==='neck')
        const toNeck=face.getWorldMatrix().multiply(neck.getWorldMatrix().clone().invert())
        const p=face.getVerticesData('position')
        for(const offset of offsets){
          const {x,y,z}=V.TransformCoordinates(V.FromArray(p,offset),toNeck)
          assert.ok(y>.52&&y<.57&&Math.hypot(x/.055,(z-.006)/.063)<1,
            [index,woman,actor.kind,time,x,y,z].join(' '))
        }
      }
    }
  }
})

test('eye direction, brow tension and beard movement are reversible and unique to each instance',t=>{
  const engine=new NullEngine()
  t.after(()=>engine.dispose())
  const scene=new Scene(engine)
  const read=mesh=>mesh.getVerticesData('position').slice()
  for(const index of [0,4]){
    const actor=matchPortrait(scene,index,true,'Full')
    const other=matchPortrait(scene,index,true,'Full')
    const beard=actor.mesh.getChildMeshes()[0],rest=read(beard),face=read(actor.mesh)
    actor.expression(0,0,1,0)
    const right=read(actor.mesh)
    assert.ok(right.some((x,i)=>i%3===0&&x>face[i]+.001))
    actor.expression(0,0,-1,0)
    assert.ok(read(actor.mesh).some((x,i)=>i%3===0&&x<face[i]-.001))
    actor.expression(0,0,0,1)
    assert.ok(read(actor.mesh).some((y,i)=>i%3===1&&y<face[i]-.001))
    assert.deepEqual(read(beard),rest)
    actor.expression(.8,1,-.3)
    assert.notDeepEqual(read(beard),rest)
    assert.deepEqual(read(other.mesh.getChildMeshes()[0]),rest)
    actor.expression(0,0)
    assert.deepEqual(read(beard),rest)
    assert.deepEqual(read(actor.mesh),face)
  }
})

test('a mixed XI swaps individual actors without rebuilding the scene every time they cross',t=>{
  const {tv}=stadium(t)
  const cast={striker:'Ari Sethi',partner:'Lea Reed',bowler:'Nia Shah',keeper:'Sid Rai',women:new Set(['Lea Reed','Nia Shah'])}
  const swapped={...cast,striker:cast.partner,partner:cast.striker}
  tv.lineup(cast)
  tv.draw()
  const first=tv.batsman
  assert.ok(first.portrait&&tv.keeper.portrait)
  assert.ok(tv.partner.women&&tv.bowler.women)
  tv.lineup(swapped)
  tv.draw()
  const count=tv.scene.meshes.length
  assert.equal(first.node.isEnabled(),false)
  assert.ok(tv.batsman.women&&tv.partner.portrait)
  tv.lineup(cast)
  tv.draw()
  assert.equal(first,tv.batsman)
  assert.equal(first.node.isEnabled(),true)
  assert.equal(tv.scene.meshes.length,count)
})
