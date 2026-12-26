const assert = require('node:assert/strict')
const EventEmitter = require('node:events')
const { WorldView } = require('../viewer/lib/worldView')
const { observeSpawnData } = require('../viewer/lib/entity/visualState')

for (const version of ['26.4', '26.4.1']) {
  const registry = require('minecraft-data')(version)
  const bot = Object.assign(new EventEmitter(), { version, registry, _client: new EventEmitter(), entities: {}, username: 'observer' })
  const stopObserver = observeSpawnData(bot)
  const falling = { id: 1, name: 'falling_block', position: { x: 4, y: 70, z: 3 } }
  bot.entities[1] = falling
  bot._client.emit('spawn_entity', { entityId: 1, objectData: registry.blocksByName.red_sand.defaultState })
  const view = new WorldView({}, 0)
  const events = []
  view.on('entity', packet => events.push(packet))
  view.listenToBot(bot)
  assert.equal(events.pop().visual.block.name, 'red_sand')
  bot._client.emit('spawn_entity', { entityId: 1, objectData: registry.blocksByName.anvil.defaultState })
  assert.equal(events.pop().visual.block.name, 'anvil')
  const cloud = { id: 2, name: 'area_effect_cloud', position: falling.position, metadata: {} }
  bot.emit('entitySpawn', cloud)
  assert.equal(events.pop().name, cloud.name)
  cloud.metadata[registry.entitiesByName.area_effect_cloud.metadataKeys.indexOf('radius')] = 4
  bot.emit('entityUpdate', cloud)
  assert.equal(events.pop().visual.radius, 4)
  bot.emit('entityGone', cloud)
  assert.deepEqual(events.pop(), { id: 2, delete: true })
  const display = { id: 3, name: 'item_display', position: falling.position, metadata: {} }
  const keys = registry.entitiesByName.item_display.metadataKeys
  display.metadata[keys.indexOf('item_stack')] = { itemId: registry.itemsByName.clock.id, itemCount: 1 }
  display.metadata[keys.indexOf('item_display')] = 8
  bot.emit('entitySpawn', display)
  const spawn = events.pop()
  assert.equal(spawn.visual.itemStack.name, 'clock')
  assert.equal(spawn.visual.itemContext.display, 'fixed')
  bot.emit('physicsTick')
  assert.equal(events.pop().displayItemContext.tick, 1)
  view.removeListenersFromBot(bot)
  stopObserver()
  assert.equal(bot._client.listenerCount('spawn_entity'), 0)
}
console.log('Falling block snapshot and live state, cloud spawn, metadata, removal, and observer cleanup passed')
