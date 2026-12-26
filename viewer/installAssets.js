const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const Zip = require('adm-zip')
const { makeTextureAtlas } = require('./lib/atlas')
const { prepareBlocksStates } = require('./lib/modelsBuilder')
const { supportedVersions } = require('./lib/version')

const root = path.resolve(__dirname, '../public')
const sha1 = '4c2bf9e253762186ec9d85a4583ace96caa2a82e'
const checksum = data => crypto.createHash('sha1').update(data).digest('hex')
const writeJSON = (file, value) => fs.writeFileSync(file, JSON.stringify(value))

async function client () {
  const override = process.env.PRISMARINE_VIEWER_CLIENT_JAR
  const cache = path.join(process.env.npm_config_cache || process.env.XDG_CACHE_HOME || path.join(os.homedir(), '.cache'), 'prismarine-viewer')
  const file = override || path.join(cache, sha1 + '.jar')
  if (fs.existsSync(file)) {
    const bytes = fs.readFileSync(file)
    if (checksum(bytes) === sha1) return bytes
    if (override) throw Error('26.4 client SHA-1 mismatch: ' + file)
  } else if (override) throw Error('Missing 26.4 client: ' + file)
  const response = await fetch('https://piston-data.mojang.com/v1/objects/' + sha1 + '/client.jar')
  if (!response.ok) throw Error('Mojang client download returned ' + response.status)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (checksum(bytes) !== sha1) throw Error('Downloaded 26.4 client SHA-1 mismatch')
  fs.mkdirSync(cache, { recursive: true })
  const tmp = file + '.' + crypto.randomUUID()
  fs.writeFileSync(tmp, bytes)
  fs.renameSync(tmp, file)
  return bytes
}

function itemTexture (definition, models, textures, directory, itemName) {
  function resolve (name) {
    const model = models[name.replace(/^minecraft:/, '')]
    if (!model) return {}
    return { ...(model.parent ? resolve(model.parent) : {}), ...model.textures }
  }
  function visit (node) {
    if (!node) return
    if (typeof node.model === 'string' || node.base) {
      const refs = resolve(node.base || node.model)
      const layers = Object.keys(refs).filter(key => /^layer\d+$/.test(key)).sort().map(key => refs[key].replace(/^minecraft:/, ''))
      if (layers.length && (layers.length > 1 || node.tints?.length) && layers.every(layer => layer.startsWith('item/') && textures.has(layer))) {
        return require('./lib/itemLayers').flattenItem(directory, itemName, layers, node.tints)
      }
      for (let sprite of [refs.layer0, refs.particle, ...Object.values(refs)]) {
        const seen = new Set()
        while (typeof sprite === 'string' && sprite.startsWith('#') && !seen.has(sprite)) {
          seen.add(sprite)
          sprite = refs[sprite.slice(1)]
        }
        sprite = (sprite?.sprite || sprite || '').replace(/^minecraft:/, '')
        if (textures.has(sprite)) return sprite.replace(/^item\//, 'items/')
      }
    }
    for (const child of [node.on_false, node.fallback, ...(node.models || []), ...(node.entries || []).map(e => e.model), ...(node.cases || []).map(e => e.model), node.on_true]) {
      const texture = visit(child)
      if (texture) return texture
    }
  }
  return visit(definition.model)
}

function officialAssets (bytes, directory) {
  const blocksStates = {}
  const models = {}
  const items = {}
  const sprites = new Set()
  const visualDefinitions = {}
  const biomes = {}
  const zip = new Zip(bytes)
  for (const entry of zip.getEntries()) {
    const biome = /^data\/minecraft\/worldgen\/biome\/(.+)\.json$/.exec(entry.entryName)
    if (biome) biomes[biome[1]] = JSON.parse(entry.getData())
    const match = /^assets\/minecraft\/(blockstates|models|items|textures|atlases|particles|equipment)\/(.+)\.(json|png|png\.mcmeta)$/.exec(entry.entryName)
    if (!match) continue
    const [, kind, name, ext] = match
    if (kind === 'textures') {
      const local = name.replace(/^block\//, 'blocks/').replace(/^item\//, 'items/')
      const file = path.join(directory, local + '.' + ext)
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, entry.getData())
      if (ext === 'png') sprites.add(name)
    } else {
      const target = { models, items, blockstates: blocksStates }[kind] || (visualDefinitions[kind] ??= {})
      target[name] = JSON.parse(entry.getData())
    }
  }
  writeJSON(path.join(directory, 'specialBlockModels.json'), require('./lib/special/blockLayers').blockLayers(zip))
  writeJSON(path.join(directory, 'portalShader.json'), require('./lib/special/portalShader').portalShader(zip))
  require('./lib/itemPalettes').writeItemPalettes(directory, visualDefinitions.atlases.items)
  writeJSON(path.join(directory, 'biomeColors.json'), require('./lib/biomeColors').biomeColors(directory, biomes))
  require('./lib/entity/javaLayers').writeEntityLayers(zip, directory)
  const registry = require('minecraft-data')('26.4')
  const coverage = { clientSha1: sha1, blocks: registry.blocksArray.length, items: registry.itemsArray.length, entities: registry.entitiesArray.length, itemsWithoutSprite: [], entitiesWithoutGeometry: [], blocksWithoutElements: [] }
  for (const { name } of registry.blocksArray) {
    if (!blocksStates[name]) throw Error('Missing official blockstate ' + name)
  }
  const itemIndex = registry.itemsArray.map(({ name }) => {
    if (!items[name]) throw Error('Missing official item definition ' + name)
    const texture = itemTexture(items[name], models, sprites, directory, name)
    if (!texture) coverage.itemsWithoutSprite.push(name)
    return { name, texture }
  })
  writeJSON(path.join(directory, 'items_textures.json'), itemIndex)
  writeJSON(path.join(directory, 'item_definitions.json'), items)
  writeJSON(path.join(directory, 'models.json'), models)
  for (const [kind, definitions] of Object.entries(visualDefinitions)) writeJSON(path.join(directory, kind + '.json'), definitions)
  writeJSON(path.join(directory, 'blocks_states.json'), blocksStates)
  const blocksModels = Object.fromEntries(Object.entries(models).filter(([name]) => name.startsWith('block/')).map(([name, model]) => [name.slice(6), model]))
  writeJSON(path.join(directory, 'blocks_models.json'), blocksModels)
  const { PNG } = require('pngjs')
  const layers = new PNG({ width: 64, height: 128 })
  for (const [index, name] of ['frostbite', 'frostbite_outer_layer'].entries()) {
    const image = PNG.sync.read(fs.readFileSync(path.join(directory, 'entity/zombie', name + '.png')))
    PNG.bitblt(image, layers, 0, 0, 64, 64, 0, index * 64)
  }
  fs.writeFileSync(path.join(directory, 'entity/zombie/frostbite_layers.png'), PNG.sync.write(layers))
  const geometry = require('./lib/entity/entities.json')
  const mappings = require('./lib/entity/modernModels')
  for (const name of [...registry.entitiesArray.map(entity => entity.name), 'player_slim']) {
    if (name === 'item') continue
    const mapping = mappings[name]
    const base = geometry[mapping?.model || name]
    const layers = mapping?.geometry || base?.geometry || mappings[mapping?.model]?.geometry
    if (!layers) {
      coverage.entitiesWithoutGeometry.push(name)
      continue
    }
    for (const layer of Object.keys(layers)) {
      const ref = mapping?.textures?.[layer] || base?.textures[layer]
      if (ref && !fs.existsSync(path.join(directory, ref.slice('textures/'.length) + '.png'))) {
        throw Error('Missing entity texture ' + name + '/' + layer + ': ' + ref)
      }
    }
  }
  coverage.itemsWithDynamicOrSpecialModels = Object.keys(items).filter(name => items[name].model.type !== 'minecraft:model')
  coverage.itemsWithTintInstructions = Object.keys(items).filter(name => JSON.stringify(items[name]).includes('"tints"'))
  coverage.modelsWithMultipleSpriteLayers = Object.keys(models).filter(name => models[name].textures?.layer1)
  coverage.textureCount = sprites.size
  return { blocksStates, blocksModels, directory, coverage }
}

function generate (version, stage, assets) {
  const out = path.join(stage, 'textures', version)
  if (out !== assets.directory) fs.cpSync(assets.directory, out, { recursive: true })
  if (assets.coverage) {
    assets.coverage.staticContainerModels = require('./lib/containerModels').addContainers(assets)
    // Vanilla uses item sprites as the particle texture on invisible utility blocks.
    for (const [key, model] of Object.entries(assets.blocksModels)) {
      for (const [field, value] of Object.entries(model.textures || {})) {
        if (typeof value !== 'string' || !value.startsWith('minecraft:item/')) continue
        const local = 'item_' + value.slice('minecraft:item/'.length)
        fs.copyFileSync(path.join(out, 'items', value.slice('minecraft:item/'.length) + '.png'), path.join(out, 'blocks', local + '.png'))
        assets.blocksModels[key].textures[field] = 'block/' + local
      }
    }
  }
  const finalAtlas = makeTextureAtlas(assets)
  finalAtlas.json.textures['minecraft:missingno'] = finalAtlas.json.textures.missing_texture
  const states = prepareBlocksStates(assets, finalAtlas)
  if (assets.coverage) {
    assets.coverage.blocksWithSpecialRenderer = []
    for (const [name, state] of Object.entries(states)) {
      const kind = require('./lib/special/blockKinds').blockKind(name)
      if (kind) {
        state.specialRenderer = kind
        assets.coverage.blocksWithSpecialRenderer.push(name)
      }
      const variants = [...Object.values(state.variants || {}), ...(state.multipart || []).map(part => part.apply)].flat()
      if (variants.every(v => !v.model.elements.length)) assets.coverage.blocksWithoutElements.push(name)
    }
    const invisible = ['air', 'barrier', 'cave_air', 'light', 'structure_void', 'void_air']
    const special = ['water', 'lava', 'bubble_column']
    assets.coverage.intentionallyInvisibleBlocks = invisible
    assets.coverage.blocksWithoutVisibleGeometry = assets.coverage.blocksWithoutElements.filter(id => !invisible.includes(id) && !special.includes(id) && !states[id].specialRenderer)
    assets.coverage.intentionallyInvisibleEntities = ['interaction', 'marker']
    const { specials, effects } = require('./lib/entity/specialCatalog')
    assets.coverage.renderedEntityEffects = effects
    assets.coverage.specialEntityRenderers = [...specials].filter(id => !effects.includes(id))
    assets.coverage.effectsWithoutRenderer = effects.filter(id => !specials.has(id))
    assets.coverage.visibleEntitiesWithoutGeometry = assets.coverage.entitiesWithoutGeometry.filter(id =>
      !assets.coverage.intentionallyInvisibleEntities.includes(id) && !specials.has(id))
    writeJSON(path.join(out, 'coverage.json'), assets.coverage)
  }
  fs.writeFileSync(path.join(stage, 'textures', version + '.png'), finalAtlas.image)
  writeJSON(path.join(stage, 'blocksStates', version + '.json'), states)
}

async function main () {
  const bytes = await client()
  const stage = fs.mkdtempSync(path.join(root, '.assets-'))
  try {
    fs.mkdirSync(path.join(stage, 'blocksStates'))
    fs.mkdirSync(path.join(stage, 'textures'))
    const bounds = {}
    for (const version of supportedVersions) {
      const chunk = new (require('prismarine-chunk')(version))()
      bounds[version] = { minY: chunk.minY ?? 0, worldHeight: chunk.worldHeight ?? 256 }
      const assets = version === '26.4' ? officialAssets(bytes, path.join(stage, 'textures', version)) : require('minecraft-assets')(version)
      generate(version, stage, assets)
    }
    writeJSON(path.join(stage, 'worldBounds.json'), bounds)
    const inventory = {}
    function record (relative, base) {
      const stat = fs.statSync(path.join(base, relative))
      if (stat.isDirectory()) {
        for (const child of fs.readdirSync(path.join(base, relative))) record(relative + '/' + child, base)
      } else inventory[relative] = stat.size
    }
    for (const file of ['index.html', 'index.js', 'worker.js']) record(file, root)
    for (const file of ['worldBounds.json', 'blocksStates/26.4.json', 'textures/26.4.png', 'textures/26.4']) record(file, stage)
    for (const file of fs.readdirSync(stage)) fs.cpSync(path.join(stage, file), path.join(root, file), { recursive: true })
    writeJSON(path.join(stage, '26.4-files.json'), inventory)
    fs.renameSync(path.join(stage, '26.4-files.json'), path.join(root, '26.4-files.json'))
  } finally {
    fs.rmSync(stage, { recursive: true, force: true })
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
