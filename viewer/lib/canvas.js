function createCanvas (width, height) {
  if (typeof document === 'undefined') return require('canvas').createCanvas(width, height)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

module.exports = { createCanvas }
