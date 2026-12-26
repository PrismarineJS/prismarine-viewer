const models = require('./26.4.json')

function bone (name, pivot, origin, size, uv) {
  return { name, pivot, cubes: [{ origin, size, uv }] }
}

const adult = [
  bone('head', [0, 24, 0], [-4, 24, -4], [8, 8, 8], [0, 0]),
  bone('body', [0, 24, 0], [-4, 12, -2], [8, 12, 4], [16, 16]),
  bone('rightArm', [-5, 22, 0], [-8, 12, -2], [4, 12, 4], [40, 16]),
  bone('leftArm', [5, 22, 0], [4, 12, -2], [4, 12, 4], [32, 48]),
  bone('rightLeg', [-2, 12, 0], [-4, 0, -2], [4, 12, 4], [0, 16]),
  bone('leftLeg', [2, 12, 0], [0, 0, -2], [4, 12, 4], [16, 48])
]
adult[0].cubes.push({ ...adult[0].cubes[0], uv: [32, 0], inflate: 0.5 })
for (const part of adult) {
  // Both layers share bones so walk animations move the outer clothing with the limbs.
  part.cubes.push(...part.cubes.map(c => ({ ...c, uv: [c.uv[0], c.uv[1] + 64], inflate: (c.inflate || 0) + 0.25 })))
}
const baby = [
  bone('head', [0, 8.75, 0], [-3, 9, -3], [6, 6, 6], [3, 3]),
  bone('body', [0, 6.5, 0], [-2, 4, -1], [4, 5, 2], [16, 16]),
  bone('rightArm', [-3, 8.5, 0], [-4, 4, -1], [2, 5, 2], [36, 16]),
  bone('leftArm', [3, 8.5, 0], [2, 4, -1], [2, 5, 2], [28, 16]),
  bone('rightLeg', [-1, 4, 0], [-2, 0, -1], [2, 4, 2], [8, 16]),
  bone('leftLeg', [1, 4, 0], [0, 0, -1], [2, 4, 2], [0, 16])
]
baby[0].cubes.push({ origin: [-3, 8.9, -3], size: [6, 6, 6], uv: [35, 3], inflate: 0.25 })
module.exports = {
  ...models,
  frostbite: { geometry: { default: { texturewidth: 64, textureheight: 128, bones: adult } }, textures: { default: 'textures/entity/zombie/frostbite_layers' } },
  frostbite_baby: { geometry: { default: { texturewidth: 64, textureheight: 64, bones: baby } }, textures: { default: 'textures/entity/zombie/frostbite_baby' } }
}
