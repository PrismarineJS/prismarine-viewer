const { simplify } = require('../special/tag')
const { describeStack, itemContext } = require('../itemStack')
const { specials: names } = require('./specialCatalog')
const { getVersion } = require('../version')

const spawnData = new WeakMap()
const observed = new WeakMap()

// Mineflayer exposes spawn position and type, but discards the falling block's state ID.
function observeSpawnData (bot) {
  if (getVersion(bot.version) !== '26.4' || !bot._client) return () => {}
  let record = observed.get(bot)
  if (!record) {
    const capture = packet => {
      const entity = bot.entities[packet.entityId]
      if (entity && names.has(entity.name)) spawnData.set(entity, packet.objectData)
    }
    bot._client.on('spawn_entity', capture)
    record = { capture, users: 0 }
    observed.set(bot, record)
  }
  record.users++
  return () => {
    if (--record.users === 0) {
      bot._client.removeListener('spawn_entity', record.capture)
      observed.delete(bot)
    }
  }
}

function blockInfo (registry, state) {
  if (state == null) return undefined
  const block = registry.blocksByStateId[state]
  if (!block) return undefined
  let offset = state - block.minStateId
  const properties = {}
  for (let i = block.states.length - 1; i >= 0; i--) {
    const prop = block.states[i]
    const index = offset % prop.num_values
    properties[prop.name] = prop.values ? prop.values[index] : prop.type === 'bool' ? !index : index
    offset = Math.floor(offset / prop.num_values)
  }
  return { name: block.name, properties }
}

function entityVisual (bot, e) {
  if (getVersion(bot.version) !== '26.4' || !names.has(e.name)) return {}
  const registry = bot.registry
  const keys = registry.entitiesByName[e.name].metadataKeys
  const value = name => e.metadata?.[keys.indexOf(name)]
  const lookup = (key, id) => (registry.serverRegistryEntries?.['minecraft:' + key] || registry.loginPacket?.dimensionCodec?.['minecraft:' + key]?.entries)?.[id]
  const visual = {}
  for (const key of ['baby', 'variant', 'weather_state', 'armadillo_state', 'is_active', 'fuel', 'has_left_horn', 'has_right_horn', 'show_bottom', 'beam_target', 'direction', 'rotation', 'translation', 'scale', 'left_rotation', 'right_rotation', 'billboard_render_constraints', 'text_opacity', 'background_color', 'style_flags', 'line_width', 'radius', 'waiting', 'particle', 'fuse', 'display_offset']) {
    if (value(key) !== undefined) visual[key] = value(key)
  }
  const stack = value('item') ?? value('item_stack')
  if (stack?.itemCount) {
    visual.itemStack = describeStack(registry, stack)
    visual.item = visual.itemStack?.name
    const modes = ['none', 'thirdperson_lefthand', 'thirdperson_righthand', 'firstperson_lefthand', 'firstperson_righthand', 'head', 'gui', 'ground', 'fixed', 'on_shelf']
    const needle = ['clock', 'compass', 'recovery_compass'].includes((visual.itemStack?.components?.item_model || visual.item || '').replace(/^minecraft:/, ''))
    visual.itemContext = { ...(needle ? itemContext(bot, e) : {}), display: e.name.includes('item_frame') ? 'fixed' : modes[value('item_display')] || 'none' }
  }
  if (e.name === 'frog' || e.name === 'zombie_nautilus') {
    visual.skin = lookup(e.name + '_variant', value('variant'))?.key?.split(':')[1]
  }
  if (e.name === 'painting') {
    const holder = value('painting_variant')
    const entry = lookup('painting_variant', holder?.variantId ?? 0)
    const painting = holder?.variantData ?? (entry?.value?.type ? simplify(entry.value) : entry?.value)
    if (painting) visual.painting = { id: painting.assetId ?? painting.asset_id, width: painting.width, height: painting.height }
  }
  if (e.name === 'text_display' && value('text')) visual.text = simplify(value('text'))
  const block = e.name === 'falling_block' ? spawnData.get(e) : value('block_state') ?? (value('custom_display_block') || undefined)
  if (block != null) visual.block = blockInfo(registry, block)
  return { visual }
}

module.exports = { names, entityVisual, observeSpawnData }
