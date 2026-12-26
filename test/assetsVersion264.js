const assert = require('node:assert/strict')
const { Vec3 } = require('vec3')
const { World } = require('../viewer/lib/world')
const { getSectionGeometry } = require('../viewer/lib/models')

// 26.4.1 changed no client assets, so a section must mesh exactly as it does on 26.4.
function mesh (version) {
  const { blocksByName, biomesByName } = require('minecraft-data')(version)
  const chunk = new (require('prismarine-chunk')(version))()
  for (const [x, name] of ['grass_block', 'oak_leaves', 'water'].entries()) {
    const pos = new Vec3(x * 2 + 1, -60, 1)
    chunk.setBlockStateId(pos, blocksByName[name].defaultState)
    chunk.setBiome(pos, biomesByName.swamp.id)
  }
  const world = new World(version)
  world.addColumn(0, 0, chunk.toJson())
  return getSectionGeometry(0, -64, 0, world, require('../public/blocksStates/26.4.json'))
}

const expected = mesh('26.4')
assert.ok(expected.positions.length > 0)
assert.deepEqual(mesh('26.4.1').colors, expected.colors)
assert.deepEqual(mesh('26.4.1'), expected)
console.log('A 26.4.1 section meshes with the 26.4 tints and models')
