const test = require('node:test')
const assert = require('node:assert/strict')
const { NullEngine } = require('@babylonjs/core/Engines/nullEngine')
const { Scene } = require('@babylonjs/core/scene')
const { matchPortrait, blinkAt } = require('../src/components/match/portrait')
const base = require('../src/data/face.json')

function stadium(t) {
  const engine = new NullEngine()
  t.after(() => engine.dispose())
  return new Scene(engine)
}
const sample = mesh => mesh.getVerticesData('position').slice()

test('all six women have fitted eyes, brows and tied hair that clear the helmet', t => {
  const scene = stadium(t)
  const original = base.indices.length
  const hairlines = new Set()
  for (let index = 0; index < 6; index++) {
    for (const helmet of [true, false]) {
      const {mesh, lids, expression} = matchPortrait(scene, index, helmet, 'Full', true)
      const [eyes, hair] = mesh.getChildMeshes()
      assert.equal(eyes.name, 'eyes')
      assert.equal(hair.name, 'hair')
      assert.match(mesh.material.diffuseTexture.name, /^\/arena\/face-f[0-2]\.webp$/)
      for (const part of [mesh, eyes, hair]) {
        const p = sample(part)
        assert.ok(p.every(Number.isFinite))
        assert.equal(part.getVerticesData('color').length, p.length / 3 * 4)
        assert.equal(part.getVerticesData('normal').length, p.length)
        assert.ok(part.getIndices().every(v => v >= 0 && v < p.length/3))
      }
      assert.ok(mesh.getTotalVertices() > base.positions.length/3)
      assert.equal(mesh.getVerticesData('uv').length, mesh.getTotalVertices()*2)
      const face = sample(mesh)
      if (helmet) {
        for (let i = 0; i < face.length; i += 3) {
          if (face[i+1] <= .046) continue
          assert.ok(Math.hypot(face[i]/.106, (face[i+1]-.046)/.11, (face[i+2]-.018)/.128) < 1.00001)
        }
        const back = sample(hair)
        assert.ok(back.every((p, i) => i % 3 !== 2 || p < 0))
        for (let i = 0; i < back.length; i += 3) {
          if (back[i+2] < -.12) assert.ok(back[i+1] < 0)
        }
      } else {
        const y = sample(hair).filter((_, i) => i % 3 === 1)
        assert.ok(Math.max(...y) > .14)
        hairlines.add(Math.max(...y))
      }
      // The lids meet across the aperture, then reopen on a backward seek.
      assert.ok(lids.length > 50)
      expression(1, 0)
      const shut = sample(mesh)
      const centres = lids.filter(({offset, rest}) =>
        Math.abs(Math.abs(face[offset-1])-.033) < .006 && rest > .01 && rest < .021)
      assert.ok(centres.length > 5)
      assert.ok(centres.every(({offset}) => Math.abs(shut[offset]-.01435) < 1e-6))
      expression(0, 1, 1)
      assert.ok(eyes.position.x > .002)
      assert.ok(sample(mesh).some((v, i) => i % 3 === 1 && face[i] < -.025 && v-face[i] > .003))
      expression(0, 0, -1, 1)
      assert.ok(eyes.position.x < -.002)
      assert.ok(sample(mesh).some((v, i) => i > base.positions.length && i % 3 === 1 && face[i]-v > .001))
      expression(0, 0)
      assert.deepEqual(sample(mesh), face)
      assert.equal(eyes.position.x, 0)
      mesh.dispose()
      assert.ok(eyes.isDisposed() && hair.isDisposed())
    }
  }
  assert.equal(hairlines.size, 6)
  assert.equal(base.indices.length, original)
})

test('close-up hair scales with quality and shared styles leave expressions independent', t => {
  const scene = stadium(t)
  const actors = ['Compact', 'Auto', 'Full', 'Auto'].map(q => matchPortrait(scene, 1, false, q, true))
  const [compact, auto, full] = actors.map(a => a.mesh.getChildMeshes()[1].getTotalVertices())
  assert.ok(compact < auto && auto < full)
  assert.ok(compact < 300 && auto < 5500 && full < 12000)
  const neutral = sample(actors[3].mesh)
  actors[1].expression(.65, 1, .94, .22)
  assert.deepEqual(sample(actors[3].mesh), neutral)
  assert.equal(actors[3].mesh.getChildMeshes()[0].position.x, 0)
  assert.deepEqual(sample(actors[1].mesh.getChildMeshes()[1]), sample(actors[3].mesh.getChildMeshes()[1]))
  const beat = .072 + .041
  assert.ok(blinkAt(beat - .006, 1) < blinkAt(beat + .006, 1))
})

test('iris and sclera faces have consistent winding on every quality setting', t => {
  const scene = stadium(t)
  for (const quality of ['Compact','Auto','Full']) {
    const {mesh} = matchPortrait(scene, 0, false, quality, true)
    const [eyes] = mesh.getChildMeshes()
    const p = sample(eyes), triangles = eyes.getIndices()
    for (let i = 0; i < triangles.length; i += 3) {
      const a = 3*triangles[i], b = 3*triangles[i+1], c = 3*triangles[i+2]
      const area = (p[b]-p[a])*(p[c+1]-p[a+1]) - (p[c]-p[a])*(p[b+1]-p[a+1])
      assert.ok(area < 0, quality+' eye triangle '+i/3)
    }
    mesh.dispose()
  }
})

test('smiles draw the mouth back and lift cheeks forward, with independent left and right bias', () => {
  const {cheekLift} = require('../src/components/match/faceMotion')
  const sides = new Set()
  for (let i=0; i<6; i++) {
    const left=cheekLift(-.027,-.051,.11,i), right=cheekLift(.027,-.051,.11,i)
    const cheek=cheekLift(.042,-.023,.11,i)
    assert.ok(left.dx<0 && right.dx>0 && right.dy>0 && left.dz<0 && cheek.dz>0)
    sides.add(Math.sign(left.dy-right.dy))
  }
  assert.deepEqual(sides, new Set([1,-1]))
})
