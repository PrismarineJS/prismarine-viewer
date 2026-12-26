/* global Worker */
const THREE = require('three')
const Vec3 = require('vec3').Vec3
const { loadTexture, loadJSON } = globalThis.isElectron ? require('./utils.electron.js') : require('./utils')
const { EventEmitter } = require('events')
const { makeBlockMesh } = require('./special/blockMesh')
const { dispose3 } = require('./dispose')

function mod (x, n) {
  return ((x % n) + n) % n
}

class WorldRenderer {
  constructor (scene, numWorkers = 4) {
    this.sectionMeshs = {}
    this.active = false
    this.version = undefined
    this.assetsVersion = undefined
    // World Y bounds, fetched per version in setVersion. Defaults match pre-1.18.
    this.minY = 0
    this.worldHeight = 256
    this.boundsReady = Promise.resolve()
    this.boundsGeneration = 0
    this.scene = scene
    this.loadedChunks = {}
    this.sectionsOutstanding = new Set()
    this.renderUpdateEmitter = new EventEmitter()
    this.blockStatesData = undefined
    this.texturesDataUrl = undefined

    this.material = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, alphaTest: 0.1 })
    // Animated textures are packed as vertical runs of frames; each vertex
    // carries (frames, frametime, framestep) and the shader steps down the run
    // in ticks. The step is per-vertex rather than a uniform because tiles keep
    // their native resolution, so frame height varies across the atlas.
    this.uniforms = { time: { value: 0 } }
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', 'attribute vec3 animation;\nuniform float time;\n#include <common>')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_UV\nvUv.y += mod(floor(time / animation.y), animation.x) * animation.z;\n#endif')
    }

    this.workers = []
    for (let i = 0; i < numWorkers; i++) {
      // Node environement needs an absolute path, but browser needs the url of the file
      let src = __dirname
      if (typeof window !== 'undefined') src = 'worker.js'
      else src += '/worker.js'

      const worker = new Worker(src)
      worker.onmessage = ({ data }) => {
        if (data.type === 'geometry') {
          let mesh = this.sectionMeshs[data.key]
          if (mesh) {
            this.scene.remove(mesh)
            dispose3(mesh)
            delete this.sectionMeshs[data.key]
          }

          const chunkCoords = data.key.split(',')
          if (!this.loadedChunks[chunkCoords[0] + ',' + chunkCoords[2]]) return

          const geometry = new THREE.BufferGeometry()
          geometry.setAttribute('position', new THREE.BufferAttribute(data.geometry.positions, 3))
          geometry.setAttribute('normal', new THREE.BufferAttribute(data.geometry.normals, 3))
          geometry.setAttribute('color', new THREE.BufferAttribute(data.geometry.colors, 3))
          geometry.setAttribute('uv', new THREE.BufferAttribute(data.geometry.uvs, 2))
          geometry.setAttribute('animation', new THREE.BufferAttribute(data.geometry.animations, 3))
          geometry.setIndex(data.geometry.indices)

          mesh = new THREE.Mesh(geometry, this.material)
          mesh.position.set(data.geometry.sx, data.geometry.sy, data.geometry.sz)
          for (const entry of data.geometry.specialBlocks || []) {
            const child = makeBlockMesh(entry, this.blockLayers, this.portalShader, this.material, loadTexture)
            child.name = [entry.x, entry.y, entry.z].join(',')
            child.position.set(entry.x, entry.y, entry.z).sub(mesh.position)
            mesh.add(child)
          }
          mesh.dispose = () => { for (const child of mesh.children) child.dispose() }
          this.sectionMeshs[data.key] = mesh
          this.scene.add(mesh)
        } else if (data.type === 'sectionFinished') {
          this.sectionsOutstanding.delete(data.key)
          this.renderUpdateEmitter.emit('update')
        }
      }
      if (worker.on) worker.on('message', (data) => { worker.onmessage({ data }) })
      this.workers.push(worker)
    }
  }

  resetWorld () {
    this.active = false
    for (const mesh of Object.values(this.sectionMeshs)) {
      this.scene.remove(mesh)
      dispose3(mesh)
    }
    this.sectionMeshs = {}
    for (const worker of this.workers) {
      worker.postMessage({ type: 'reset' })
    }
  }

  setVersion (version, assetsVersion = version) {
    this.version = version
    this.assetsVersion = assetsVersion
    // Counter rather than a boundsReady comparison: loadJSON may call back
    // synchronously, before boundsReady is assigned.
    const generation = ++this.boundsGeneration
    this.boundsReady = new Promise(resolve => {
      loadJSON('worldBounds.json', (bounds) => {
        // A later setVersion() owns minY/worldHeight now.
        if (generation !== this.boundsGeneration) return resolve()
        // worldBounds.json only has entries for supportedVersions, while
        // version is the server's exact version, so fall back to the snapped
        // assets version (same major, hence same bounds) when it is absent.
        const { minY = 0, worldHeight = 256 } = bounds[version] ?? bounds[assetsVersion] ?? {}
        this.minY = minY
        this.worldHeight = worldHeight
        resolve()
      })
    })
    this.resetWorld()
    this.active = true
    for (const worker of this.workers) {
      worker.postMessage({ type: 'version', version })
    }

    this.updateTexturesData()
  }

  updateTexturesData () {
    loadTexture(this.texturesDataUrl || `textures/${this.assetsVersion}.png`, texture => {
      texture.magFilter = THREE.NearestFilter
      texture.minFilter = THREE.NearestFilter
      texture.flipY = false
      this.material.map = texture
      this.material.needsUpdate = true
    })

    const loadBlockStates = () => {
      return new Promise(resolve => {
        if (this.blockStatesData) return resolve(this.blockStatesData)
        return loadJSON(`blocksStates/${this.assetsVersion}.json`, resolve)
      })
    }
    const colors = this.assetsVersion === '26.4'
      ? new Promise(resolve => loadJSON('textures/26.4/biomeColors.json', resolve))
      : undefined
    const version = this.version
    const specialData = file => this.assetsVersion === '26.4'
      ? new Promise(resolve => loadJSON('textures/26.4/' + file + '.json', resolve))
      : undefined
    Promise.all([loadBlockStates(), colors, specialData('specialBlockModels'), specialData('portalShader')]).then(([blockStates, biomeColors, layers, shader]) => {
      if (this.version !== version) return
      this.blockLayers = layers
      this.portalShader = shader
      for (const worker of this.workers) {
        worker.postMessage({ type: 'blockStates', json: blockStates, biomeColors })
      }
    })
  }

  update (camera) {
    this.uniforms.time.value = performance.now() / 50
    for (const section of Object.values(this.sectionMeshs)) {
      for (const child of section.children) child.update(this.uniforms.time.value, camera)
    }
  }

  blockAction ({ pos, name, value }) {
    const section = this.sectionMeshs[[pos.x & ~15, pos.y & ~15, pos.z & ~15].join(',')]
    const block = section?.getObjectByName([pos.x, pos.y, pos.z].join(','))
    block?.action?.(name, value, performance.now() / 50)
  }

  addColumn (x, z, chunk) {
    this.loadedChunks[`${x},${z}`] = true
    for (const worker of this.workers) {
      worker.postMessage({ type: 'chunk', x, z, chunk })
    }
    // The worker cannot mesh anything until blockStates lands, so waiting on the
    // bounds fetch here costs no rendering latency.
    this.whenBoundsReady(() => {
      for (let y = this.minY; y < this.minY + this.worldHeight; y += 16) {
        const loc = new Vec3(x, y, z)
        this.setSectionDirty(loc)
        this.setSectionDirty(loc.offset(-16, 0, 0))
        this.setSectionDirty(loc.offset(16, 0, 0))
        this.setSectionDirty(loc.offset(0, 0, -16))
        this.setSectionDirty(loc.offset(0, 0, 16))
      }
    })
  }

  removeColumn (x, z) {
    delete this.loadedChunks[`${x},${z}`]
    for (const worker of this.workers) {
      worker.postMessage({ type: 'unloadChunk', x, z })
    }
    this.whenBoundsReady(() => {
      for (let y = this.minY; y < this.minY + this.worldHeight; y += 16) {
        this.setSectionDirty(new Vec3(x, y, z), false)
        const key = `${x},${y},${z}`
        const mesh = this.sectionMeshs[key]
        if (mesh) {
          this.scene.remove(mesh)
          dispose3(mesh)
        }
        delete this.sectionMeshs[key]
      }
    })
  }

  // fn must not run once a later setVersion() has replaced boundsReady.
  whenBoundsReady (fn) {
    const boundsReady = this.boundsReady
    boundsReady.then(() => {
      if (this.boundsReady === boundsReady) fn()
    })
  }

  setBlockStateId (pos, stateId) {
    for (const worker of this.workers) {
      worker.postMessage({ type: 'blockUpdate', pos, stateId })
    }
    this.setSectionDirty(pos)
    if (this.assetsVersion === '26.4') {
      const neighbors = value => [0, ...((value & 15) < 2 ? [-16] : (value & 15) > 13 ? [16] : [])]
      for (const dx of neighbors(pos.x)) {
        for (const dy of neighbors(pos.y)) {
          for (const dz of neighbors(pos.z)) {
            if (dx || dy || dz) this.setSectionDirty(pos.offset(dx, dy, dz))
          }
        }
      }
      return
    }
    if ((pos.x & 15) === 0) this.setSectionDirty(pos.offset(-16, 0, 0))
    if ((pos.x & 15) === 15) this.setSectionDirty(pos.offset(16, 0, 0))
    if ((pos.y & 15) === 0) this.setSectionDirty(pos.offset(0, -16, 0))
    if ((pos.y & 15) === 15) this.setSectionDirty(pos.offset(0, 16, 0))
    if ((pos.z & 15) === 0) this.setSectionDirty(pos.offset(0, 0, -16))
    if ((pos.z & 15) === 15) this.setSectionDirty(pos.offset(0, 0, 16))
  }

  setSectionDirty (pos, value = true) {
    // Dispatch sections to workers based on position
    // This guarantees uniformity accross workers and that a given section
    // is always dispatched to the same worker
    const hash = mod(Math.floor(pos.x / 16) + Math.floor(pos.y / 16) + Math.floor(pos.z / 16), this.workers.length)
    this.workers[hash].postMessage({ type: 'dirty', x: pos.x, y: pos.y, z: pos.z, value })
    this.sectionsOutstanding.add(`${Math.floor(pos.x / 16) * 16},${Math.floor(pos.y / 16) * 16},${Math.floor(pos.z / 16) * 16}`)
  }

  // Listen for chunk rendering updates emitted if a worker finished a render and resolve if the number
  // of sections not rendered are 0
  waitForChunksToRender () {
    // Must chain on boundsReady so every earlier addColumn has registered
    // its sections before the size check.
    return this.boundsReady.then(() => new Promise((resolve, reject) => {
      if (this.sectionsOutstanding.size === 0) {
        resolve()
        return
      }

      const updateHandler = () => {
        if (this.sectionsOutstanding.size === 0) {
          this.renderUpdateEmitter.removeListener('update', updateHandler)
          resolve()
        }
      }
      this.renderUpdateEmitter.on('update', updateHandler)
    }))
  }
}

module.exports = { WorldRenderer }
