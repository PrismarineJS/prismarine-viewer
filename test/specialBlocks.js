const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const THREE = require('three')
const { Vec3 } = require('vec3')
const { World } = require('../viewer/lib/world')
const { getSectionGeometry } = require('../viewer/lib/models')
const { makeBlockMesh } = require('../viewer/lib/special/blockMesh')
const original = require('./special-block-ids.json')
const states = require('../public/blocksStates/26.4.json')
const layers = require('../public/textures/26.4/specialBlockModels.json')
const shader = require('../public/textures/26.4/portalShader.json')
const coverage = require('../public/textures/26.4/coverage.json')
const data = require('minecraft-data')('26.4')
const Block = require('prismarine-block')('26.4')
const world = new World('26.4')
const terrain = new THREE.MeshBasicMaterial()
const chunk = new world.Chunk()
const nbt = require('prismarine-nbt')
assert.deepEqual(coverage.blocksWithSpecialRenderer.slice().sort(), original)
assert.deepEqual(coverage.blocksWithoutVisibleGeometry, [])
function texture (file, cb) {
  assert.ok(fs.existsSync(path.join(__dirname, '../public', file)), file)
  cb(new THREE.Texture({ height: file.includes('/wind') ? 704 : 64 }))
}
const sherds = { back: 'angler', left: 'archer', right: 'arms_up', front: 'blade' }
for (const [index, name] of original.entries()) {
  const pos = new Vec3(index % 12 + 2, 4, Math.floor(index / 12) + 3)
  chunk.setBlockStateId(pos, data.blocksByName[name].defaultState)
  if (name === 'moving_piston') chunk.setBlockEntity(pos, nbt.comp({ blockState: nbt.comp({ Name: nbt.string('minecraft:stone') }), extending: nbt.byte(1), progress: nbt.float(0) }))
  if (name === 'decorated_pot') {
    const faces = Object.fromEntries(Object.entries(sherds).map(([side, sherd]) =>
      [side, nbt.comp({ id: nbt.string('minecraft:' + sherd + '_pottery_sherd') })]))
    chunk.setBlockEntity(pos, nbt.comp({ sherds: nbt.comp(faces) }))
  }
  if (name === 'red_banner') chunk.setBlockEntity(pos, nbt.comp({ patterns: nbt.list(nbt.comp([{ pattern: nbt.string('minecraft:stripe_top'), color: nbt.string('blue') }])) }))
}
world.addColumn(0, 0, chunk.toJson())
const { specialBlocks } = getSectionGeometry(0, 0, 0, world, states)
assert.deepEqual(specialBlocks.map(b => b.name).sort(), original)
const obj = e => makeBlockMesh(e, layers, shader, terrain, texture, 0)
for (const e of specialBlocks) {
  const root = obj(e)
  let vertices = 0
  const maps = []
  root.traverse(n => {
    if (!n.geometry) return
    for (const k of ['position', 'uv', 'normal']) assert.ok(n.geometry.attributes[k].array.every(Number.isFinite), e.name + ' ' + k)
    vertices += n.geometry.attributes.position.count
    maps.push(n.material.name)
  })
  assert.ok(vertices > 0, e.name)
  if (e.name === 'red_banner') assert.ok(maps.includes('entity/banner/stripe_top'))
  if (e.name === 'decorated_pot') {
    for (const [side, sherd] of Object.entries(sherds)) {
      assert.equal(root.getObjectByName(side).children[0].material.name, 'entity/decorated_pot/' + sherd + '_pottery_pattern')
    }
    const patched = obj({ ...e, nbt: { sherds: { back: { id: 'minecraft:brick', components: { 'minecraft:provides_pottery_pattern': 'minecraft:flow' } }, left: { id: 'minecraft:angler_pottery_sherd', components: { '!minecraft:provides_pottery_pattern': {} } }, front: 'minecraft:blade_pottery_sherd' } } })
    for (const [side, texture] of Object.entries({ back: 'flow_pottery_pattern', left: 'decorated_pot_side', right: 'decorated_pot_side', front: 'blade_pottery_pattern' })) {
      assert.equal(patched.getObjectByName(side).children[0].material.name, 'entity/decorated_pot/' + texture)
    }
    patched.dispose()
    root.action(e.name, 0, 0)
    root.update(2)
    assert.notEqual(root.children[0].rotation.x, 0)
  }
  if (e.name === 'moving_piston') {
    const moving = root.children[1]
    assert.equal(moving.position.length(), 1)
    root.update(1)
    assert.equal(moving.position.length(), 0.5)
  }
  if (e.kind === 'statue') {
    const shapes = ['standing', 'sitting', 'running', 'star'].map(pose => {
      const props = { ...e.props, copper_golem_pose: pose }
      const mesh = obj({ ...e, props })
      const bounds = new THREE.Box3().setFromObject(mesh)
      mesh.dispose()
      return JSON.stringify(bounds)
    })
    assert.equal(new Set(shapes).size, 4)
  }
  root.dispose()
}
const skull = specialBlocks.find(e => e.name === 'dragon_head')
const poweredHead = obj({ ...skull, props: { ...skull.props, powered: true } })
const jaw = poweredHead.getObjectByName('jaw')
const initial = jaw.rotation.x
poweredHead.update(2)
assert.notEqual(jaw.rotation.x, initial)
poweredHead.dispose()
const gateway = obj({ ...specialBlocks.find(e => e.name === 'end_gateway'), nbt: { Age: [0, 300] } })
const beam = gateway.children.at(-1)
assert.equal(beam.visible, false)
gateway.action('end_gateway', 0, 20)
gateway.update(30)
assert.ok(beam.visible && beam.scale.y > 60)
gateway.update(61)
assert.equal(beam.visible, false)
gateway.dispose()
const center = new Vec3(8, 8, 8)
const waterChunk = new world.Chunk()
for (let x = -2; x <= 2; x++) {
  for (let y = -2; y <= 2; y++) {
    for (let z = -2; z <= 2; z++) {
      const radius = Math.max(Math.abs(x), Math.abs(y), Math.abs(z))
      const name = radius === 0 ? 'conduit' : radius === 1 ? 'water' : (!x || !y || !z) ? 'prismarine' : 'air'
      waterChunk.setBlockStateId(center.offset(x, y, z), name === 'conduit' ? Block.fromProperties(name, { waterlogged: true }, 0).stateId : data.blocksByName[name].defaultState)
    }
  }
}
world.addColumn(0, 0, waterChunk.toJson())
const active = getSectionGeometry(0, 0, 0, world, states).specialBlocks[0]
assert.equal(active.frame, 42)
const powered = obj(active)
assert.ok(powered.getObjectByName('eye'))
powered.update(66, new THREE.PerspectiveCamera())
powered.dispose()
console.log('59 special block IDs verified after chunk serialization, including patterned banners, statue poses, pot sherds, piston movement and a 42-block conduit frame')
