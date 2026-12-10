const THREE = require('three')
const { makeLayer } = require('./layerMesh')
const pi = Math.PI
const yaw = { south: 0, west: pi / 2, north: pi, east: -pi / 2 }
const direction = { south: [0, 0, 1], west: [-1, 0, 0], north: [0, 0, -1], east: [1, 0, 0], up: [0, 1, 0], down: [0, -1, 0] }
const dyes = Object.fromEntries('white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ').map((name, i) =>
  [name, [-393218, -425955, -3715395, -12930086, -75715, -8337633, -816214, -12103854, -6447721, -15295332, -7785800, -12827478, -8170446, -10585066, -5231066, -14869215][i] & 0xffffff]))

function skin (profile) {
  const property = profile?.properties?.find?.(p => p.name === 'textures')
  if (property) {
    try {
      const url = JSON.parse(Buffer.from(property.value, 'base64').toString()).textures.SKIN.url
      if (/^https?:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]{32,64}$/i.test(url)) return url
    } catch {}
  }
  const skins = ['slim/alex', 'slim/ari', 'slim/efe', 'slim/kai', 'slim/makena', 'slim/noor', 'slim/steve', 'slim/sunny', 'slim/zuri',
    'wide/alex', 'wide/ari', 'wide/efe', 'wide/kai', 'wide/makena', 'wide/noor', 'wide/steve', 'wide/sunny', 'wide/zuri']
  const id = profile?.id
  const hash = Array.isArray(id) ? id.reduce((a, b) => a ^ b, 0) : 0
  return 'entity/player/' + (id ? skins[(hash % 18 + 18) % 18] : 'slim/steve')
}

function terrainMesh (data, material) {
  const geometry = new THREE.BufferGeometry()
  for (const [name, key, size] of [['position', 'positions', 3], ['normal', 'normals', 3], ['color', 'colors', 3], ['uv', 'uvs', 2], ['animation', 'animations', 3]]) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data[key], size))
  }
  geometry.setIndex(data.indices)
  return new THREE.Mesh(geometry, material)
}

function makeBlockMesh (entry, layers, portal, terrain, loadTexture, start = performance.now() / 50) {
  const { kind, name, props, nbt } = entry
  const group = new THREE.Group()
  const model = new THREE.Group()
  group.add(model)
  model.position.set(0.5, 0, 0.5)
  model.scale.setScalar(1 / 16)
  const updates = []
  const materials = new Set()
  const textures = new Set()
  let disposed = false
  function texture (path, apply, clone = false) {
    loadTexture(path.startsWith('http') ? path : 'textures/26.4/' + path + '.png', original => {
      if (disposed) return
      const tex = clone ? original.clone() : original
      if (clone) textures.add(tex)
      tex.magFilter = THREE.NearestFilter
      tex.minFilter = THREE.NearestFilter
      tex.needsUpdate = true
      apply(tex)
    })
  }
  function material (path, color = 0xffffff, order = 0) {
    const mat = new THREE.MeshLambertMaterial({ color, alphaTest: 0.05, polygonOffset: !!order, polygonOffsetFactor: -order, polygonOffsetUnits: -order })
    mat.name = path
    materials.add(mat)
    texture(path, tex => { mat.map = tex; mat.needsUpdate = true })
    return mat
  }
  function layer (key, mat) {
    const node = makeLayer(layers[key], mat)
    model.add(node)
    return node
  }
  if (kind === 'banner') {
    const wall = name.includes('_wall_')
    const type = wall ? 'wall' : 'standing'
    model.rotation.y = wall ? -yaw[props.facing] : -Number(props.rotation) * pi / 8
    model.scale.set(1 / 24, -1 / 24, -1 / 24)
    layer('banner_' + type, material('entity/banner/banner_base'))
    const color = name.replace(/_(wall_)?banner$/, '')
    const flags = [{ pattern: 'base', color }, ...(Array.isArray(nbt.patterns) ? nbt.patterns.slice(0, 16) : [])]
    for (const [i, pattern] of flags.entries()) {
      const id = String(pattern.pattern?.asset_id || pattern.pattern).replace(/^minecraft:/, '')
      if (!/^[a-z0-9_]+$/.test(id)) continue
      const flag = layer('banner_flag_' + type, material('entity/banner/' + id, dyes[pattern.color], i)).getObjectByName('flag')
      flag.traverse(n => { n.renderOrder = i })
      updates.push(t => { flag.rotation.x = (-0.0125 + 0.01 * Math.cos((entry.x * 7 + entry.y * 9 + entry.z * 13 + t) * pi / 50)) * pi })
    }
  } else if (kind === 'statue') {
    const oxidation = name.match(/exposed|weathered|oxidized/)
    const root = layer('statue_' + props.copper_golem_pose, material('entity/copper_golem/copper_golem' + (oxidation ? '_' + oxidation[0] : '')))
    root.position.y = 0
    root.rotation.z = pi
    model.rotation.y = pi - yaw[props.facing]
  } else if (kind === 'skull') {
    const type = name.replace(/_(wall_)?(skull|head)$/, '')
    const tex = { skeleton: 'skeleton/skeleton', wither_skeleton: 'skeleton/wither_skeleton', creeper: 'creeper/creeper', dragon: 'enderdragon/dragon', piglin: 'piglin/piglin', zombie: 'zombie/zombie' }
    const key = { piglin: 'piglin', dragon: 'dragon', player: 'humanoid', zombie: 'humanoid' }[type] || 'mob'
    const head = layer('skull_' + key, material(type === 'player' ? skin(nbt.profile) : 'entity/' + tex[type])).getObjectByName('head')
    model.scale.set(-1 / 16, -1 / 16, 1 / 16)
    if (props.facing) {
      const [x, , z] = direction[props.facing]
      model.position.set(0.5 - x / 4, 0.25, 0.5 - z / 4)
      head.rotation.y = yaw[props.facing] + pi
    } else head.rotation.y = Number(props.rotation) * pi / 8
    if (type === 'dragon') updates.push(t => { head.getObjectByName('jaw').rotation.x = (Math.sin((props.powered ? t : 0) * pi * 0.2) + 1) * 0.2 })
    if (type === 'piglin') updates.push(t => {
      const phase = props.powered ? t : 0
      head.getObjectByName('left_ear').rotation.z = -(Math.cos(phase * pi * 0.2 * 1.2) + 2.5) * 0.2
      head.getObjectByName('right_ear').rotation.z = (Math.cos(phase * pi * 0.2) + 2.5) * 0.2
    })
  } else if (kind === 'decorated_pot') {
    model.rotation.y = pi - yaw[props.facing]
    const base = layer('pot_base', material('entity/decorated_pot/decorated_pot_base'))
    const sides = layer('pot_sides', part => {
      const sherd = nbt.sherds?.[['back', 'left', 'right', 'front'].indexOf(part)]?.match(/^(?:minecraft:)?([a-z_]+)_pottery_sherd$/)
      return material('entity/decorated_pot/' + (sherd ? sherd[1] + '_pottery_pattern' : 'decorated_pot_side'))
    })
    base.position.set(-8, 0, -8)
    sides.position.copy(base.position)
    let wobble
    group.action = (id, value, time) => { if (id === name) wobble = { value, time } }
    updates.push(t => {
      if (!wobble) return
      const positive = wobble.value === 0
      const fraction = Math.min(1, (t - wobble.time) / (positive ? 7 : 10))
      const phase = fraction * 2 * pi
      model.rotation.set(positive ? 1.5 * (Math.cos(phase) + 0.5) * Math.sin(phase / 2) / 64 : 0,
        pi - yaw[props.facing] + (positive ? 0 : Math.sin(fraction * 3 * pi) * (1 - fraction) / 8),
        positive ? Math.sin(phase) / 64 : 0, 'YXZ')
      if (fraction === 1) wobble = null
    })
  } else if (kind === 'conduit') {
    model.position.y = 0.5
    const dir = 'entity/conduit/'
    if (!(entry.frame >= 16)) layer('conduit_shell', material(dir + 'base'))
    else {
      const cage = layer('conduit_cage', material(dir + 'cage'))
      const eye = layer('conduit_eye', material(dir + (entry.frame === 42 ? 'open_eye' : 'closed_eye')))
      eye.scale.setScalar(2 / 3)
      const eyeRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, pi, pi, 'ZYX'))
      const axis = new THREE.Vector3(0.5, 1, 0.5).normalize()
      const winds = ['wind', 'wind_vertical'].map(path => {
        const mat = new THREE.MeshLambertMaterial({ alphaTest: 0.1 })
        materials.add(mat)
        texture(dir + path, tex => { tex.repeat.y = 32 / tex.image.height; mat.map = tex; mat.needsUpdate = true }, true)
        return mat
      })
      const outer = layer('conduit_wind', winds[0])
      const inner = layer('conduit_wind', winds[0])
      inner.scale.setScalar(0.875)
      inner.rotation.set(pi, 0, pi)
      updates.push((t, camera) => {
        const bob = Math.sin(t * 0.1) / 2 + 0.5
        eye.position.y = cage.position.y = (-0.2 + (bob * bob + bob) * 0.2) * 16
        if (camera) eye.quaternion.copy(camera.quaternion).multiply(eyeRotation)
        cage.quaternion.setFromAxisAngle(axis, t * -0.0375)
        const step = Math.floor(t / 66) % 3
        outer.rotation.set(step === 1 ? pi / 2 : 0, 0, step === 2 ? pi / 2 : 0)
        const mat = winds[Number(step === 1)]
        if (mat.map) mat.map.offset.y = 1 - (1 + Math.floor(t / 3) % Math.round(1 / mat.map.repeat.y)) * mat.map.repeat.y
        for (const wind of [inner, outer]) wind.traverse(n => { if (n.isMesh) n.material = mat })
      })
    }
  } else if (kind === 'end_portal' || kind === 'end_gateway') {
    const gateway = kind === 'end_gateway'
    const uniforms = { Sampler0: { value: null }, Sampler1: { value: null }, GameTime: { value: 0 } }
    for (const [i, path] of ['environment/end_sky', 'entity/end_portal/end_portal'].entries()) texture(path, tex => {
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      uniforms['Sampler' + i].value = tex
    }, true)
    const mat = new THREE.ShaderMaterial({ ...portal, defines: { PORTAL_LAYERS: gateway ? 16 : 15 }, uniforms })
    materials.add(mat)
    const geo = new THREE.BoxGeometry(1, gateway ? 1 : 0.375, 1)
    geo.clearGroups()
    const visible = entry.faces || (gateway ? [0, 1, 2, 3, 4, 5] : [2, 3])
    const index = Array.from(geo.index.array)
    geo.setIndex(visible.flatMap(i => index.slice(i * 6, i * 6 + 6)))
    const surface = new THREE.Mesh(geo, mat)
    surface.position.set(0.5, gateway ? 0.5 : 0.5625, 0.5)
    group.add(surface)
    updates.push(t => { uniforms.GameTime.value = (t % 24000) / 24000 })
    if (gateway) {
      const spawnAge = Number(nbt.Age ?? 200)
      let cooldownStart = start - 40
      group.action = (id, value, t) => { if (id === name) cooldownStart = t }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1, 0.3), material('entity/end_portal/end_gateway_beam', dyes[spawnAge < 200 ? 'magenta' : 'purple']))
      beam.position.set(0.5, 0.5, 0.5)
      group.add(beam)
      updates.push(t => {
        const elapsed = t - start
        const spawning = spawnAge + elapsed < 200
        const fraction = spawning ? (spawnAge + elapsed) / 200 : 1 - (t - cooldownStart) / 40
        beam.material.color.setHex(dyes[spawning ? 'magenta' : 'purple'])
        beam.visible = fraction > 0 && fraction < 1
        beam.scale.y = Math.max(0, Math.sin(pi * fraction)) * 2 * (spawning ? 320 : 50)
        beam.rotation.y = t * 0.025
      })
    }
  } else if (kind === 'moving_piston') {
    const moving = new THREE.Group()
    group.add(moving)
    if (entry.base) group.add(terrainMesh(entry.base, terrain))
    if (entry.moved) moving.add(terrainMesh(entry.moved, terrain))
    if (entry.movedPlacement) moving.add(makeBlockMesh(entry.movedPlacement, layers, portal, terrain, loadTexture, start))
    const dir = direction[props.facing]
    updates.push(t => {
      const progress = Math.min(1, Number(nbt.progress || 0) + (t - start) / 2)
      moving.position.fromArray(dir).multiplyScalar((nbt.extending ? -1 : 1) * (1 - progress))
    })
  }
  group.update = (time, camera) => { for (const update of updates) update(time, camera) }
  group.update(start)
  group.dispose = () => {
    disposed = true
    group.traverse(node => { node.geometry?.dispose() })
    for (const mat of materials) mat.dispose()
    for (const tex of textures) tex.dispose()
  }
  return group
}

module.exports = { makeBlockMesh }
