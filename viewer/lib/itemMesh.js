const THREE = require('three')
const { resolveItem, resolveModel, sprite, short, turn } = require('./itemRules')
const { specialItem } = require('./specialItem')

const radians = Math.PI / 180
const sides = ['east', 'west', 'up', 'down', 'south', 'north']
const file = ref => 'textures/26.4/' + ref + '.png'

function material (map, color = 0xffffff) {
  map.magFilter = map.minFilter = THREE.NearestFilter
  return new THREE.MeshLambertMaterial({ map, color: color & 0xffffff, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide })
}

function defaultUv (side, a, b) {
  switch (side) {
    case 'east': return [16 - b[2], 16 - b[1], 16 - a[2], 16 - a[1]]
    case 'west': return [a[2], 16 - b[1], b[2], 16 - a[1]]
    case 'up': return [a[0], a[2], b[0], b[2]]
    case 'down': return [a[0], 16 - b[2], b[0], 16 - a[2]]
    case 'south': return [a[0], 16 - b[1], b[0], 16 - a[1]]
    case 'north': return [16 - b[0], 16 - b[1], 16 - a[0], 16 - a[1]]
  }
}

async function elementMesh (elem, model, assets) {
  const size = elem.to.map((n, i) => (n - elem.from[i]) / 16)
  const geom = new THREE.BoxGeometry(...size)
  const materials = await Promise.all(sides.map(async (side, i) => {
    const face = elem.faces[side]
    if (!face) return new THREE.MeshBasicMaterial({ visible: false })
    const [u, v, U, V] = face.uv || defaultUv(side, elem.from, elem.to)
    const corners = [[u, v], [U, v], [U, V], [u, V]]
    const order = [0, 1, 3, 2]
    for (let j = 0; j < 4; j++) {
      const [x, y] = corners[(order[j] + (face.rotation || 0) / 90) % 4]
      geom.attributes.uv.setXY(4 * i + j, x / 16, 1 - y / 16)
    }
    return material(await assets.texture(file(sprite(model, face.texture))))
  }))
  const mesh = new THREE.Mesh(geom, materials)
  mesh.position.set(...elem.to.map((n, i) => (n + elem.from[i]) / 32 - 0.5))
  if (!elem.rotation) return mesh
  const joint = new THREE.Group()
  joint.position.set(...elem.rotation.origin.map(n => n / 16 - 0.5))
  mesh.position.sub(joint.position)
  joint.rotation[elem.rotation.axis] = elem.rotation.angle * radians
  joint.add(mesh)
  return joint
}

function transform (object, t) {
  const group = new THREE.Group()
  group.position.fromArray(t.translation || [0, 0, 0])
  group.quaternion.fromArray(t.left_rotation || [0, 0, 0, 1])
  group.scale.fromArray(t.scale || [1, 1, 1])
  const right = new THREE.Group()
  right.quaternion.fromArray(t.right_rotation || [0, 0, 0, 1])
  right.add(object)
  group.add(right)
  return group
}

function disposeModel (object) {
  const materials = new Set()
  object.traverse(part => {
    part.geometry?.dispose()
    for (const mat of [].concat(part.material || [])) materials.add(mat)
  })
  for (const mat of materials) mat.dispose()
}

async function buildLeaf ({ rule, item, transforms }, ctx, assets) {
  const id = short(rule.base || rule.model)
  const model = resolveModel(assets.models, id, assets.cache)
  let mesh = new THREE.Group()
  if (rule.type === 'minecraft:special') {
    mesh.add(await specialItem(rule.model, item.components || {}, assets, material))
  } else if (model.elements?.length) {
    mesh.add(...await Promise.all(model.elements.map(e => elementMesh(e, model, assets))))
  } else {
    const layers = Object.keys(model.textures).filter(k => /^layer\d+$/.test(k)).sort()
    const planes = await Promise.all(layers.map(async (layer, i) => {
      const src = file(sprite(model, '#' + layer))
      const [pixels, map] = await Promise.all([assets.pixels(src), assets.texture(src)])
      const tint = rule.tints?.[i]
      const color = short(tint?.type) === 'dye' ? item.components?.dyed_color ?? tint.default : tint?.value
      const plane = new THREE.Mesh(assets.spriteGeometry(pixels, 1, 1 / 16), material(map, color))
      plane.position.z = i / 2048
      plane.material.polygonOffset = true
      plane.material.polygonOffsetFactor = -i
      return plane
    }))
    for (const plane of planes) mesh.add(plane)
  }
  if (rule.type !== 'minecraft:special') mesh.position.addScalar(0.5)
  for (const t of [...transforms].reverse()) mesh = transform(mesh, t)
  const centered = new THREE.Group()
  centered.position.setScalar(-0.5)
  centered.add(mesh)
  const mode = ctx.display || 'ground'
  const left = mode.endsWith('_lefthand')
  const display = model.display[mode] || model.display[mode.replace('_lefthand', '_righthand')] || {}
  const root = new THREE.Group()
  root.name = id
  root.scale.fromArray(display.scale || [1, 1, 1])
  root.position.fromArray(display.translation || [0, 0, 0]).multiplyScalar(1 / 16)
  root.rotation.set(...(display.rotation || [0, 0, 0]).map(n => n * radians))
  if (left) {
    root.position.x *= -1
    root.rotation.y *= -1
    root.rotation.z *= -1
  }
  root.add(centered)
  return root
}

function createItemVisual (assetPromise) {
  const group = new THREE.Group()
  let requestedKey
  let pending
  let disposed = false
  const needles = new Map()
  function wobble (name, target, decay, tick) {
    if (tick == null) return target
    const state = needles.get(name) || { angle: 0, velocity: 0 }
    if (state.tick !== tick) {
      const delta = turn(target - state.angle + 0.5) - 0.5
      state.velocity = (state.velocity + delta * 0.1) * decay
      state.angle = turn(state.angle + state.velocity)
      state.tick = tick
      needles.set(name, state)
    }
    return state.angle
  }
  group.updateItem = async (stack, ctx = {}) => {
    const assets = await assetPromise
    if (disposed) return
    const leaves = resolveItem(assets.definitions, stack, { ...ctx, wobble })
    const key = JSON.stringify([ctx.display, leaves])
    if (key === requestedKey) return pending
    requestedKey = key
    const work = Promise.all(leaves.map(leaf => buildLeaf(leaf, ctx, assets)))
    pending = work.then(models => {
      if (pending !== result || disposed) {
        models.forEach(disposeModel)
        return
      }
      for (const child of [...group.children]) {
        disposeModel(child)
        group.remove(child)
      }
      for (const model of models) group.add(model)
    })
    const result = pending
    return pending
  }
  group.dispose = () => {
    disposed = true
    disposeModel(group)
    group.clear()
  }
  return group
}

module.exports = { createItemVisual, disposeModel }
