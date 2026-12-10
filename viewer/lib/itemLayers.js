const fs = require('node:fs')
const path = require('node:path')
const { PNG } = require('pngjs')

function flattenItem (directory, name, layers, tints) {
  const images = layers.map(layer => PNG.sync.read(fs.readFileSync(path.join(directory, layer.replace(/^item\//, 'items/') + '.png'))))
  const width = Math.max(...images.map(image => image.width))
  const result = new PNG({ width, height: width })
  for (const [index, image] of images.entries()) {
    const tint = tints?.[index]
    let color = tint?.value ?? tint?.default ?? 0xffffff
    if (tint?.type === 'minecraft:grass') {
      const grass = PNG.sync.read(fs.readFileSync(path.join(directory, 'colormap/grass.png')))
      const x = Math.floor((1 - tint.temperature) * 255)
      const y = Math.floor((1 - tint.temperature * tint.downfall) * 255)
      color = grass.data.readUIntBE(4 * (256 * y + x), 3)
    }
    const channels = [color >> 16 & 255, color >> 8 & 255, color & 255]
    for (let y = 0; y < width; y++) {
      for (let x = 0; x < width; x++) {
        const src = 4 * (Math.floor(y * Math.min(image.width, image.height) / width) * image.width + Math.floor(x * image.width / width))
        const dest = 4 * (y * width + x)
        const alpha = image.data[src + 3] / 255
        if (!alpha) continue
        const background = result.data[dest + 3] / 255 * (1 - alpha)
        for (let c = 0; c < 3; c++) result.data[dest + c] = Math.round((image.data[src + c] * channels[c] / 255 * alpha + result.data[dest + c] * background) / (alpha + background))
        result.data[dest + 3] = Math.round(255 * (alpha + background))
      }
    }
  }
  const folder = path.join(directory, 'items/viewer')
  fs.mkdirSync(folder, { recursive: true })
  fs.writeFileSync(path.join(folder, name + '.png'), PNG.sync.write(result))
  return 'items/viewer/' + name
}

module.exports = { flattenItem }
