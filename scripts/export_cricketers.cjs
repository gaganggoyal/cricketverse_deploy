// From frontend/, run node --import tsx ../scripts/export_cricketers.cjs.
// See assets/cricket/README.md for the offline-only dependencies.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const app = require('node:module').createRequire(path.resolve('package.json'))
const {Document, NodeIO} = require('@gltf-transform/core')
const {validateBytes} = require('gltf-validator')
const {createCanvas, loadImage, ImageData} = require('@napi-rs/canvas')
const {NullEngine} = app('@babylonjs/core/Engines/nullEngine')
const {Matrix, Vector3: V, Quaternion: Q} = app('@babylonjs/core/Maths/math.vector')
const {CricketEngine} = app('./src/components/match/MatchEngine3D')
const {uniformWeights} = app('./src/components/match/uniform')
const {blinkAt, portraitId} = app('./src/components/match/portrait')
const {throatWeight} = app('./src/components/match/faceMotion')
const {advance, current, showcase} = app('./src/game/engine')
const {release, contact, finish, secondsAt, playback, actionTimes, unit} = app('./src/game/flight')
const destination = path.resolve(process.argv[2] || '../assets/cricket/rig')
const balls = current(advance(showcase('win'), 'innings')).events

function match() {
  global.window = {devicePixelRatio: 1, addEventListener(){}, removeEventListener(){}}
  global.ResizeObserver = class { observe(){} disconnect(){} }
  global.ImageData = ImageData
  const engine = new NullEngine({renderWidth: 1280, renderHeight: 720, textureSize: 2048})
  engine.createCanvas = (w,h) => createCanvas(w,h)
  // NullEngine ordinarily substitutes a single size for all GPU textures.
  const create = engine.createDynamicTexture.bind(engine)
  engine.createDynamicTexture = (w,h,...args) =>
    Object.assign(create(w,h,...args), {width:w, baseWidth:w, height:h, baseHeight:h})
  return new CricketEngine({}, '#004BA0', '#FFCB05', true, engine, false, 'Full')
}

const up = V.Up()
const aim = axis => Q.FromUnitVectorsToRef(up, axis.normalize(), new Q())
const sideNames = ['L','R'] // Babylon +X is the athlete's right
const mirror = Matrix.Scaling(-1,1,1)

// Arrange a neutral bind pose. Each subsequent sampled pose comes from
// the game. The bat is a child of the bottom hand, not part of its mesh.
function bind(player, body, head, pads, handle) {
  body.position.set(0,.985,0)
  body.rotation.setAll(0)
  head.rotation.setAll(0)
  const joints = [-1,1].map((s,i) => {
    const hip = new V(.096*s,.985,0), knee = new V(.13*s,.552,.034), ankle = new V(.16*s,.118,0)
    const shoulder = new V(.197*s,1.439,0), bend = new V(.4*s,1.155,.022), grip = new V(.56*s,.86,.118)
    const shoe = player.feet[i], hand = player.handsOnBall[i]
    shoe.position.copyFrom(ankle.add(new V(0,-.031,.067)))
    shoe.rotationQuaternion = Q.Identity()
    hand.position.copyFrom(grip)
    hand.rotationQuaternion = aim(bend.subtract(grip))
    if (pads[i]) {
      pads[i].position.copyFrom(ankle)
      // makePad retains this Quaternion to update it in place each frame.
      pads[i].rotationQuaternion.copyFrom(aim(knee.subtract(ankle)))
      pads[i].scaling.y = V.Distance(knee, ankle)
    }
    return {hip, knee, ankle, shoulder, bend, grip}
  })
  player.uniform.pose(body, joints)
  if (handle) {
    // Local X is the tunnel through the fingers of the bottom glove.
    const dir = V.Right().applyRotationQuaternionInPlace(player.handsOnBall[1].rotationQuaternion)
    const grip = joints[1].grip
    handle.position.copyFrom(grip.add(dir.scale(-.031)))
    player.blade.position.copyFrom(grip.add(dir.scale(.434)))
    handle.rotationQuaternion = player.blade.rotationQuaternion = aim(dir)
  }
}

function rigOf(player, ball) {
  const parts = player.node.getChildMeshes().filter(m => m.name !== 'player shadow')
  const body = player.node.getChildTransformNodes().find(t => t.name === 'spine')
  const head = parts.find(m => m.name === 'head').parent
  const pads = parts.filter(m => m.name === 'leg guard')
  const handle = parts.find(m => m.name === 'bat grip')
  const bones = sideNames.flatMap(s => [
    ['thigh.'+s,9], ['shin.'+s,s === 'L' ? 0 : 4],
    ['upper_arm.'+s,8], ['forearm.'+s,s === 'L' ? 2 : 6]
  ])
  bones.push(['spine',9], ['pelvis',-1], ['head',8,head])
  const rigid = new Map()
  for (const m of parts) {
    if (m.parent === head || m.parent === player.portrait.mesh) rigid.set(m,10)
    if (m.parent === body) rigid.set(m,8)
  }
  function attach(name, parent, mesh) {
    rigid.set(mesh,bones.length)
    bones.push([name,parent,mesh])
  }
  for (const [i,s] of sideNames.entries()) {
    attach('hand.'+s, 4*i+3, player.handsOnBall[i])
    attach('foot.'+s, 4*i+1, player.feet[i])
    if (pads[i]) attach('pad.'+s, 4*i+1, pads[i])
  }
  if (handle) {
    attach('bat', rigid.get(player.handsOnBall[1]), handle)
    rigid.set(player.blade, rigid.get(handle))
  }
  const hand = player.handsOnBall[1]
  // Preserve the seam's orientation in the grip when moving to the A-pose.
  const seam = ball && hand.rotationQuaternion.conjugate().multiply(ball.rotationQuaternion)
  bind(player,body,head,pads,handle)
  const deform = new Map()
  if (ball) {
    hand.computeWorldMatrix(true)
    ball.position.copyFrom(hand.getAbsolutePosition())
    ball.rotationQuaternion = hand.absoluteRotationQuaternion.multiply(seam)
    attach('ball',rigid.get(hand),ball)
    parts.push(ball,...ball.getChildMeshes())
    for (const seam of ball.getChildMeshes()) rigid.set(seam,rigid.get(ball))
  }
  // Both the single and the run-up use the sampled stride. Scale only the
  // fabric, keeping child joints and equipment free of inherited shear.
  for (let i=0;i<8;i++) {
    deform.set(i,bones.length)
    bones.push(['cloth_'+bones[i][0],i,null,player.uniform.frames[i].axis.length()])
  }
  const local = m => m.computeWorldMatrix(true).multiply(player.node.computeWorldMatrix(true).clone().invert())
  function snapshot() {
    // Mirror the basis as well as the positions for right-handed glTF.
    // This preserves the shirt lettering and the bowling arm.
    const world = bones.map(([, parent, mesh, length],i) => {
      if (mesh) return local(mesh)
      if (i === 9) return Matrix.Translation(...body.position.asArray())
      if (i === 8) return local(body)
      const {right,axis,front,a} = player.uniform.frames[length ? parent : i]
      const vertical = length ? axis.scale(1/length) : axis.normalizeToNew()
      return Matrix.FromValues(...right.asArray(),0,...vertical.asArray(),0,
        ...front.negate().asArray(),0,...a.asArray(),1)
    }).map(m=>mirror.multiply(m).multiply(mirror))
    return {world, relative:world.map((m,i) => {
      const parent = bones[i][1]
      const relative = parent < 0 ? m : m.multiply(world[parent].clone().invert())
      const q = new Q(), t = new V(), s = new V()
      assert(relative.decompose(s,q,t))
      return {translation:t.asArray(), rotation:q.normalize().asArray(), scale:s.asArray()}
    })}
  }
  return {parts,local,bones,rigid,snapshot,deform}
}

async function png(texture) {
  if (texture.getContext) return texture.getContext().canvas.toBuffer('image/png')
  const image = await loadImage('public'+texture.name)
  const canvas = createCanvas(image.width, image.height)
  canvas.getContext('2d').drawImage(image,0,0)
  return canvas.toBuffer('image/png')
}

const linear = x => Math.min(1,Math.max(0,x))**2.2
async function exportPlayer(tv,role,clips) {
  tv.draw(balls[0],.04)
  const player = tv[role], images = new Map()
  // Scene-ready callbacks can restore the live match pose during async
  // image decoding. Finish all I/O before posing and copying the meshes.
  for (const part of player.node.getChildMeshes()) {
    for (const texture of [part.material.diffuseTexture,part.material.bumpTexture]) {
      if (texture) images.set(texture,await png(texture))
    }
  }
  let fingers, eyelids
  const grips = []
  const profile=portraitId(role === 'bowler' ? balls[0].bowler : balls[0].batter)
  if (role === 'bowler') {
    const hand = player.handsOnBall[1]
    // The pads roll off the seam before the palm opens. A direct blend
    // into Release drives both fingertips through the ball.
    for (const [name,offset] of [['Lift',.00075],['Roll',.0025],['Relax',.009],['Release',.015]]) {
      tv.draw(balls[0],release+offset)
      grips.push({name,t:release+offset,p:hand.getVerticesData('position').slice(),n:hand.getVerticesData('normal').slice()})
    }
    tv.draw(balls[0],.04)
  }
  const ball = role === 'bowler' ? tv.ball : null
  player.portrait.blink(0)
  const rig = rigOf(player,ball), bindPose = rig.snapshot()
  const doc = new Document(), scene = doc.createScene('QuickCric '+role), buffer = doc.createBuffer()
  doc.getRoot().setDefaultScene(scene)
  const attr = (type,values,ArrayType=Float32Array) =>
    doc.createAccessor().setBuffer(buffer).setType(type).setArray(new ArrayType(values))
  const skin = doc.createSkin('QuickCric')
  const nodes = rig.bones.map(([name],i) => {
    const p = bindPose.relative[i]
    const node = doc.createNode(name).setTranslation(p.translation).setScale(p.scale).setRotation(p.rotation)
    skin.addJoint(node)
    return node
  })
  rig.bones.forEach(([,parent],i) => {
    if (parent === -1) {
      scene.addChild(nodes[i])
      skin.setSkeleton(nodes[i])
    } else nodes[parent].addChild(nodes[i])
  })
  skin.setInverseBindMatrices(attr('MAT4',bindPose.world.flatMap(m => Array.from(m.clone().invert().asArray()))))
  const weights = uniformWeights()
  for (const part of rig.parts) {
    const rigid = rig.rigid.get(part)
    const name = part === ball ? 'white ball' : part.name
    const label = name+(rig.bones[rigid]?.[0].includes('.') ? '.'+rig.bones[rigid][0].slice(-1) : '')
    const material = doc.createMaterial(label).setMetallicFactor(name === 'steel grille' ? .7 : 0)
      .setRoughnessFactor(name === 'steel grille' ? .33 : name === 'helmet shell' ? .42 : .76)
    const diffuse = part.material.diffuseColor.asArray()
    const texture = part.material.diffuseTexture
    if (texture) {
      material.setBaseColorTexture(doc.createTexture(texture.name).setImage(images.get(texture)).setMimeType('image/png'))
    }
    const bump = part.material.bumpTexture
    if (bump) material.setNormalTexture(doc.createTexture(bump.name).setImage(images.get(bump)).setMimeType('image/png'))
    const p = part.getVerticesData('position'), n = part.getVerticesData('normal')
    const c = part.getVerticesData('color'), uv = part.getVerticesData('uv')
    const transform = rig.local(part).multiply(mirror), normal = Matrix.Transpose(transform.clone().invert())
    // Reflecting X already reverses Babylon's clockwise winding.
    const indices = Array.from(part.getIndices())
    const positions=[], normals=[], colors=[], joints=[], influences=[], tangents=[]
    const tangent = part.getVerticesData('tangent')
    if (rigid === undefined) {
      assert.equal(part,player.uniform.mesh)
      assert.equal(p.length, weights.length*3)
    }
    for (let i=0;i<p.length/3;i++) {
      positions.push(...V.TransformCoordinates(V.FromArray(p,3*i),transform).asArray())
      const norm = V.TransformNormal(V.FromArray(n,3*i),normal)
      normals.push(...(norm.lengthSquared() ? norm.normalize() : up).asArray())
      if (tangent) {
        // Reflecting the geometry in X and flipping V cancel in the
        // tangent sign. Orthogonalise after unpacking signed bytes.
        const t=V.TransformNormal(V.FromArray(tangent,4*i),transform)
        t.subtractInPlace(norm.scale(V.Dot(t,norm))).normalize()
        tangents.push(...t.asArray(),tangent[4*i+3])
      }
      for (let k=0;k<3;k++) colors.push(linear(diffuse[k]*(c?.[4*i+k] ?? 1)))
      // The live head uses the same spine (8) and gaze (10) blend.
      const spine = part === player.portrait.mesh ? throatWeight(p[3*i],p[3*i+1],p[3*i+2]) : 0
      const w = rigid === undefined ? weights[i] : spine ?
        {joints:[8,rigid],weights:[spine,1-spine]} : {joints:[rigid],weights:[1]}
      for (let k=0;k<4;k++) {
        const fraction = w.weights[k] || 0
        const joint = w.joints[k]
        joints.push(fraction ? (rigid === undefined ? rig.deform.get(joint) ?? joint : joint) : 0)
        influences.push(fraction)
      }
    }
    const prim = doc.createPrimitive().setMaterial(material).setIndices(attr('SCALAR',indices,Uint16Array))
      .setAttribute('POSITION',attr('VEC3',positions)).setAttribute('NORMAL',attr('VEC3',normals))
      .setAttribute('COLOR_0',attr('VEC3',colors)).setAttribute('JOINTS_0',attr('VEC4',joints,Uint16Array))
      .setAttribute('WEIGHTS_0',attr('VEC4',influences))
    if (texture) prim.setAttribute('TEXCOORD_0',attr('VEC2',Array.from(uv,(x,i)=>i%2 ? 1-x : x)))
    if (tangent) prim.setAttribute('TANGENT',attr('VEC4',tangents))
    const mesh = doc.createMesh(label).addPrimitive(prim)
    const node = doc.createNode(label).setSkin(skin).setMesh(mesh)
    scene.addChild(node)
    if (part === player.portrait.mesh) {
      const dp=new Float32Array(p.length)
      for (const {offset,delta} of player.portrait.lids) {
        dp.set(V.TransformNormal(new V(0,delta,0),transform).asArray(),offset-1)
      }
      prim.addTarget(doc.createPrimitiveTarget('Blink').setAttribute('POSITION',attr('VEC3',dp)))
      mesh.setWeights([0]).setExtras({targetNames:['Blink']})
      eyelids=node
    }
    if (grips.length && part === player.handsOnBall[1]) {
      for (const grip of grips) {
        const dp=[], dn=[]
        for (let k=0;k<p.length;k+=3) {
          dp.push(...V.TransformCoordinates(V.FromArray(grip.p,k),transform).subtract(V.FromArray(positions,k)).asArray())
          dn.push(...V.TransformNormal(V.FromArray(grip.n,k),normal).normalize().subtract(V.FromArray(normals,k)).asArray())
        }
        prim.addTarget(doc.createPrimitiveTarget(grip.name).setAttribute('POSITION',attr('VEC3',dp))
          .setAttribute('NORMAL',attr('VEC3',dn)))
      }
      mesh.setWeights(grips.map(()=>0)).setExtras({targetNames:grips.map(g=>g.name)})
      fingers=node
    }
  }

  for (const [name,delivery] of clips) {
    const animation = doc.createAnimation(name)
    const event = balls[delivery]
    const {total} = actionTimes(event)
    const running = name === 'Single'
    const end = secondsAt(event, role === 'bowler' ? .62 : running ? finish : .74)
    // Keep the actual pose at each sub-frame key, including the last
    // instant the leather touches the fingers and the instant of impact.
    const landmarks = new Map([release,contact,...grips.map(g=>g.t)].map(t=>[Math.fround(secondsAt(event,t)),t]))
    const times = [...new Set([...landmarks.keys(),end,
      ...Array.from({length:Math.ceil(end*30)},(_,i)=>i/30)].map(Math.fround))].sort((a,b)=>a-b)
    const poseAt = time=>landmarks.get(time) ?? playback(event,time/total)
    const markers = {release:secondsAt(event,release),contact:secondsAt(event,contact)}
    if (fingers) markers.open=secondsAt(event,grips.at(-1).t)
    else {
      tv.draw(event,contact)
      const local = player.node.computeWorldMatrix(true).clone().invert().multiply(mirror)
      markers.ball = V.TransformCoordinates(tv.ball.position,local).asArray()
    }
    animation.setExtras(markers)
    const poses = times.map(time => {
      const t = poseAt(time)
      // draw supplies the match's stride, hand release and bat grounding.
      // rig.snapshot removes the runner's travel down the pitch.
      if (role === 'bowler' || running) tv.draw(event,t)
      else player.pose(t,event)
      // The TV camera enlarges the ball for tracking on small screens.
      // Keep the leather and seam at their physical size in player space.
      if (ball) ball.scaling.setAll(1)
      return rig.snapshot().relative
    })
    const input = attr('SCALAR',times)
    function morph(node, weight) {
      const values=times.flatMap(t=>weight(poseAt(t)))
      const sampler=doc.createAnimationSampler().setInterpolation('LINEAR').setInput(input).setOutput(attr('SCALAR',values))
      animation.addSampler(sampler).addChannel(doc.createAnimationChannel()
        .setSampler(sampler).setTargetNode(node).setTargetPath('weights'))
    }
    morph(eyelids,t=>blinkAt(t,profile))
    if (fingers) morph(fingers,t=>grips.map((grip,i)=>{
      const prev=grips[i-1]?.t ?? release, next=grips[i+1]?.t
      if (t<=grip.t) return unit((t-prev)/(grip.t-prev))
      return next ? unit((next-t)/(next-grip.t)) : 1
    }))
    for (const [i,node] of nodes.entries()) {
      for (const key of ['translation','rotation','scale']) {
        const values = poses.map(p=>p[i][key])
        if (values.every(v=>v.every((x,k)=>Math.abs(x-bindPose.relative[i][key][k])<1e-6))) continue
        if (key === 'rotation') {
          for (let j=1;j<values.length;j++) {
            if (values[j].reduce((sum,x,k)=>sum+x*values[j-1][k],0)<0) values[j]=values[j].map(x=>-x)
          }
        }
        const sampler = doc.createAnimationSampler().setInterpolation('LINEAR')
          .setInput(input).setOutput(attr(key==='rotation' ? 'VEC4':'VEC3',values.flat()))
        animation.addSampler(sampler).addChannel(doc.createAnimationChannel()
          .setSampler(sampler).setTargetNode(node).setTargetPath(key))
      }
    }
    console.log(name,times.length,'samples')
  }
  const glb = await new NodeIO().writeBinary(doc)
  const {issues,info} = await validateBytes(glb)
  if (issues.numErrors || issues.numWarnings) throw new Error(JSON.stringify(issues.messages.slice(0,8)))
  fs.mkdirSync(destination,{recursive:true})
  fs.writeFileSync(path.join(destination,role+'.glb'),glb)
  console.log(role,glb.length,'bytes',info.totalTriangleCount,'triangles',nodes.length,'joints',rig.parts.length,'pieces')
}

async function main() {
  const tv = match()
  try {
    await exportPlayer(tv,'batsman',[['Yorker',0],['Drive',1],['Six',5],['Single',2]])
    await exportPlayer(tv,'bowler',[['Pace',0]])
  } finally {
    tv.dispose()
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
