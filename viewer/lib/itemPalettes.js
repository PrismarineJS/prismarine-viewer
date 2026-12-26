const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')
const { short } = require('./itemRules')

function writeItemPalettes (directory, atlas) {
  const read = name => PNG.sync.read(fs.readFileSync(path.join(directory, name + '.png')))
  for (const source of atlas.sources) {
    if (short(source.type) !== 'paletted_permutations') continue
    const palette = read('palettes/' + short(source.palette_key))
    for (const name of source.textures.map(short)) {
      const original = read(name)
      for (const [suffix, key] of Object.entries(source.permutations)) {
        const replacement = read('palettes/' + short(key))
        const colors = new Map()
        for (let i = 0; i < palette.data.length; i += 4) {
          if (palette.data[i + 3]) colors.set(palette.data.readUIntBE(i, 3), replacement.data.readUInt32BE(i))
        }
        const image = new PNG({ width: original.width, height: original.height })
        original.data.copy(image.data)
        for (let i = 0; i < image.data.length; i += 4) {
          const color = colors.get(image.data.readUIntBE(i, 3))
          if (color === undefined) continue
          image.data.writeUIntBE(color >>> 8, i, 3)
          image.data[i + 3] = Math.floor(image.data[i + 3] * (color & 255) / 255)
        }
        fs.writeFileSync(path.join(directory, name + '_' + suffix + '.png'), PNG.sync.write(image))
      }
    }
  }
}

module.exports = { writeItemPalettes }
