const { short, turn } = require('./itemRules')
const dynamicItems = new Set(require('./dynamicItems.json'))
const dyeNames = 'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ')

function describeStack (registry, slot) {
  const base = registry.items[slot?.itemId ?? slot?.type]
  if (!base || (slot.itemCount ?? slot.count) <= 0) return
  const raw = Object.fromEntries((slot.components || []).map(c => [short(c.type), c.data]))
  const defaults = base.components || {}
  function component (key) {
    if (Object.hasOwn(raw, key)) return raw[key]
    if ((slot.removeComponents || slot.removedComponents || []).some(c => short(c.type ?? c) === key)) return
    return defaults['minecraft:' + key]
  }
  function holder (key, holder, index, inline) {
    if (typeof holder === 'string') return holder
    if (!holder) return
    const id = 'minecraft:' + key
    const entries = registry.serverRegistryEntries?.[id] || registry.loginPacket?.dimensionCodec?.[id]?.entries
    return entries?.[holder[index]]?.key ?? holder.data?.[inline]
  }
  const itemName = i => registry.items[i?.itemId]?.name
  const trim = component('trim')
  const props = component('block_state')
  const lodestone = component('lodestone_tracker')?.globalPosition
  const decorations = component('pot_decorations')
  const skin = component('profile')
  let skinUrl
  if (skin?.properties) {
    const textures = skin.properties.find(p => p.name === 'textures')
    try {
      const url = textures && JSON.parse(Buffer.from(textures.value, 'base64').toString()).textures?.SKIN?.url
      if (/^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/.test(url)) skinUrl = url
    } catch {}
  }
  return { name: base.name, components: {
    item_model: component('item_model'),
    damage: component('damage'), max_damage: component('max_damage'), dyed_color: component('dyed_color'),
    trim: holder('trim_material', trim?.material, 'materialId', 'assetBase'),
    block_state: Array.isArray(props?.properties) ? Object.fromEntries(props.properties.map(p => [p.name, p.value])) : props,
    charged_projectiles: component('charged_projectiles')?.projectiles?.map(itemName),
    lodestone_tracker: lodestone ? { dimension: lodestone.dimensionName, ...lodestone.location } : component('lodestone_tracker'),
    pot_decorations: decorations && Object.fromEntries(Object.entries(decorations).map(([side, i]) => [side, itemName(i)])),
    base_color: dyeNames[component('base_color')] ?? component('base_color'),
    banner_patterns: component('banner_patterns')?.layers?.map(({ pattern, colorId }) => ({
      pattern: short(holder('banner_pattern', pattern, 'patternId', 'assetId')), color: dyeNames[colorId]
    })),
    skinUrl, profileId: skin?.uuid || skin?.id
  } }
}

function supportsItem (stack) {
  return dynamicItems.has(short(stack?.components?.item_model || stack?.name)) ||
    (stack?.components?.item_model && short(stack.components.item_model) !== stack.name)
}

function itemContext (bot, entity) {
  const dimension = bot.game?.dimension
  const death = bot.game?.lastDeathLocation
  const time = bot.time?.timeOfDay || 0
  const day = turn(time / 24000 - 0.25)
  const sunAngle = (2 * day + (1 - Math.cos(day * Math.PI)) / 2) / 3
  return {
    dimension: dimension?.includes(':') ? dimension : 'minecraft:' + (dimension || 'overworld'),
    sunAngle, spawn: bot.spawnPoint && { ...bot.spawnPoint, dimension: bot.spawnDimension || 'minecraft:overworld' },
    tick: Number(bot.time?.age ?? time), localPlayer: entity === bot.entity,
    death: death && { dimension: death.dimensionName, ...death.location }, position: entity?.position,
    heading: 180 - (entity?.yaw || 0) * 180 / Math.PI,
    randomAngle: turn((bot.time?.age || time) * 0.173 + (entity?.id || 0) * 0.371)
  }
}

module.exports = { describeStack, supportsItem, itemContext }
