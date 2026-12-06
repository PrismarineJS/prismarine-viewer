/**
 * @jest-environment node
 */
/* eslint-env jest */
const THREE = require('three')
const TWEEN = require('@tweenjs/tween.js')

jest.mock('canvas', () => ({ createCanvas: () => ({}) }))
jest.mock('../viewer/lib/entity/Entity', () => function () { throw new Error('no entity models here') })

const { Entities } = require('../viewer/lib/entities')

describe('Entities.update', () => {
  afterEach(() => {
    TWEEN.removeAll()
  })

  it('rotates an entity back to yaw 0', () => {
    const scene = new THREE.Scene()
    const entities = new Entities(scene)
    const now = performance.now()

    entities.update({ id: 1, pos: { x: 0, y: 64, z: 0 }, width: 0.6, height: 1.8, yaw: Math.PI / 2 })
    TWEEN.update(now + 100)
    expect(entities.entities[1].rotation.y).toBeCloseTo(Math.PI / 2, 5)

    entities.update({ id: 1, yaw: 0 })
    TWEEN.update(now + 200)
    expect(entities.entities[1].rotation.y).toBeCloseTo(0, 5)
  })

  it('does not start tweens on a deleted entity', () => {
    const scene = new THREE.Scene()
    const entities = new Entities(scene)

    entities.update({ id: 2, pos: { x: 1, y: 64, z: 2 }, width: 0.6, height: 1.8 })
    TWEEN.removeAll()

    entities.update({ id: 2, delete: true, pos: { x: 5, y: 64, z: 5 }, yaw: 1 })
    expect(entities.entities[2]).toBeUndefined()
    expect(scene.children).toHaveLength(0)
    expect(TWEEN.getAll()).toHaveLength(0)
  })
})
