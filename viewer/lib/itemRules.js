const short = name => typeof name === 'string' ? name.replace(/^minecraft:/, '') : name
const turn = x => ((x % 1) + 1) % 1

function value (rule, stack, ctx) {
  const c = stack.components || {}
  const wobble = (key, angle, decay) => ctx.wobble && rule.wobble !== false ? ctx.wobble(key, angle, decay, ctx.tick) : angle
  switch (short(rule.property)) {
    case 'display_context': return ctx.display || 'ground'
    case 'context_dimension': return ctx.dimension
    case 'using_item': return !!ctx.using
    case 'fishing_rod/cast': return !!ctx.cast
    case 'broken': return c.max_damage > 0 && c.damage >= c.max_damage - 1
    case 'has_component': return c[short(rule.component)] != null
    case 'bundle/has_selected_item': return !!ctx.selected
    case 'block_state': return c.block_state?.[rule.block_state_property]
    case 'charge_type': return c.charged_projectiles?.length ? (c.charged_projectiles.some(x => x === 'firework_rocket') ? 'rocket' : 'arrow') : 'none'
    case 'trim_material': return c.trim
    case 'local_time': {
      const date = ctx.date || new Date()
      return String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0')
    }
    case 'use_duration': return ctx.using ? (rule.remaining ? ctx.useRemaining : ctx.useTicks) || 0 : 0
    case 'use_cycle': return ctx.using ? (ctx.useRemaining || 0) % (rule.period || 1) : 0
    case 'crossbow/pull': return ctx.using ? (ctx.useTicks || 0) / (ctx.chargeDuration || 25) : 0
    case 'time': return wobble('time', rule.source === 'daytime' ? ctx.sunAngle || 0 : ctx.randomAngle || 0, 0.9)
    case 'compass': {
      const target = rule.target === 'lodestone' ? c.lodestone_tracker : rule.target === 'spawn' ? ctx.spawn : ctx.death
      if (!target || !ctx.position || (target.dimension && target.dimension !== ctx.dimension)) return wobble('untargeted', ctx.randomAngle || 0, 0.8)
      const dx = target.x + 0.5 - ctx.position.x
      const dz = target.z + 0.5 - ctx.position.z
      const dy = (target.y ?? 0) + 0.5 - (ctx.position.y ?? 0)
      if (dx * dx + dy * dy + dz * dz < 1e-5) return wobble('untargeted', ctx.randomAngle || 0, 0.8)
      const angle = 0.75 - (ctx.heading || 0) / 360
      return turn(Math.atan2(dz, dx) / (2 * Math.PI) + (ctx.localPlayer ? wobble('heading', angle, 0.8) : angle))
    }
    default: throw Error('Unknown item model property ' + rule.property)
  }
}

function resolveItem (definitions, stack, ctx = {}) {
  const leaves = []
  function walk (rule, item, transforms) {
    if (!rule) return
    if (rule.transformation) transforms = [...transforms, rule.transformation]
    switch (short(rule.type)) {
      case 'model':
      case 'special':
        leaves.push({ rule, item, transforms })
        break
      case 'empty': break
      case 'composite':
        for (const part of rule.models) walk(part, item, transforms)
        break
      case 'condition':
        walk(value(rule, item, ctx) ? rule.on_true : rule.on_false, item, transforms)
        break
      case 'select': {
        const selected = value(rule, item, ctx)
        const match = rule.cases.find(c => [].concat(c.when).includes(selected))
        walk(match?.model || rule.fallback, item, transforms)
        break
      }
      case 'range_dispatch': {
        const n = value(rule, item, ctx) * (rule.scale ?? 1)
        let model = rule.fallback
        for (const entry of rule.entries) {
          if (entry.threshold > n) break
          model = entry.model
        }
        walk(model, item, transforms)
        break
      }
      case 'bundle/selected_item':
        if (ctx.selected && item !== ctx.selected) walk(definitions[short(ctx.selected.components?.item_model || ctx.selected.name)]?.model, ctx.selected, transforms)
        break
      default: throw Error('Unknown item model type ' + rule.type)
    }
  }
  walk(definitions[short(stack.components?.item_model || stack.name)]?.model, stack, [])
  return leaves
}

function resolveModel (models, name, cache) {
  name = short(name)
  if (cache.has(name)) return cache.get(name)
  const model = models[name] || {}
  const parent = model.parent ? resolveModel(models, model.parent, cache) : {}
  const result = { ...parent, ...model, textures: { ...parent.textures, ...model.textures }, display: { ...parent.display, ...model.display } }
  cache.set(name, result)
  return result
}

function sprite (model, ref) {
  const seen = new Set()
  while (typeof ref === 'string' && ref.startsWith('#') && !seen.has(ref)) {
    seen.add(ref)
    ref = model.textures[ref.slice(1)]
  }
  return short(ref?.sprite || ref)?.replace(/^item\//, 'items/').replace(/^block\//, 'blocks/')
}

module.exports = { resolveItem, resolveModel, sprite, short, turn }
