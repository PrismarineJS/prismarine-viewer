const THREE = require('three')
const { loadTexture } = globalThis.isElectron ? require('../utils.electron.js') : require('../utils')

function lightning (group) {
  // Four expanding translucent sheaths along a crooked trunk, with two shorter branches.
  const positions = []
  let seed = 0x624 ^ (Math.random() * 0xffff)
  function random () { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296 }
  function branch (start, segments, stride, thickness) {
    let [x, y, z] = start
    const nodes = [[x, y, z]]
    for (let i = 0; i < segments; i++) {
      x += (random() - 0.5) * stride
      z += (random() - 0.5) * stride
      y += stride
      nodes.push([x, y, z])
    }
    for (let shell = 1; shell <= 4; shell++) {
      const r = shell * thickness
      for (let i = 1; i < nodes.length; i++) {
        function vertex (n, side) { return [n[0] + (side === 0 || side === 3 ? -r : r), n[1], n[2] + (side < 2 ? -r : r)] }
        for (let k = 0; k < 4; k++) {
          const a = vertex(nodes[i - 1], k); const b = vertex(nodes[i - 1], (k + 1) % 4)
          const c = vertex(nodes[i], (k + 1) % 4); const d = vertex(nodes[i], k)
          positions.push(...a, ...b, ...c, ...a, ...c, ...d)
        }
      }
    }
    return nodes
  }
  const nodes = branch([0, 0, 0], 8, 16, 0.12)
  branch(nodes[3], 3, 9, 0.08)
  branch(nodes[5], 2, 7, 0.06)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  group.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xbab5ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })))
  let age = 0
  group.tick = ticks => { age += ticks; group.visible = age < 2 || (age < 12 && Math.floor(age) % 4 < 2) }
}

async function addEffect (group, name, state, resource) {
  if (name === 'lightning_bolt') return lightning(group)
  const radius = Math.max(0, state.radius ?? 3)
  const count = state.waiting ? 2 : Math.max(1, Math.min(512, Math.ceil(Math.PI * radius * radius)))
  const positions = new Float32Array(count * 3)
  const phases = Array.from({ length: count }, () => Math.random() * Math.PI * 2)
  const radii = phases.map(() => Math.sqrt(Math.random()) * radius)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  const color = state.particle?.data?.color ?? state.particle?.data
  const mat = new THREE.PointsMaterial({ color: typeof color === 'number' ? color & 0xffffff : 0xffffff, size: 0.2, transparent: true, alphaTest: 0.05, depthWrite: false })
  group.add(new THREE.Points(geo, mat))
  let age = 0
  group.tick = ticks => {
    age += ticks
    for (let i = 0; i < count; i++) {
      const angle = phases[i] + age * 0.02
      positions.set([Math.cos(angle) * radii[i], (age * 0.014 + i / count) % 0.45, Math.sin(angle) * radii[i]], i * 3)
    }
    geo.attributes.position.needsUpdate = true
    geo.computeBoundingSphere()
  }
  group.tick(0)
  const particles = await resource('textures/26.4/particles.json')
  const sprite = particles[state.particle?.type || 'entity_effect']?.textures?.[0] || 'minecraft:effect_0'
  if (!group.closed) {
    loadTexture('textures/26.4/particle/' + sprite.replace(/^minecraft:/, '') + '.png', map => {
      if (!group.closed) { mat.map = map; mat.needsUpdate = true }
    })
  }
}

module.exports = { addEffect }
