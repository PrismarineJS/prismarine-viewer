// Usage: node viewer/verifyAssets.js [path to the official generated reports]
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')
const { getModelVariants } = require('./lib/models')
const { supportedVersions } = require('./lib/version')
const Block = require('prismarine-block')('26.4')
const data = require('minecraft-data')('26.4')
const root = path.resolve(__dirname, '../public')
const asset = path.join(root, 'textures/26.4')
const states = require(path.join(root, 'blocksStates/26.4.json'))
const bounds = require(path.join(root, 'worldBounds.json'))
const models = require(path.join(asset, 'models.json'))
const coverage = require(path.join(asset, 'coverage.json'))

for (const version of supportedVersions) {
  assert.ok(bounds[version].worldHeight > 0, version)
  const atlas = PNG.sync.read(fs.readFileSync(path.join(root, 'textures', version + '.png')))
  assert.ok(atlas.width >= 16 && atlas.height >= 16)
  assert.ok(fs.statSync(path.join(root, 'blocksStates', version + '.json')).size > 10000)
  assert.ok(fs.statSync(path.join(root, 'textures', version, 'items_textures.json')).size > 100)
}
for (const [name, model] of Object.entries(models)) {
  if (model.parent && !model.parent.includes('builtin/')) assert.ok(models[model.parent.replace(/^minecraft:/, '')], name)
}
for (const [name, state] of Object.entries(states)) {
  for (const variant of [...Object.values(state.variants || {}), ...(state.multipart || []).map(part => part.apply)].flat()) {
    for (const elem of variant.model.elements) {
      for (const face of Object.values(elem.faces)) {
        for (const key of ['u', 'v', 'su', 'sv']) assert.ok(Number.isFinite(face.texture[key]), name + ' ' + key)
      }
    }
  }
}
const items = require(path.join(asset, 'items_textures.json'))
assert.deepEqual(items.map(x => x.name).sort(), data.itemsArray.map(x => x.name).sort())
for (const { name, texture } of items) {
  if (!texture) assert.equal(name, 'air')
  else assert.ok(fs.existsSync(path.join(asset, texture.replace(/^block\//, 'blocks/') + '.png')), name)
}
let totalStates = 0
const reports = process.argv[2]
const blocks = reports && JSON.parse(fs.readFileSync(path.resolve(reports, 'blocks.json')))
for (const { name, minStateId, maxStateId } of data.blocksArray) {
  assert.ok(states[name], name)
  const official = blocks?.['minecraft:' + name].states
  if (official) assert.equal(official.length, maxStateId - minStateId + 1, name)
  for (let id = minStateId; id <= maxStateId; id++) {
    const block = Block.fromStateId(id, 0)
    if (official) {
      const expected = official[id - minStateId]
      assert.equal(id, expected.id)
      for (const [k, v] of Object.entries(expected.properties || {})) assert.equal(String(block.getProperties()[k]), v, name)
    }
    const variants = getModelVariants(block, states)
    // Some multipart definitions legitimately match zero parts, e.g. a fully disconnected multipart block.
    if (states[name].variants && !['air', 'void_air', 'cave_air'].includes(name)) assert.ok(variants.length, name)
    totalStates++
  }
}
if (reports) {
  assert.equal(Object.keys(blocks).length, data.blocksArray.length)
  const registries = JSON.parse(fs.readFileSync(path.resolve(reports, 'registries.json')))
  for (const [kind, entries] of [['item', data.itemsArray], ['entity_type', data.entitiesArray]]) {
    const official = registries['minecraft:' + kind].entries
    assert.equal(Object.keys(official).length, entries.length)
    for (const { name, id } of entries) assert.equal(official['minecraft:' + name].protocol_id, id)
  }
}
console.log(supportedVersions.length + ' version atlases, ' + totalStates + ' block states, ' + items.length + ' items, ' + coverage.entities + ' entity IDs')

// Check colors after chunk serialization, biome lookup, AO and vertex generation.
const { World } = require('./lib/world')
const { getSectionGeometry } = require('./lib/models')
const { Vec3 } = require('vec3')
const world = new World('26.4')
world.biomeColors = require(path.join(asset, 'biomeColors.json'))
const position = new Vec3(8, 4, 8)
for (const [biome, grass, foliage] of [
  ['plains', 0x91bd59, 0x77ab2f],
  ['desert', 0xbfb755, 0xaea42a],
  ['cherry_grove', 0xb6db61, 0xb6db61],
  ['badlands', 0x90814d, 0x9e814d]
]) {
  for (const [name, rgb] of [['grass_block', grass], ['oak_leaves', foliage]]) {
    const chunk = new world.Chunk()
    chunk.setBlockStateId(position, data.blocksByName[name].defaultState)
    chunk.setBiome(position, data.biomesByName[biome].id)
    world.addColumn(0, 0, chunk.toJson())
    const mesh = getSectionGeometry(0, 0, 0, world, states)
    const i = mesh.normals.findIndex((n, index) => index % 3 === 1 && n === 1) - 1
    assert.ok(i >= 0)
    const color = Array.from(mesh.colors.slice(i, i + 3), v => Math.round(v * 255))
    assert.deepEqual(color, [rgb >> 16, rgb >> 8 & 255, rgb & 255], name + ' in ' + biome)
  }
}
