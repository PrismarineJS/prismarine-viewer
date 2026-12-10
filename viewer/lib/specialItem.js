const THREE = require('three')
const { potTexture } = require('./special/potTexture')
const { makeLayer } = require('./special/layerMesh')
const { short } = require('./itemRules')

const dye = { white: 0xf9fffe, orange: 0xf9801d, magenta: 0xc74ebd, light_blue: 0x3ab3da, yellow: 0xfed83d, lime: 0x80c71f, pink: 0xf38baa, gray: 0x474f52, light_gray: 0x9d9d97, cyan: 0x169c9c, purple: 0x8932b8, blue: 0x3c44aa, brown: 0x835432, green: 0x5e7c16, red: 0xb02e26, black: 0x1d1d21 }
const heads = {
  creeper: ['mob', 'creeper/creeper'],
  skeleton: ['mob', 'skeleton/skeleton'],
  wither_skeleton: ['mob', 'skeleton/wither_skeleton'],
  zombie: ['humanoid', 'zombie/zombie'],
  piglin: ['piglin', 'piglin/piglin'],
  dragon: ['dragon', 'enderdragon/dragon']
}
const tex = name => 'textures/26.4/entity/' + name + '.png'

function headSkin (components) {
  const patch = short(components.skinBody)
  if (patch && /^entity\/player\/(slim|wide)\/[a-z_]+$/.test(patch)) return patch.slice(7)
  const words = components.profileId?.replace(/-/g, '').match(/^[a-f0-9]{32}$/i)
  if (!words) return 'player/slim/steve'
  const hash = words[0].match(/.{8}/g).reduce((n, word) => n ^ parseInt(word, 16), 0)
  const index = ((hash % 18) + 18) % 18
  const names = ['alex', 'ari', 'efe', 'kai', 'makena', 'noor', 'steve', 'sunny', 'zuri']
  return 'player/' + (index < 9 ? 'slim/' : 'wide/') + names[index % 9]
}

async function specialItem (spec, c, assets, material) {
  const group = new THREE.Group()
  group.scale.setScalar(1 / 16)
  const layers = await assets.specialLayers()
  async function mat (name, color) {
    const url = name.startsWith('http') ? name : tex(name)
    return material(await assets.texture(url), color)
  }
  function add (key, material) {
    if (!layers[key]) throw Error('Missing special item layer ' + key)
    const part = makeLayer(layers[key], material)
    group.add(part)
    return part
  }
  async function patterns (kind, key, baseColor) {
    const masks = [{ pattern: 'base', color: baseColor }, ...(c.banner_patterns || []).slice(0, 16)]
    const layers = await Promise.all(masks.filter(m => m.pattern && Object.hasOwn(dye, m.color)).map(async ({ pattern, color }) => mat(kind + '/' + pattern, dye[color])))
    for (const [i, layer] of layers.entries()) {
      layer.polygonOffset = true
      layer.polygonOffsetFactor = layer.polygonOffsetUnits = -1 - i
      const part = add(key, layer)
      part.traverse(o => { o.renderOrder = 1 + i })
      const handle = part.getObjectByName('handle')
      if (handle) handle.visible = false
    }
  }
  switch (short(spec.type)) {
    case 'shield': {
      const decorated = !!c.base_color || !!c.banner_patterns?.length
      add('shield', await mat('shield/shield_base' + (decorated ? '' : '_nopattern')))
      if (decorated) await patterns('shield', 'shield', c.base_color || 'white')
      break
    }
    case 'banner':
      add('banner_standing', await mat('banner/banner_base'))
      add('banner_flag_standing', await mat('banner/banner_base'))
      await patterns('banner', 'banner_flag_standing', spec.color)
      break
    case 'chest':
      add('chest_single', await mat('chest/' + short(spec.texture)))
      break
    case 'shulker_box':
      add('shulker_box', await mat('shulker/' + short(spec.texture)))
      break
    case 'trident':
      add('trident', await mat('trident/trident'))
      break
    case 'conduit':
      add('conduit_shell', await mat('conduit/base'))
      break
    case 'head': {
      const [key, sheet] = heads[spec.kind]
      add('skull_' + key, await mat(sheet))
      break
    }
    case 'player_head': {
      const fallback = headSkin(c)
      const skin = c.skinUrl && !c.skinBody ? await mat(c.skinUrl).catch(() => mat(fallback)) : await mat(fallback)
      add('skull_humanoid', skin)
      break
    }
    case 'copper_golem_statue':
      add('statue_' + spec.pose, await mat(short(spec.texture).replace(/^textures\/entity\//, '').replace(/\.png$/, '')))
      break
    case 'decorated_pot': {
      add('pot_base', await mat('decorated_pot/decorated_pot_base'))
      const sides = {}
      for (const side of ['back', 'left', 'right', 'front']) {
        const item = c.pot_decorations?.[side]
        const name = potTexture(item, layers.pot_sides.decorations)
        sides[side] = await mat('decorated_pot/' + name)
      }
      add('pot_sides', side => sides[side])
      break
    }
    default: throw Error('Unknown special item renderer ' + spec.type)
  }
  return group
}
module.exports = { specialItem }
