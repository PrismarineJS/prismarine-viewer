function potTexture (stack, catalog) {
  const id = typeof stack === 'string' ? stack : stack?.id
  const components = stack?.components || {}
  const key = 'minecraft:provides_pottery_pattern'
  const pattern = components[key] ?? components.provides_pottery_pattern ?? catalog.items[id?.replace(/^minecraft:/, '')]
  const asset = typeof pattern === 'string' ? catalog.patterns[pattern.replace(/^minecraft:/, '')] : pattern?.asset_id
  return asset && !Object.hasOwn(components, '!' + key) ? asset.replace(/^minecraft:/, '') : 'decorated_pot_side'
}

module.exports = { potTexture }
