const { entityVisual, observeSpawnData } = require('./entity/visualState')
const { spiral, ViewRect, chunkPos } = require('./simpleUtils')
const { Vec3 } = require('vec3')
const EventEmitter = require('events')
const { describeStack, supportsItem, itemContext } = require('./itemStack')
const { getVersion } = require('./version')

// Skin and cape texture URLs of a player entity (textures.minecraft.net on
// online-mode servers); nothing for other entities or players without skin data
function playerSkin (bot, e) {
  const skinData = e.username !== undefined && bot.players[e.username]?.skinData
  if (!skinData) return { skinModel: defaultSkinModel(e.uuid) }
  return { skin: skinData.url, skinModel: skinData.model, cape: skinData.capeUrl }
}

// Vanilla's DefaultPlayerSkin: a player without skin data is Alex when the Java hashCode of
// their UUID is odd, which is the xor of the lowest bit of each 32-bit quarter.
function defaultSkinModel (uuid) {
  if (typeof uuid !== 'string') return undefined
  const hex = uuid.replace(/-/g, '')
  if (hex.length !== 32) return undefined
  const odd = [7, 15, 23, 31].reduce((acc, i) => acc ^ parseInt(hex[i], 16), 0) & 1
  return odd ? 'slim' : undefined
}

const dyeColors = 'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ')

function frostbiteBaby (registry, entity) {
  if (entity.name !== 'frostbite') return undefined
  return Boolean(entity.metadata?.[registry.entitiesByName.frostbite.metadataKeys.indexOf('baby')])
}

function cushionColor (registry, entity) {
  if (entity.name !== 'cushion') return undefined
  const index = registry.entitiesByName.cushion?.metadataKeys.indexOf('color')
  return dyeColors[entity.metadata?.[index]]
}

// A dropped item's stack lives in the entity's metadata, keyed by the raw metadata index.
function droppedItem (bot, entity) {
  if (entity.name !== 'item' || !entity.metadata) return {}
  const keys = bot.registry.entitiesByName?.item?.metadataKeys
  const slots = keys ? [entity.metadata[keys.indexOf('item')]] : Object.values(entity.metadata)
  for (const slot of slots) {
    if (!slot || slot.present === false || slot.itemCount === 0) continue
    const itemName = bot.registry.items[slot.itemId ?? slot.blockId]?.name
    if (!itemName) continue
    if (getVersion(bot.version) !== '26.4') return { itemName }
    const itemStack = describeStack(bot.registry, slot)
    return { itemName, itemStack, itemContext: isNeedle(modelName(itemStack)) ? itemContext(bot, entity) : {} }
  }
  return {}
}

const modelName = stack => (stack?.components?.item_model || stack?.name || '').replace(/^minecraft:/, '')
const isNeedle = name => ['clock', 'compass', 'recovery_compass'].includes(name)

class WorldView extends EventEmitter {
  constructor (world, viewDistance, position = new Vec3(0, 0, 0), emitter = null) {
    super()
    this.world = world
    this.viewDistance = viewDistance
    this.loadedChunks = {}
    // loadChunk awaits the world, so a load can finish after its column was unloaded or the world
    // was replaced. Each load records a token under its column key and the world generation it read
    // from; it only emits if both are still current once the column arrives.
    this.pendingLoads = {}
    this.nextLoadToken = 0
    this.worldGeneration = 0
    this.lastPos = new Vec3(0, 0, 0).update(position)
    this.emitter = emitter || this

    this.listeners = {}
    this.blockActionListeners = {}
    this.packetListeners = new Map()
    this.emitter.on('mouseClick', async (click) => {
      const ori = new Vec3(click.origin.x, click.origin.y, click.origin.z)
      const dir = new Vec3(click.direction.x, click.direction.y, click.direction.z)
      const block = this.world.raycast(ori, dir, 256)
      if (!block) return
      this.emit('blockClicked', block, block.face, click.button)
    })
  }

  listenToBot (bot) {
    const worldView = this
    const needles = new Map()
    const bobbers = new Set()
    const displayNeedles = new Map()
    function trackedVisual (entity) {
      const state = entityVisual(bot, entity)
      if (isNeedle(modelName(state.visual?.itemStack))) displayNeedles.set(entity.id, entity)
      else displayNeedles.delete(entity.id)
      return state
    }
    const trackedItem = entity => {
      const item = droppedItem(bot, entity)
      if (getVersion(bot.version) === '26.4') {
        if (entity.name === 'fishing_bobber' && entity.objectData === bot.entity.id) bobbers.add(entity.id)
        if (isNeedle(modelName(item.itemStack))) needles.set(entity.id, entity)
        else needles.delete(entity.id)
      }
      return item
    }
    if (getVersion(bot.version) === '26.4' && bot._client) {
      const stopObserving = observeSpawnData(bot)
      const onSpawn = packet => {
        const e = bot.entities[packet.entityId]
        if (e?.name === 'falling_block') this.emitter.emit('entity', { id: e.id, name: e.name, pos: e.position, ...entityVisual(bot, e) })
      }
      bot._client.on('spawn_entity', onSpawn)
      this.packetListeners.set(bot, () => {
        bot._client.removeListener('spawn_entity', onSpawn)
        stopObserving()
      })
    }
    this.listeners[bot.username] = {
      // 'move': botPosition,
      entitySpawn: function (e) {
        if (e === bot.entity) return
        worldView.emitter.emit('entity', { id: e.id, name: e.name, pos: e.position, width: e.width, height: e.height, username: e.username, riding: !!e.vehicle, ...trackedItem(e), cushionColor: cushionColor(bot.registry, e), frostbiteBaby: frostbiteBaby(bot.registry, e), pitch: e.pitch, yaw: e.yaw, ...trackedVisual(e), ...playerSkin(bot, e) })
      },
      entityUpdate: function (e) {
        const state = trackedVisual(e)
        if (state.visual) worldView.emitter.emit('entity', { id: e.id, name: e.name, pos: e.position, yaw: e.yaw, pitch: e.pitch, ...state })
        if (e.name === 'frostbite') worldView.emitter.emit('entity', { id: e.id, name: e.name, pos: e.position, width: e.width, height: e.height, frostbiteBaby: frostbiteBaby(bot.registry, e) })
        const color = cushionColor(bot.registry, e)
        if (color) worldView.emitter.emit('entity', { id: e.id, name: e.name, pos: e.position, width: e.width, height: e.height, cushionColor: color })
        const item = trackedItem(e)
        if (item.itemName !== undefined) worldView.emitter.emit('entity', { id: e.id, pos: e.position, ...item })
      },
      entityMoved: function (e) {
        worldView.emitter.emit('entity', { id: e.id, pos: e.position, pitch: e.pitch, yaw: e.yaw })
      },
      entityAttach: function (e) {
        worldView.emitter.emit('entity', { id: e.id, riding: true })
      },
      entityDetach: function (e) {
        worldView.emitter.emit('entity', { id: e.id, riding: false })
      },
      entityHurt: function (e) {
        worldView.emitter.emit('entity', { id: e.id, hurt: true })
      },
      entityGone: function (e) {
        displayNeedles.delete(e.id)
        needles.delete(e.id)
        bobbers.delete(e.id)
        worldView.emitter.emit('entity', { id: e.id, delete: true })
      },
      chunkColumnLoad: function (pos) {
        worldView.loadChunk(pos)
      },
      chunkColumnUnload: function (pos) {
        worldView.unloadChunk(pos)
      },
      // A dimension change or server transfer unloads every column (each arrives above as a
      // chunkColumnUnload) and may replace bot.world with a fresh object; follow it so chunks that
      // load afterwards are read from the world the bot is now in, not the one it left.
      login: function () {
        worldView.setWorld(bot.world)
      },
      blockEntityData: function (block) {
        if (getVersion(bot.version) !== '26.4' || !block) return
        const pos = block.position
        const origin = new Vec3(pos.x & ~15, 0, pos.z & ~15)
        if (worldView.loadedChunks[origin.x + ',' + origin.z]) worldView.loadChunk(origin)
      },
      blockUpdate: function (oldBlock, newBlock) {
        const stateId = newBlock.stateId ? newBlock.stateId : ((newBlock.type << 4) | newBlock.metadata)
        worldView.emitter.emit('blockUpdate', { pos: oldBlock.position, stateId })
      }
    }

    if (getVersion(bot.version) === '26.4') {
      const hands = this.listeners[bot.username]
      let lastHeld
      let heldSince
      let wasUsing = false
      let ticks = 0
      const refresh = () => {
        const held = describeStack(bot.registry, bot.heldItem)
        const using = !!bot.usingHeldItem
        if (using && !wasUsing) heldSince = ticks
        wasUsing = using
        const name = modelName(held)
        const display = bot.settings?.mainHand === 'left' ? 'firstperson_lefthand' : 'firstperson_righthand'
        const context = isNeedle(name) ? { ...itemContext(bot, bot.entity), tick: ticks } : {}
        context.display = display
        context.using = using
        if (using) {
          context.useTicks = ticks - heldSince
          context.useRemaining = (name === 'brush' ? 200 : 72000) - context.useTicks
          if (name === 'crossbow') {
            const level = bot.heldItem?.enchants?.find(e => e.name === 'quick_charge')?.lvl || 0
            context.chargeDuration = Math.max(1, 25 - 5 * level)
          }
        }
        if (name === 'fishing_rod') context.cast = bobbers.size > 0
        const packet = supportsItem(held) ? { stack: held, context } : { stack: null }
        const key = JSON.stringify(packet)
        if (key !== lastHeld) this.emitter.emit('heldItemModel', packet)
        lastHeld = key
      }
      hands.heldItemChanged = refresh
      hands.physicsTick = () => {
        ticks++
        refresh()
        for (const entity of displayNeedles.values()) {
          this.emitter.emit('entity', { id: entity.id, displayItemContext: { ...itemContext(bot, entity), tick: ticks } })
        }
        for (const entity of needles.values()) {
          const item = droppedItem(bot, entity)
          item.itemContext.tick = ticks
          this.emitter.emit('entity', { id: entity.id, ...item })
        }
      }
      refresh()
    }

    for (const [evt, listener] of Object.entries(this.listeners[bot.username])) {
      bot.on(evt, listener)
    }

    if (getVersion(bot.version) === '26.4' && bot._client) {
      const listener = packet => {
        const name = bot.registry.blocks[packet.blockId]?.name
        if (packet.byte1 === 1 && (name === 'decorated_pot' || name === 'end_gateway')) {
          this.emitter.emit('specialBlockAction', { pos: packet.location, name, value: packet.byte2 })
        }
      }
      bot._client.on('block_action', listener)
      this.blockActionListeners[bot.username] = listener
    }
    for (const id in bot.entities) {
      const e = bot.entities[id]
      if (e && e !== bot.entity) {
        this.emitter.emit('entity', { id: e.id, name: e.name, pos: e.position, width: e.width, height: e.height, username: e.username, riding: !!e.vehicle, ...trackedItem(e), cushionColor: cushionColor(bot.registry, e), frostbiteBaby: frostbiteBaby(bot.registry, e), pitch: e.pitch, yaw: e.yaw, ...trackedVisual(e), ...playerSkin(bot, e) })
      }
    }
  }

  removeListenersFromBot (bot) {
    this.packetListeners.get(bot)?.()
    this.packetListeners.delete(bot)
    for (const [evt, listener] of Object.entries(this.listeners[bot.username])) {
      bot.removeListener(evt, listener)
    }
    if (this.blockActionListeners[bot.username]) {
      bot._client.removeListener('block_action', this.blockActionListeners[bot.username])
      delete this.blockActionListeners[bot.username]
    }
    delete this.listeners[bot.username]
  }

  async init (pos) {
    const [botX, botZ] = chunkPos(pos)

    const positions = []
    spiral(this.viewDistance * 2, this.viewDistance * 2, (x, z) => {
      const p = new Vec3((botX + x) * 16, 0, (botZ + z) * 16)
      positions.push(p)
    })

    this.lastPos.update(pos)
    await this._loadChunks(positions)
  }

  async _loadChunks (positions, sliceSize = 5, waitTime = 0) {
    for (let i = 0; i < positions.length; i += sliceSize) {
      await new Promise((resolve) => setTimeout(resolve, waitTime))
      await Promise.all(positions.slice(i, i + sliceSize).map(p => this.loadChunk(p)))
    }
  }

  setWorld (world) {
    this.world = world
    this.worldGeneration++
  }

  async loadChunk (pos) {
    const [botX, botZ] = chunkPos(this.lastPos)
    const dx = Math.abs(botX - Math.floor(pos.x / 16))
    const dz = Math.abs(botZ - Math.floor(pos.z / 16))
    if (dx < this.viewDistance && dz < this.viewDistance) {
      const key = `${pos.x},${pos.z}`
      const token = ++this.nextLoadToken
      const generation = this.worldGeneration
      this.pendingLoads[key] = token
      const column = await this.world.getColumnAt(pos)
      if (this.pendingLoads[key] !== token || this.worldGeneration !== generation) return
      delete this.pendingLoads[key]
      if (column) {
        const chunk = column.toJson()
        this.emitter.emit('loadChunk', { x: pos.x, z: pos.z, chunk })
        this.loadedChunks[key] = true
      }
    }
  }

  unloadChunk (pos) {
    this.emitter.emit('unloadChunk', { x: pos.x, z: pos.z })
    delete this.loadedChunks[`${pos.x},${pos.z}`]
    delete this.pendingLoads[`${pos.x},${pos.z}`]
  }

  async updatePosition (pos, force = false) {
    const [lastX, lastZ] = chunkPos(this.lastPos)
    const [botX, botZ] = chunkPos(pos)
    if (lastX !== botX || lastZ !== botZ || force) {
      const newView = new ViewRect(botX, botZ, this.viewDistance)
      for (const coords of Object.keys(this.loadedChunks)) {
        const x = parseInt(coords.split(',')[0])
        const z = parseInt(coords.split(',')[1])
        const p = new Vec3(x, 0, z)
        if (!newView.contains(Math.floor(x / 16), Math.floor(z / 16))) {
          this.unloadChunk(p)
        }
      }
      const positions = []
      spiral(this.viewDistance * 2, this.viewDistance * 2, (x, z) => {
        const p = new Vec3((botX + x) * 16, 0, (botZ + z) * 16)
        if (!this.loadedChunks[`${p.x},${p.z}`]) {
          positions.push(p)
        }
      })
      this.lastPos.update(pos)
      await this._loadChunks(positions)
    } else {
      this.lastPos.update(pos)
    }
  }
}

module.exports = { WorldView }
