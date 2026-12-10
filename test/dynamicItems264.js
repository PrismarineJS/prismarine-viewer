// node --test test/dynamicItems264.js (after running the viewer asset installer)
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const THREE = require('three')
const { PNG } = require('pngjs')
const inventory = require('../viewer/lib/dynamicItems.json')
const { describeStack } = require('../viewer/lib/itemStack')
const { createItemVisual } = require('../viewer/lib/itemMesh')
const loaders = require('../viewer/lib/utils')
loaders.loadJSON = (url, cb) => cb(JSON.parse(fs.readFileSync(path.join(root, url))))
loaders.loadTexture = (url, cb) => cb(assets.texture(url))
loaders.loadPixels = (url, cb) => cb(assets.pixels(url))
const { spriteGeometry } = require('../viewer/lib/entity/Item')
const { resolveItem } = require('../viewer/lib/itemRules')
const root = path.resolve(__dirname, '../public')
const data = path.join(root, 'textures/26.4')
const read = name => JSON.parse(fs.readFileSync(path.join(data, name + '.json')))
const pixels = new Map()
const maps = new Map()
const assets = {
  definitions: read('item_definitions'),
  models: read('models'),
  specialLayers: () => read('specialBlockModels'),
  cache: new Map(),
  spriteGeometry,
  pixels (url) {
    if (!pixels.has(url)) pixels.set(url, PNG.sync.read(fs.readFileSync(path.join(root, url))))
    return pixels.get(url)
  },
  texture (url) {
    if (!maps.has(url)) {
      const { width, height, data } = assets.pixels(url)
      const map = new THREE.DataTexture(data, width, height, THREE.RGBAFormat)
      map.name = url
      maps.set(url, map)
    }
    return maps.get(url)
  }
}

async function render (name, components = {}, ctx = {}, catalog = assets) {
  const mesh = createItemVisual(Promise.resolve(catalog))
  await mesh.updateItem({ name, components }, { dimension: 'minecraft:overworld', ...ctx })
  mesh.updateMatrixWorld(true)
  const out = []
  mesh.traverse(part => {
    if (!part.isMesh) return
    const materials = [].concat(part.material).filter(m => m.visible)
    const positions = part.geometry.attributes.position
    assert.ok(positions.count > 0)
    assert.ok(positions.array.every(Number.isFinite))
    out.push({
      vertices: crypto.createHash('sha256').update(Buffer.from(positions.array.buffer, positions.array.byteOffset, positions.array.byteLength)).digest('hex'),
      pose: part.matrixWorld.toArray(),
      maps: materials.map(m => [m.map.name, m.color.getHex()])
    })
  })
  mesh.dispose()
  assert.ok(out.length, name + ' did not produce a mesh')
  return out
}

test('all original 148 dynamic or special inventory entries produce textured Three geometry', async () => {
  assert.equal(inventory.length, 148)
  assert.deepEqual([...read('coverage').itemsWithDynamicOrSpecialModels].sort(), [...inventory].sort())
  for (const name of inventory) await render(name)
})

test('every select, condition, range and composite family changes the rendered model', async () => {
  const variants = [
    ['bow', {}, { using: true, useTicks: 22 }], ['brush', {}, { display: 'thirdperson_righthand', using: true, useRemaining: 7 }],
    ['crossbow', { charged_projectiles: ['firework_rocket'] }], ['crossbow', {}, { using: true, useTicks: 18 }],
    ['diamond_boots', { trim: 'minecraft:quartz' }], ['wolf_armor', { dyed_color: 0x5566cc }],
    ['elytra', { damage: 431, max_damage: 432 }], ['fishing_rod', {}, { cast: true }],
    ['clock', {}, { sunAngle: 0.5 }], ['compass', {}, { spawn: { x: 2, z: 0 }, position: { x: 0, z: 0 } }],
    ['recovery_compass', {}, { death: { x: 4, z: 2 }, position: { x: 0, z: 0 } }],
    ['bundle', {}, { display: 'gui', selected: { name: 'diamond' } }],
    ['bee_nest', { block_state: { honey_level: '5' } }], ['light', { block_state: { level: '2' } }],
    ['test_block', { block_state: { mode: 'fail' } }], ['copper_golem_statue', { block_state: { copper_golem_pose: 'star' } }],
    ['goat_horn', {}, { display: 'firstperson_righthand', using: true }], ['spyglass', {}, { display: 'firstperson_righthand' }],
    ['wooden_spear', {}, { display: 'firstperson_righthand' }], ['trident', {}, { display: 'firstperson_righthand', using: true }],
    ['chest', {}, { date: new Date(2026, 11, 25) }], ['shield', { base_color: 'red', banner_patterns: [{ pattern: 'cross', color: 'white' }] }],
    ['white_banner', { banner_patterns: [{ pattern: 'creeper', color: 'red' }] }],
    ['decorated_pot', { pot_decorations: { front: 'angler_pottery_sherd' } }]
  ]
  for (const [name, c, ctx] of variants) {
    assert.notDeepEqual(await render(name, c, ctx), await render(name, {}, { date: new Date(2026, 0, 1) }), name)
  }
  assert.notDeepEqual(await render('red_bed'), await render('white_bed'))
  const trim = await render('diamond_boots', { trim: 'minecraft:quartz' })
  assert.ok(trim.some(m => m.maps.some(([url]) => url.endsWith('/trims/items/boots_trim_quartz.png'))))
  const bed = await render('white_bed')
  assert.ok(new Set(bed.flatMap(m => m.maps.map(([url]) => url))).size >= 5)
  const grass = { name: 'blue_bundle' }
  const nested = resolveItem(assets.definitions, grass, { display: 'gui', selected: { name: 'emerald' } })
  assert.deepEqual(nested.map(x => x.rule.model), ['minecraft:item/blue_bundle_open_back', 'minecraft:item/emerald', 'minecraft:item/blue_bundle_open_front'])
})

test('the wire slot component patch selects the official model', async () => {
  const registry = require('minecraft-data')('26.4')
  const slot = {
    itemCount: 1,
    itemId: registry.itemsByName.stone.id,
    components: [
      { type: 'item_model', data: 'minecraft:light' }, { type: 'block_state', data: { properties: [{ name: 'level', value: '6' }] } }
    ]
  }
  const stack = describeStack(registry, slot)
  assert.equal(resolveItem(assets.definitions, stack)[0].rule.model, 'minecraft:item/light_06')
  const mesh = await render(stack.name, stack.components)
  assert.ok(mesh[0].maps[0][0].endsWith('items/light_06.png'))
})

test('wire pot decorations preserve the named item stacks and their pattern patches', async () => {
  const registry = require('minecraft-data')('26.4')
  const patterns = registry.loginPacket.dimensionCodec['minecraft:decorated_pot_pattern'].entries
  const patternId = patterns.findIndex(p => p.key === 'minecraft:flow')
  const faces = {
    back: { itemId: registry.itemsByName.angler_pottery_sherd.id },
    front: { itemId: registry.itemsByName.brick.id, components: [{ type: 'provides_pottery_pattern', data: patternId }] },
    left: { itemId: registry.itemsByName.blade_pottery_sherd.id, removeComponents: [{ type: 'provides_pottery_pattern' }] }
  }
  const stack = describeStack(registry, { itemCount: 1, itemId: registry.itemsByName.decorated_pot.id, components: [{ type: 'pot_decorations', data: faces }] })
  const model = createItemVisual(Promise.resolve(assets))
  await model.updateItem(stack, { display: 'fixed' })
  for (const [side, pattern] of Object.entries({ back: 'angler_pottery_pattern', front: 'flow_pottery_pattern', left: 'decorated_pot_side', right: 'decorated_pot_side' })) {
    assert.ok(model.getObjectByName(side).children[0].material.map.name.endsWith('/' + pattern + '.png'), side)
  }
  model.dispose()
})

test('Mineflayer hand and entity metadata update the rendered meshes', async () => {
  const { EventEmitter } = require('node:events')
  const { Vec3 } = require('vec3')
  const { Entities } = require('../viewer/lib/entities')
  const { Viewer } = require('../viewer/lib/viewer')
  const { WorldView } = require('../viewer/lib/worldView')
  const registry = require('minecraft-data')('26.4')
  const pos = new Vec3(1, 64, 5)
  const bot = Object.assign(new EventEmitter(), {
    version: '26.4',
    username: 'viewer',
    entities: {},
    registry,
    entity: { id: 1, position: pos, yaw: 0 },
    settings: { mainHand: 'left' },
    game: { dimension: 'overworld' }
  })
  const slot = { itemCount: 1, itemId: registry.itemsByName.light.id, components: [] }
  bot.heldItem = slot
  const world = new WorldView({}, 1)
  const entities = new Entities(new THREE.Scene())
  entities.setVersion('26.4')
  const viewer = Object.assign(Object.create(Viewer.prototype), { camera: new THREE.PerspectiveCamera(), firstPerson: true })
  let hand
  world.on('entity', entity => entities.update(entity))
  world.on('heldItemModel', packet => { hand = viewer.updateHeldItem(packet) })
  world.listenToBot(bot)
  await hand
  assert.equal(viewer.heldItem.position.x < 0, true)
  assert.ok(viewer.heldItem.getObjectByName('item/light_15'))
  const index = registry.entitiesByName.item.metadataKeys.indexOf('item')
  const dropped = { id: 5, name: 'item', position: pos, metadata: { [index]: slot } }
  bot.emit('entitySpawn', dropped)
  const model = entities.entities[5]
  await model.ready
  assert.ok(model.getObjectByName('item/light_15'))
  slot.components.push({ type: 'block_state', data: { properties: [{ name: 'level', value: '5' }] } })
  bot.emit('entityUpdate', dropped)
  bot.emit('physicsTick')
  await hand
  assert.ok(model.getObjectByName('item/light_05'))
  assert.ok(viewer.heldItem.getObjectByName('item/light_05'))
  bot.emit('entityGone', dropped)
  assert.equal(entities.entities[5], undefined)
  bot.heldItem = null
  bot.emit('heldItemChanged')
  assert.equal(viewer.heldItem, null)
})

test('session registries and dimension changes drive trim, banner and compass targets', async () => {
  const { itemContext } = require('../viewer/lib/itemStack')
  const registry = Object.create(require('minecraft-data')('26.4'))
  registry.serverRegistryEntries = {
    'minecraft:trim_material': [{ key: 'minecraft:quartz' }],
    'minecraft:banner_pattern': [{ key: 'server:pattern', value: { type: 'compound', value: { asset_id: { type: 'string', value: 'minecraft:creeper' } } } }]
  }
  function stack (name, type, data) {
    return describeStack(registry, { itemId: registry.itemsByName[name].id, itemCount: 1, components: [{ type, data }] })
  }
  const armor = stack('diamond_boots', 'trim', { material: { materialId: 0 } })
  assert.equal(armor.components.trim, 'minecraft:quartz')
  const flag = stack('white_banner', 'banner_patterns', { layers: [{ pattern: { patternId: 0 }, colorId: 14 }] })
  assert.deepEqual(flag.components.banner_patterns, [{ pattern: 'creeper', color: 'red' }])
  const target = { x: 0, y: 64, z: -8 }
  const bot = { entity: { position: { x: 0, y: 64, z: 0 } }, game: { dimension: 'overworld', lastDeathLocation: { dimensionName: 'minecraft:the_end', location: target } }, spawnDimension: 'minecraft:the_end', spawnPoint: target }
  const context = () => ({ ...itemContext(bot, bot.entity), randomAngle: 0 })
  const old = await render('recovery_compass', {}, context())
  bot.game.dimension = 'the_end'
  assert.notDeepEqual(await render('recovery_compass', {}, context()), old)
  assert.equal(context().spawn.dimension, bot.spawnDimension)
})

test('all 695 distinct model and special leaves build with their installed textures', async () => {
  const rules = new Map()
  function collect (node) {
    if (!node || typeof node !== 'object') return
    if (node.type === 'minecraft:model' || node.type === 'minecraft:special') {
      rules.set(JSON.stringify(node), node)
    } else {
      for (const child of Object.values(node)) collect(child)
    }
  }
  for (const name of inventory) collect(assets.definitions[name].model)
  assert.equal(rules.size, 695)
  for (const model of rules.values()) {
    await render('leaf', {}, {}, { ...assets, definitions: { leaf: { model } } })
  }
  assert.notDeepEqual(await render('player_head', { profileId: '00000000-0000-0000-0000-000000000001' }), await render('player_head'))
  const poses = await Promise.all(['standing', 'sitting', 'running', 'star'].map(pose =>
    render('copper_golem_statue', { block_state: { copper_golem_pose: pose } })))
  assert.equal(new Set(poses.map(pose => JSON.stringify(pose))).size, 4)
})
