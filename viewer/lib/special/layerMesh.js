const THREE = require('three')

function cubeGeometry (cube, width, height) {
  const [x, y, z] = cube.origin
  const [w, h, d] = cube.size
  const [u, v] = cube.uv
  const grow = cube.inflate || 0
  const lo = [x - grow, y - grow, z - grow]
  const hi = [x + w + grow, y + h + grow, z + d + grow]
  if (cube.mirror) [lo[0], hi[0]] = [hi[0], lo[0]]
  const corners = [
    [lo[0], lo[1], lo[2]], [hi[0], lo[1], lo[2]],
    [hi[0], hi[1], lo[2]], [lo[0], hi[1], lo[2]],
    [lo[0], lo[1], hi[2]], [hi[0], lo[1], hi[2]],
    [hi[0], hi[1], hi[2]], [lo[0], hi[1], hi[2]]
  ]
  const xyz = []
  const uv = []
  const indices = []
  for (const [side, vertices, left, top, right, bottom] of [
    ['down', [5, 4, 0, 1], u + d, v, u + d + w, v + d],
    ['up', [2, 3, 7, 6], u + d + w, v + d, u + d + 2 * w, v],
    ['west', [0, 4, 7, 3], u, v + d, u + d, v + d + h],
    ['north', [1, 0, 3, 2], u + d, v + d, u + d + w, v + d + h],
    ['east', [5, 1, 2, 6], u + d + w, v + d, u + 2 * d + w, v + d + h],
    ['south', [4, 5, 6, 7], u + 2 * d + w, v + d, u + 2 * (d + w), v + d + h]
  ]) {
    if (cube.faces && !cube.faces.includes(side)) continue
    const offset = xyz.length / 3
    for (const index of cube.mirror ? [3, 2, 1, 0] : [0, 1, 2, 3]) {
      xyz.push(...corners[vertices[index]])
      uv.push((index === 0 || index === 3 ? right : left) / width, 1 - (index < 2 ? top : bottom) / height)
    }
    indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3)
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function makeLayer (layer, material) {
  function group (name, part) {
    const node = new THREE.Group()
    node.name = name
    const [x, y, z, rx, ry, rz, sx = 1, sy = 1, sz = 1] = part.pose
    node.position.set(x, y, z)
    node.rotation.set(rx, ry, rz, 'ZYX')
    node.scale.set(sx, sy, sz)
    for (const cube of part.cubes) {
      const mat = typeof material === 'function' ? material(name) : material
      node.add(new THREE.Mesh(cubeGeometry(cube, layer.width, layer.height), mat))
    }
    for (const [child, data] of Object.entries(part.children)) node.add(group(child, data))
    return node
  }
  return group('root', layer.root)
}

module.exports = { makeLayer }
