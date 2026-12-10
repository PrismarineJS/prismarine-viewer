const { reader } = require('./readLayer')

function blockLayers (zip) {
  const read = reader(zip)
  const object = 'net/minecraft/client/model/object/'
  const renderer = 'net/minecraft/client/renderer/blockentity/'
  const statues = 'net/minecraft/client/model/animal/golem/CopperGolemModel'
  const entries = {
    statue_standing: [statues, 'createBodyLayer'],
    statue_sitting: [statues, 'createSittingPoseBodyLayer'],
    statue_running: [statues, 'createRunningPoseBodyLayer'],
    statue_star: [statues, 'createStarPoseBodyLayer'],
    skull_dragon: [object + 'skull/DragonHeadModel', 'createHeadLayer'],
    skull_piglin: [object + 'skull/PiglinHeadModel', 'createHeadModel'],
    skull_mob: [object + 'skull/SkullModel', 'createMobHeadLayer'],
    skull_humanoid: [object + 'skull/SkullModel', 'createHumanoidHeadLayer'],
    banner_standing: [object + 'banner/BannerModel', 'createBodyLayer', [true]],
    banner_wall: [object + 'banner/BannerModel', 'createBodyLayer', [false]],
    banner_flag_standing: [object + 'banner/BannerFlagModel', 'createFlagLayer', [true]],
    banner_flag_wall: [object + 'banner/BannerFlagModel', 'createFlagLayer', [false]],
    conduit_shell: [renderer + 'ConduitRenderer', 'createShellLayer'],
    conduit_cage: [renderer + 'ConduitRenderer', 'createCageLayer'],
    conduit_wind: [renderer + 'ConduitRenderer', 'createWindLayer'],
    conduit_eye: [renderer + 'ConduitRenderer', 'createEyeLayer'],
    pot_base: [renderer + 'DecoratedPotRenderer', 'createBaseLayer'],
    pot_sides: [renderer + 'DecoratedPotRenderer', 'createSidesLayer'],
    shield: [object + 'equipment/ShieldModel', 'createLayer'],
    trident: [object + 'projectile/TridentModel', 'createLayer'],
    chest_single: [object + 'chest/ChestModel', 'createSingleBodyLayer'],
    shulker_box: ['net/minecraft/client/model/monster/shulker/ShulkerModel', 'createBoxLayer']
  }
  const result = {}
  for (const [key, spec] of Object.entries(entries)) {
    try {
      const layer = read(...spec)
      result[key] = layer.width ? layer : { width: 64, height: 64, root: layer.root }
    } catch (error) { throw Error('Cannot build ' + key + ': ' + error.message, { cause: error }) }
  }
  const patterns = {}
  for (const entry of zip.getEntries()) {
    const id = /^data\/minecraft\/decorated_pot_pattern\/(.+)\.json$/.exec(entry.entryName)
    if (id) patterns[id[1]] = JSON.parse(entry.getData()).asset_id
  }
  const items = {}
  for (const item of require('minecraft-data')('26.4').itemsArray) {
    const pattern = item.components?.['minecraft:provides_pottery_pattern']
    if (pattern) items[item.name] = pattern
  }
  result.pot_sides.decorations = { patterns, items }
  return result
}
module.exports = { blockLayers }
