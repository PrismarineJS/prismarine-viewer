/**
 * @jest-environment node
 */
/* eslint-env jest */
const THREE = require('three')
const Entity = require('../viewer/lib/entity/Entity')

jest.mock('../viewer/lib/entity/entities.json', () => {
  const cube = { origin: [-2, 0, 0], size: [4, 4, 2], uv: [1, 1] }
  return {
    ...jest.requireActual('../viewer/lib/entity/entities.json'),
    mirror_test: {
      textures: { default: 'textures/entity/bat' },
      geometry: {
        default: {
          texturewidth: 32,
          textureheight: 32,
          bones: [
            { name: 'plain', cubes: [cube] },
            { name: 'inherited', mirror: true, cubes: [cube] },
            { name: 'disabled', mirror: true, cubes: [{ ...cube, mirror: false }] },
            { name: 'enabled', mirror: false, cubes: [{ ...cube, mirror: true }] }
          ]
        }
      }
    }
  }
})

beforeAll(() => { global.THREE = THREE })
afterAll(() => { delete global.THREE })

function verticesFor (mesh, boneName) {
  const boneIndex = mesh.skeleton.bones.findIndex(bone => bone.name === boneName)
  const { position, normal, uv, skinIndex } = mesh.geometry.attributes
  return Array.from({ length: position.count }, (_, i) => i)
    .filter(i => skinIndex.getX(i) === boneIndex)
    .map(i => ({
      position: [position.getX(i), position.getY(i), position.getZ(i)],
      normal: [normal.getX(i), normal.getY(i), normal.getZ(i)],
      uv: [uv.getX(i), uv.getY(i)]
    }))
}

function expectMirroredUVs (plain, mirrored) {
  const reflectX = ([x, y, z]) => [x === 0 ? 0 : -x, y, z]
  expect(plain).toHaveLength(24)
  expect(mirrored).toHaveLength(24)
  for (const v of plain) {
    const matching = mirrored.find(w =>
      JSON.stringify(w.position) === JSON.stringify(reflectX(v.position)) &&
      JSON.stringify(w.normal) === JSON.stringify(reflectX(v.normal)))
    expect(matching).toBeDefined()
    expect(matching.uv).toEqual(v.uv)
  }
}

describe('box UV mirroring (#281)', () => {
  it('samples corresponding texels on opposite sides of the bat', () => {
    const [mesh] = new Entity('1.21.4', 'bat').mesh.children
    for (const part of ['Wing', 'WingTip', 'Ear']) {
      expectMirroredUVs(verticesFor(mesh, 'right' + part), verticesFor(mesh, 'left' + part))
    }
  })

  it('allows cube mirror flags to override their bone without changing the geometry', () => {
    const [mesh] = new Entity('1.21.4', 'mirror_test').mesh.children
    const plain = verticesFor(mesh, 'plain')
    const inherited = verticesFor(mesh, 'inherited')
    const enabled = verticesFor(mesh, 'enabled')
    const disabled = verticesFor(mesh, 'disabled')
    const withoutUV = vertices => vertices.map(({ position, normal }) => ({ position, normal }))

    expectMirroredUVs(plain, inherited)
    expect(enabled).toEqual(inherited)
    expect(disabled).toEqual(plain)
    expect(withoutUV(inherited)).toEqual(withoutUV(plain))
  })
})
