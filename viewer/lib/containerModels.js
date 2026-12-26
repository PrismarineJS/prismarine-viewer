const fs = require('node:fs')
const path = require('node:path')

// The closed chest and shulker box layers use a 64x64 entity sheet with cuboid UVs.
function box (origin, size, u, v) {
  const [w, h, d] = size
  const faces = {}
  for (const [side, x, y, width, height] of [
    ['up', u + d, v, w, d], ['down', u + d + w, v, w, d],
    ['north', u + d, v + d, w, h], ['south', u + 2 * d + w, v + d, w, h],
    ['west', u, v + d, d, h], ['east', u + d + w, v + d, d, h]
  ]) {
    faces[side] = { texture: '#sheet', uv: [x, y, x + width, y + height].map(n => n / 4) }
  }
  return { from: origin, to: origin.map((n, i) => n + size[i]), faces }
}

function addContainers (assets) {
  const generated = []
  const facing = { north: 0, east: 90, south: 180, west: 270 }
  function model (name, sheet, elements) {
    const sprite = 'viewer_' + sheet.replaceAll('/', '_')
    fs.copyFileSync(path.join(assets.directory, 'entity', sheet + '.png'), path.join(assets.directory, 'blocks', sprite + '.png'))
    assets.blocksModels[name] = { textures: { particle: 'block/' + sprite, sheet: 'block/' + sprite }, elements }
    return 'block/' + name
  }
  for (const [name, state] of Object.entries(assets.blocksStates)) {
    if (/^(?:(?:waxed_)?(?:(?:exposed|weathered|oxidized)_)?copper_|ender_|trapped_)?chest$/.test(name)) {
      const variants = {}
      const kind = name.replace(/^waxed_/, '').replace(/_?chest$/, '')
      const skin = kind.endsWith('_copper') ? 'copper_' + kind.split('_')[0] : kind || 'normal'
      for (const half of name === 'ender_chest' ? ['single'] : ['single', 'left', 'right']) {
        const single = half === 'single'
        const x = half === 'left' ? 0 : 1
        const width = single ? 14 : 15
        const sheet = 'chest/' + skin + (single ? '' : '_' + half)
        const ref = model(name + '_' + half, sheet, [
          box([x, 0, 1], [width, 10, 14], 0, 19),
          box([x, 9, 1], [width, 5, 14], 0, 0),
          box([single ? 7 : half === 'left' ? 0 : 15, 7, 0], [single ? 2 : 1, 4, 1], 0, 0)
        ])
        for (const [direction, y] of Object.entries(facing)) {
          const key = 'facing=' + direction + (name === 'ender_chest' ? '' : ',type=' + half)
          variants[key] = { model: ref, y }
        }
      }
      state.variants = variants
    } else if (name === 'shulker_box' || name.endsWith('_shulker_box')) {
      const color = name.replace(/_?shulker_box$/, '')
      const ref = model(name + '_closed', 'shulker/shulker' + (color ? '_' + color : ''), [
        box([0, 0, 0], [16, 8, 16], 0, 28), box([0, 4, 0], [16, 12, 16], 0, 0)
      ])
      state.variants = { 'facing=up': { model: ref }, 'facing=down': { model: ref, x: 180 } }
      for (const [direction, y] of Object.entries(facing)) state.variants['facing=' + direction] = { model: ref, x: 90, y }
    } else continue
    generated.push(name)
  }
  return generated
}

module.exports = { addContainers }
