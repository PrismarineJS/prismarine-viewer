/* eslint-env jest */
const THREE = require('three')

// worldBounds.json callbacks stay pending until a test invokes them.
const mockBounds = { pending: [] }
jest.mock('../viewer/lib/utils', () => ({
  loadTexture: () => {},
  loadJSON: (name, cb) => {
    if (name === 'worldBounds.json') mockBounds.pending.push(cb)
  }
}))

// Every dirty message must be answered with sectionFinished, as worker.js
// does for sections it holds no chunk for.
class FakeWorker {
  constructor () {
    this.messages = []
    this.autoFinish = true
  }

  postMessage (data) {
    this.messages.push(data)
    if (data.type === 'dirty' && this.autoFinish) {
      setImmediate(() => this.onmessage({ data: { type: 'sectionFinished', key: `${data.x},${data.y},${data.z}` } }))
    }
  }
}
global.Worker = FakeWorker

const { WorldRenderer } = require('../viewer/lib/worldrenderer')

const BOUNDS = { '1.16.4': { minY: 0, worldHeight: 256 }, '1.18.2': { minY: -64, worldHeight: 384 }, '1.21.4': { minY: -64, worldHeight: 384 } }
const flush = () => new Promise(resolve => setImmediate(resolve))

function sectionGeometry (sx, sy, sz) {
  return {
    positions: new Float32Array(3),
    normals: new Float32Array(3),
    colors: new Float32Array(3),
    uvs: new Float32Array(2),
    animations: new Float32Array(3),
    indices: [0, 0, 0],
    sx,
    sy,
    sz
  }
}

describe('WorldRenderer with a delayed world bounds load', () => {
  let renderer
  let worker

  beforeEach(() => {
    mockBounds.pending = []
    renderer = new WorldRenderer(new THREE.Scene(), 1)
    worker = renderer.workers[0]
  })

  test('waitForChunksToRender covers columns added before the bounds land', async () => {
    renderer.setVersion('1.18.2')
    renderer.addColumn(0, 0, {})
    const rendered = jest.fn()
    const wait = renderer.waitForChunksToRender().then(rendered)
    await flush()
    expect(rendered).not.toHaveBeenCalled()

    mockBounds.pending[0](BOUNDS)
    await wait

    const ys = worker.messages.filter(m => m.type === 'dirty' && m.x === 0 && m.z === 0).map(m => m.y)
    expect(Math.min(...ys)).toBe(-64)
    expect(Math.max(...ys)).toBe(304)
    expect(ys).toHaveLength(24)
    expect(renderer.sectionsOutstanding.size).toBe(0)
  })

  test('a removal queued before the bounds land does not touch a replacement world', async () => {
    renderer.setVersion('1.18.2')
    renderer.addColumn(0, 0, {})
    renderer.removeColumn(0, 0)

    renderer.setVersion('1.18.2')
    renderer.addColumn(0, 0, {})
    mockBounds.pending[1](BOUNDS)
    await flush()
    worker.onmessage({ data: { type: 'geometry', key: '0,0,0', geometry: sectionGeometry(0, 0, 0) } })
    const mesh = renderer.sectionMeshs['0,0,0']
    expect(mesh).toBeDefined()

    mockBounds.pending[0](BOUNDS)
    await flush()
    expect(renderer.sectionMeshs['0,0,0']).toBe(mesh)
    expect(renderer.scene.children).toContain(mesh)
    expect(worker.messages.filter(m => m.type === 'dirty' && m.value === false)).toHaveLength(0)
  })

  test('a superseded bounds load does not overwrite the current world bounds', async () => {
    renderer.setVersion('1.16.4')
    renderer.setVersion('1.21.4')
    mockBounds.pending[1](BOUNDS)
    mockBounds.pending[0](BOUNDS)
    await flush()
    expect(renderer.minY).toBe(-64)
    expect(renderer.worldHeight).toBe(384)

    renderer.addColumn(0, 0, {})
    await renderer.waitForChunksToRender()
    const ys = worker.messages.filter(m => m.type === 'dirty' && m.x === 0 && m.z === 0).map(m => m.y)
    expect(Math.min(...ys)).toBe(-64)
    expect(Math.max(...ys)).toBe(304)
  })

  test('resetWorld disposes meshes, clears loadedChunks and resolves pending waitForChunksToRender', async () => {
    worker.autoFinish = false
    renderer.setVersion('1.18.2')
    renderer.addColumn(0, 0, {})
    mockBounds.pending[0](BOUNDS)
    await flush()

    worker.onmessage({ data: { type: 'geometry', key: '0,0,0', geometry: sectionGeometry(0, 0, 0) } })
    const mesh = renderer.sectionMeshs['0,0,0']
    const disposeSpy = jest.spyOn(mesh.geometry, 'dispose')
    expect(renderer.sectionsOutstanding.size).toBeGreaterThan(0)

    const wait = renderer.waitForChunksToRender()
    renderer.resetWorld()
    await wait

    expect(disposeSpy).toHaveBeenCalledTimes(1)
    expect(renderer.loadedChunks).toEqual({})
    expect(renderer.sectionsOutstanding.size).toBe(0)

    // A late in-flight geometry message from before reset must be ignored.
    worker.onmessage({ data: { type: 'geometry', key: '0,0,0', geometry: sectionGeometry(0, 0, 0) } })
    expect(renderer.sectionMeshs['0,0,0']).toBeUndefined()
    expect(renderer.scene.children).toHaveLength(0)
  })
})
