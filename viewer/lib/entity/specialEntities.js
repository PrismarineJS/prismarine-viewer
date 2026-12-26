const THREE = require('three')
const { Vec3 } = require('vec3')
const { makeLayer } = require('../special/layerMesh')
const { getSectionGeometry } = require('../models')
const { createCanvas } = require('../canvas')
const { itemAssets } = require('./Item')
const { createItemVisual } = require('../itemMesh')
const { makeBlockMesh } = require('../special/blockMesh')
const { loadJSON, loadTexture } = globalThis.isElectron ? require('../utils.electron.js') : require('../utils')

const prefix = 'textures/26.4/'
const { sheets, effects, specials } = require('./specialCatalog')
const modelKeys = { camel_husk: 'camel', breeze_wind_charge: 'wind_charge', furnace_minecart: 'minecart', spawner_minecart: 'minecart', zombie_nautilus: 'nautilus' }
const resources = new Map()
function resource (url) {
  if (!resources.has(url)) resources.set(url, new Promise(resolve => loadJSON(url, resolve)))
  return resources.get(url)
}

function material (file, options = {}) {
  const mat = new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.05, side: THREE.DoubleSide, ...options })
  loadTexture(file, map => {
    if (file === 'textures/26.4.png') map.flipY = false
    map.magFilter = THREE.NearestFilter
    map.minFilter = THREE.NearestFilter
    mat.map = map
    mat.needsUpdate = true
  })
  return mat
}

function blockMesh (info, states) {
  const pos = new Vec3(0, 0, 0)
  const block = { name: info.name, type: 1, position: pos, biome: { name: 'plains' }, getProperties: () => info.properties || {} }
  const air = { name: 'air', type: 0, transparent: true, biome: block.biome, getProperties: () => ({}) }
  const world = { assetsVersion: '26.4', minY: -64, getBlock: p => p.equals(pos) ? block : { ...air, position: p } }
  const data = getSectionGeometry(0, 0, 0, world, states, 1)
  const geometry = new THREE.BufferGeometry()
  for (const [attr, key, size] of [['position', 'positions', 3], ['normal', 'normals', 3], ['color', 'colors', 3], ['uv', 'uvs', 2]]) {
    geometry.setAttribute(attr, new THREE.BufferAttribute(data[key], size))
  }
  geometry.setIndex(data.indices)
  geometry.translate(8, 8, 8)
  return new THREE.Mesh(geometry, material('textures/26.4.png', { vertexColors: true }))
}

function plainText (component) {
  if (Array.isArray(component)) return component.map(plainText).join('')
  if (typeof component !== 'object' || !component) return String(component ?? '')
  return String(component.text ?? component.translate ?? '') + plainText(component.extra || [])
}

function textMesh (state) {
  const text = plainText(state.text)
  if (!text) return null
  const canvas = createCanvas(1, 1)
  const ctx = canvas.getContext('2d')
  ctx.font = '16px sans-serif'
  const lines = []
  const limit = Math.max(1, state.line_width ?? 200) * 2
  for (const line of text.split('\n')) {
    let run = ''
    for (const char of line) {
      if (run && ctx.measureText(run + char).width > limit) { lines.push(run); run = '' }
      run += char
    }
    lines.push(run)
  }
  canvas.width = Math.ceil(Math.max(...lines.map(s => ctx.measureText(s).width), 1)) + 4
  canvas.height = lines.length * 20
  const bg = state.background_color ?? 0x40000000
  ctx.fillStyle = 'rgba(' + [bg >> 16 & 255, bg >> 8 & 255, bg & 255, (bg >>> 24) / 255].join(',') + ')'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.font = '16px sans-serif'
  ctx.fillStyle = 'white'
  const left = (state.style_flags & 8) !== 0
  const right = (state.style_flags & 16) !== 0
  ctx.textAlign = left ? 'left' : right ? 'right' : 'center'
  lines.forEach((s, i) => ctx.fillText(s, left ? 2 : right ? canvas.width - 2 : canvas.width / 2, i * 20 + 16))
  const texture = new THREE.CanvasTexture(canvas)
  texture.magFilter = THREE.NearestFilter
  const mat = new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide, transparent: true, opacity: ((state.text_opacity ?? -1) & 255) / 255 })
  mat.userData.ownedMap = true
  return new THREE.Mesh(new THREE.PlaneGeometry(canvas.width / 80, canvas.height / 80), mat)
}

function faceDirection (object, dir) {
  const angle = [[Math.PI / 2, 0], [-Math.PI / 2, 0], [0, Math.PI], [0, 0], [0, -Math.PI / 2], [0, Math.PI / 2]][dir ?? 3]
  if (angle) object.rotation.set(...angle, 0)
}

function modelSpec (name, s, layers) {
  let key = modelKeys[name] || name
  let sheet = sheets[name]
  if (name === 'axolotl') sheet = 'axolotl/axolotl_' + (['lucy', 'wild', 'gold', 'cyan', 'blue'][s.variant] || 'lucy')
  if (name === 'frog') sheet = 'frog/frog_' + (s.skin || 'temperate')
  if (name === 'copper_golem') sheet += ['', '_exposed', '_weathered', '_oxidized'][s.weather_state ?? 0] || ''
  if (name === 'zombie_nautilus' && s.skin === 'warm') { key = 'zombie_nautilus_coral'; sheet += '_coral' }
  if (s.baby && layers[key + '_baby']) {
    key += '_baby'
    if (name === 'sniffer') sheet = 'sniffer/snifflet'
    else if (name !== 'camel_husk' && name !== 'zombie_nautilus') sheet += '_baby'
  }
  return { key, sheet }
}

function addLiving (group, entity, layers) {
  const { name, visual: s } = entity
  const { key, sheet } = modelSpec(name, s, layers)
  const model = makeLayer(layers[key], material(prefix + 'entity/' + sheet + '.png'))
  // LivingEntityRenderer flips model Y and X and translates feet to model Y=24.
  const body = new THREE.Group()
  body.scale.set(-1 / 16, -1 / 16, 1 / 16)
  body.position.y = name.includes('raft') ? 0.375 : name.includes('minecart') ? 0.375 : name === 'end_crystal' || name.includes('wind_charge') ? 0 : 1.501
  body.add(model)
  group.add(body)
  if (name === 'breeze') body.add(makeLayer(layers.breeze_wind, material(prefix + 'entity/breeze/breeze_wind.png')))
  function visible (part, condition) { const m = model.getObjectByName(part); if (m) m.visible = condition }
  if (name === 'goat') { visible('left_horn', s.has_left_horn !== false); visible('right_horn', s.has_right_horn !== false) }
  if (name === 'armadillo') {
    const rolled = s.armadillo_state === 2
    visible('cube', rolled)
    for (const part of ['body', 'left_front_leg', 'left_hind_leg', 'right_front_leg', 'right_hind_leg']) visible(part, !rolled)
  }
  if (name === 'end_crystal') {
    visible('base', s.show_bottom !== false)
    if (s.beam_target) {
      const end = new THREE.Vector3().copy(s.beam_target).addScalar(0.5).sub(entity.pos)
      const delta = end.clone().sub(new THREE.Vector3(0, 1, 0))
      if (delta.lengthSq()) {
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.15, delta.length(), 8, 1, true), material(prefix + 'entity/end_crystal/end_crystal_beam.png'))
        beam.position.copy(end).addScaledVector(delta, -0.5)
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize())
        group.add(beam)
      }
    }
  }
  if (name === 'creaking' && s.is_active) body.add(makeLayer(layers[key], material(prefix + 'entity/creaking/creaking_eyes.png')))
  if (name === 'frog') { visible('tongue', false); visible('croaking_body', false) }
  const spin = name === 'end_crystal' ? model.getObjectByName('outer_glass') : name.includes('wind_charge') ? model : null
  if (spin) group.tick = ticks => { spin.rotation.y += ticks * 0.15 }
}

async function content (group, entity) {
  const { name, visual: s } = entity
  const append = mesh => { if (mesh) group.add(mesh) }
  function itemModel (display) {
    const mesh = createItemVisual(itemAssets())
    group.updateDisplayItem = ctx => mesh.updateItem(s.itemStack || { name: s.item }, { ...ctx, display })
    mesh.ready = group.updateDisplayItem(s.itemContext)
    return mesh
  }
  if (name in sheets) {
    const layers = await resource(prefix + 'entity_layers.json')
    if (group.closed) return
    addLiving(group, entity, layers)
  }
  if (['tnt', 'falling_block', 'block_display', 'furnace_minecart', 'spawner_minecart'].includes(name)) {
    const info = s.block || { name: ({ tnt: 'tnt', falling_block: 'sand', block_display: 'air', furnace_minecart: 'furnace', spawner_minecart: 'spawner' })[name], properties: {} }
    if (info.name !== 'air') {
      if (name === 'furnace_minecart' && info.name === 'furnace') info.properties = { ...info.properties, lit: !!s.fuel, facing: 'north' }
      const states = await resource('blocksStates/26.4.json')
      if (group.closed) return
      let mesh
      const kind = states[info.name]?.specialRenderer
      if (kind) {
        const [layers, shader] = await Promise.all([resource(prefix + 'specialBlockModels.json'), resource(prefix + 'portalShader.json')])
        if (group.closed) return
        mesh = makeBlockMesh({ ...info, props: info.properties, kind, nbt: {}, x: 0, y: 0, z: 0 }, layers, shader, undefined, loadTexture)
      } else mesh = blockMesh(info, states)
      if (name.includes('minecart')) { mesh.scale.setScalar(0.75); mesh.position.set(-0.375, (s.display_offset ?? 6) / 16 - 0.125, -0.375) } else if (name !== 'block_display') mesh.position.set(-0.5, 0, -0.5)
      append(mesh)
    }
  }
  if (name.includes('item_frame') || name === 'painting') {
    const surface = new THREE.Group()
    append(surface)
    faceDirection(surface, s.direction)
    if (name === 'painting') {
      const p = s.painting || { id: 'kebab', width: 1, height: 1 }
      const id = p.id.replace(/^minecraft:/, '')
      const front = material(prefix + 'painting/' + id + '.png')
      const back = material(prefix + 'painting/back.png')
      surface.add(new THREE.Mesh(new THREE.BoxGeometry(p.width, p.height, 1 / 16), [back, back, back, back, front, back]))
    } else {
      const states = await resource('blocksStates/26.4.json')
      if (group.closed) return
      const frame = blockMesh({ name, properties: { map: s.item === 'filled_map' } }, states)
      frame.rotation.y = Math.PI
      frame.position.set(0.5, -0.5, 0.96875)
      surface.add(frame)
      if (s.item) {
        const item = itemModel('fixed')
        item.scale.setScalar(0.5)
        item.position.z = 0.05
        item.rotation.z = -(s.rotation || 0) * Math.PI / 4
        surface.add(item)
        await item.ready
      }
    }
  }
  if ((name === 'item_display' || name === 'ominous_item_spawner') && s.item) {
    const item = itemModel(s.itemContext?.display || 'none')
    append(item)
    await item.ready
  }
  if (name === 'text_display') append(textMesh(s))
}

function createSpecial (entity) {
  const root = new THREE.Group()
  const group = new THREE.Group()
  root.add(group)
  const s = entity.visual || {}
  const setQuaternion = (target, q) => { if (q) target.set(q.x, q.y, q.z, q.w) }
  if (s.translation) group.position.copy(s.translation)
  setQuaternion(group.quaternion, s.left_rotation)
  if (s.scale) group.scale.copy(s.scale)
  const inner = new THREE.Group()
  group.add(inner)
  setQuaternion(inner.quaternion, s.right_rotation)
  root.ready = effects.includes(entity.name)
    ? require('./visualEffects').addEffect(inner, entity.name, s, resource)
    : content(inner, { ...entity, visual: s })
  root.updateDisplayItem = ctx => inner.updateDisplayItem?.(ctx)
  root.tick = (ticks, camera) => {
    inner.tick?.(ticks)
    if (camera && s.billboard_render_constraints === 3) root.quaternion.copy(camera.quaternion)
    else if (camera && s.billboard_render_constraints === 1) root.rotation.y = camera.rotation.y
    else if (camera && s.billboard_render_constraints === 2) root.rotation.x = camera.rotation.x
  }
  root.dispose = () => {
    inner.closed = true
    const materials = new Set()
    function disposeNode (node) {
      if (node !== root && node.dispose) { node.dispose(); return }
      if (node.geometry) node.geometry.dispose()
      if (node.material) for (const mat of [].concat(node.material)) materials.add(mat)
      node.children.forEach(disposeNode)
    }
    disposeNode(root)
    for (const mat of materials) {
      if (mat.userData.ownedMap) mat.map?.dispose()
      mat.dispose()
    }
  }
  return root
}

module.exports = { createSpecial, specials, effects }
