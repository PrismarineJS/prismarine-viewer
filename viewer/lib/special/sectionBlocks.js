const { simplify } = require('prismarine-nbt')
const frame = new Set(['prismarine', 'prismarine_bricks', 'dark_prismarine', 'sea_lantern'])
const aquatic = new Set(['water', 'bubble_column', 'kelp', 'kelp_plant', 'seagrass', 'tall_seagrass'])

function conduitFrame (world, pos) {
  let count = 0
  for (let x = -2; x <= 2; x++) {
    for (let y = -2; y <= 2; y++) {
      for (let z = -2; z <= 2; z++) {
        const radius = Math.max(Math.abs(x), Math.abs(y), Math.abs(z))
        if (radius <= 1) {
          const b = world.getBlock(pos.offset(x, y, z))
          if (!b || !(aquatic.has(b.name) || b.getProperties().waterlogged)) return 0
        } else if ((!x || !y || !z) && frame.has(world.getBlock(pos.offset(x, y, z))?.name)) count++
      }
    }
  }
  return count
}

function placement (world, pos, block, kind) {
  const column = world.getColumn(Math.floor(pos.x / 16) * 16, Math.floor(pos.z / 16) * 16)
  const tag = column.getBlockEntity({ x: pos.x & 15, y: pos.y, z: pos.z & 15 })
  const entry = { kind, name: block.name, x: pos.x, y: pos.y, z: pos.z, props: block.getProperties(), nbt: tag?.type ? simplify(tag) : tag || {} }
  if (kind === 'conduit') entry.frame = conduitFrame(world, pos)
  if (kind === 'end_gateway') {
    const steps = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
    entry.faces = steps.flatMap((step, i) => {
      const neighbor = world.getBlock(pos.offset(...step))
      return neighbor && !neighbor.transparent && neighbor.isCube ? [] : [i]
    })
  }
  return entry
}

module.exports = { placement }
