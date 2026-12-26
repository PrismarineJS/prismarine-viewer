const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')

function biomeColors (directory, biomes) {
  const result = {}
  for (const kind of ['grass', 'foliage', 'dry_foliage']) {
    const map = PNG.sync.read(fs.readFileSync(path.join(directory, 'colormap', kind + '.png')))
    result[kind] = {}
    for (const [name, biome] of Object.entries(biomes)) {
      const clamp = value => Math.min(1, Math.max(0, Math.fround(value)))
      const temperature = clamp(biome.temperature)
      const rainfall = clamp(biome.downfall)
      const x = Math.floor(255 * (1 - temperature))
      const y = Math.floor(255 * (1 - temperature * rainfall))
      const override = biome.effects[kind + '_color']
      let rgb = override ? parseInt(override.slice(1), 16) : map.data.readUIntBE(4 * (y * 256 + x), 3)
      if (kind === 'grass') {
        if (biome.effects.grass_color_modifier === 'dark_forest') rgb = ((rgb & 0xfefefe) + 0x28340a) >> 1
        // Vanilla alternates two swamp colors using position noise. Use the majority color.
        if (biome.effects.grass_color_modifier === 'swamp') rgb = 0x6a7039
      }
      result[kind][name] = [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255].map(v => v / 255)
    }
  }
  return result
}

module.exports = { biomeColors }
