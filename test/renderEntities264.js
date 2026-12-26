// Run after asset installation with esbuild, playwright-core and Chromium available.
// CHROME_PATH can point to an existing Chromium installation.
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const { build } = require('esbuild')
const { chromium } = require('playwright-core')
const inventory = require('./fixtures/missingEntities264.json')
const root = path.resolve(__dirname, '..')

async function main () {
  const bundle = await build({
    stdin: { contents: "window.THREE = require('three'); window.Entities = require('./viewer/lib/entities').Entities", resolveDir: root },
    bundle: true,
    write: false,
    plugins: [{
      name: 'browser-assets',
      setup (b) {
        b.onResolve({ filter: /^\.\.\/utils(\.electron\.js)?$/ }, () => ({ path: path.join(root, 'viewer/lib/utils.web.js') }))
        b.onResolve({ filter: /^canvas$/ }, () => ({ path: 'canvas', namespace: 'empty' }))
        b.onLoad({ filter: /.*/, namespace: 'empty' }, () => ({ contents: '' }))
      }
    }]
  })
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ['--enable-unsafe-swiftshader', '--disable-background-networking'] })
  try {
    const page = await browser.newPage()
    const missing = []
    await page.route('**/*', async route => {
      const file = new URL(route.request().url()).pathname
      if (file === '/') return route.fulfill({ contentType: 'text/html', body: '<canvas></canvas>' })
      try {
        await route.fulfill({ body: await fs.readFile(path.join(root, 'public', file)), contentType: file.endsWith('.json') ? 'application/json' : 'image/png' })
      } catch { missing.push(file); await route.abort() }
    })
    await page.goto('http://viewer.invalid/')
    await page.addScriptTag({ content: bundle.outputFiles[0].text })
    const result = await page.evaluate(async names => {
      const THREE = window.THREE
      const scene = new THREE.Scene()
      scene.add(new THREE.AmbientLight(0xffffff))
      const entities = new window.Entities(scene)
      entities.setVersion('26.4')
      const renderer = new THREE.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true })
      renderer.setSize(128, 128)
      const ctx = renderer.getContext()
      const result = {}
      for (const name of names) {
        const visual = { text: { text: 'Display' }, item: 'diamond', direction: 3, radius: 2 }
        if (name === 'item_display' || name.includes('item_frame')) {
          visual.item = 'shield'
          visual.itemStack = { name: 'shield', components: { base_color: 'blue', banner_patterns: [{ pattern: 'stripe_center', color: 'red' }] } }
          visual.itemContext = { display: 'fixed' }
        }
        if (['block_display', 'falling_block'].includes(name)) visual.block = { name: 'oak_stairs', properties: { facing: 'north', half: 'bottom', shape: 'straight' } }
        entities.update({ id: 1, name, pos: { x: 0, y: 0, z: 0 }, visual })
        const model = entities.entities[1]
        await model.ready
        let ready = false
        for (let i = 0; i < 200 && !ready; i++) {
          await new Promise(resolve => setTimeout(resolve, 20))
          const draws = []
          model.traverseVisible(o => { if (o.geometry) draws.push(o) })
          ready = draws.length > 0 && draws.every(o => [].concat(o.material).every(m => m.map?.image || name === 'lightning_bolt'))
          if (name.includes('item_frame')) ready &&= draws.length > 1
        }
        if (visual.itemStack) {
          const maps = []
          model.traverseVisible(o => { if (o.material?.map?.image) maps.push(o.material.map.image.src) })
          if (!maps.some(url => url?.endsWith('/entity/shield/stripe_center.png'))) throw Error(name + ' lost its item stack pattern')
        }
        if (!ready) throw Error(name + ' assets did not load')
        const bounds = new THREE.Box3().setFromObject(model)
        const center = bounds.getCenter(new THREE.Vector3())
        const size = bounds.getSize(new THREE.Vector3()).length()
        if (!Number.isFinite(size) || size <= 0) throw Error(name + ' invalid bounds')
        const camera = new THREE.OrthographicCamera(-size / 2, size / 2, size / 2, -size / 2, 0.001, size * 5)
        camera.position.copy(center).add(new THREE.Vector3(0.5, 0.4, 1).normalize().multiplyScalar(size * 2))
        camera.lookAt(center)
        renderer.render(scene, camera)
        const pixels = new Uint8Array(128 * 128 * 4)
        ctx.readPixels(0, 0, 128, 128, ctx.RGBA, ctx.UNSIGNED_BYTE, pixels)
        result[name] = pixels.filter((v, index) => index % 4 === 3 && v > 0).length
        entities.update({ id: 1, delete: true })
        if (model.parent || entities.entities[1]) throw Error(name + ' remained in scene')
      }
      renderer.dispose()
      return result
    }, [...inventory.visible, ...inventory.effects])
    assert.deepEqual(missing, [])
    for (const [name, pixels] of Object.entries(result)) assert.ok(pixels > 0, name + ' drew no pixels')
    console.log(result)
  } finally { await browser.close() }
}

main().catch(e => { console.error(e); process.exitCode = 1 })
