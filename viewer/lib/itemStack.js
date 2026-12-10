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
    const entry = entries?.[holder[index]]
    if (key === 'banner_pattern' && entry?.value) {
      return entry.value.value?.asset_id?.value ?? entry.value.asset_id ?? entry.key
    }
    return entry?.key ?? holder.data?.[inline]
  }
  const itemName = i => registry.items[i?.itemId]?.name
  const trim = component('trim')
  const props = component('block_state')
  const lodestone = component('lodestone_tracker')?.globalPosition
  const decorations = component('pot_decorations')
  function potFace (stack) {
    if (stack?.itemId == null) return stack
    const face = { id: itemName(stack) }
    const key = 'provides_pottery_pattern'
    const override = stack.components?.find(c => short(c.type) === key)
    if (override) {
      const id = 'minecraft:decorated_pot_pattern'
      const entries = registry.serverRegistryEntries?.[id] || registry.loginPacket?.dimensionCodec?.[id]?.entries
      const entry = entries?.[override.data]
      const asset = entry?.value?.value?.asset_id?.value ?? entry?.value?.asset_id
      face.components = { ['minecraft:' + key]: asset ? { asset_id: asset } : entry?.key }
    }
    if (stack.removeComponents?.some(c => short(c.type ?? c) === key)) face.components = { ['!minecraft:' + key]: {} }
    return face
  }
  const skin = component('profile')
  let skinUrl
  if (skin?.properties) {
    const textures = skin.properties.find(p => p.name === 'textures')
    try {
      const url = textures && JSON.parse(Buffer.from(textures.value, 'base64').toString()).textures?.SKIN?.url
      if (/^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]+$/.test(url)) skinUrl = url
    } catch {}
  }
  return {
    name: base.name,
    components: {
      item_model: component('item_model'),
      damage: component('damage'),
      max_damage: component('max_damage'),
      dyed_color: component('dyed_color'),
      trim: holder('trim_material', trim?.material, 'materialId', 'assetBase'),
      block_state: Array.isArray(props?.properties) ? Object.fromEntries(props.properties.map(p => [p.name, p.value])) : props,
      charged_projectiles: component('charged_projectiles')?.projectiles?.map(itemName),
      lodestone_tracker: lodestone ? { dimension: lodestone.dimensionName, ...lodestone.location } : component('lodestone_tracker'),
      pot_decorations: decorations && Object.fromEntries(Object.entries(decorations).map(([side, stack]) => [side, potFace(stack)])),
      base_color: dyeNames[component('base_color')] ?? component('base_color'),
      banner_patterns: component('banner_patterns')?.layers?.map(({ pattern, colorId }) => ({
        pattern: short(holder('banner_pattern', pattern, 'patternId', 'assetId')), color: dyeNames[colorId]
      })),
      skinUrl,
      profileId: skin?.uuid || skin?.id,
      skinBody: skin?.skinPatch?.body
    }
  }
}

function supportsItem (stack) {
  return dynamicItems.has(short(stack?.components?.item_model || stack?.name)) ||
    (stack?.components?.item_model && short(stack.components.item_model) !== stack.name)
}

// Control points of minecraft:visual/sun_angle in the 26.4 day timeline.
function sunAngleAt (time) {
  const t = turn(time / 24000 - 0.25)
  const bezier = (x, p, q) => 3 * (1 - x) * x * ((1 - x) * p + x * q) + x ** 3
  let low = 0
  let high = 1
  for (let i = 0; i < 20; i++) {
    const mid = (low + high) / 2
    if (bezier(mid, 0.362, 0.638) < t) low = mid
    else high = mid
  }
  return bezier((low + high) / 2, 0.241, 0.759)
}

function itemContext (bot, entity) {
  const dimension = bot.game?.dimension
  const death = bot.game?.lastDeathLocation
  const time = bot.time?.timeOfDay || 0
  const tick = Number(bot.time?.age ?? time)
  return {
    dimension: dimension?.includes(':') ? dimension : 'minecraft:' + (dimension || 'overworld'),
    sunAngle: sunAngleAt(time),
    spawn: bot.spawnPoint && { ...bot.spawnPoint, dimension: bot.spawnDimension || 'minecraft:overworld' },
    tick,
    localPlayer: entity === bot.entity,
    death: death && { dimension: death.dimensionName, ...death.location },
    position: entity?.position,
    heading: 180 - (entity?.yaw || 0) * 180 / Math.PI,
    randomAngle: Math.random()
  }
}

module.exports = { describeStack, supportsItem, itemContext }
