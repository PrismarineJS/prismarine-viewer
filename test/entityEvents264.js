const assert = require('node:assert/strict')
const EventEmitter = require('node:events')
const { WorldView } = require('../viewer/lib/worldView')
const { observeSpawnData } = require('../viewer/lib/entity/visualState')
const registry = require('minecraft-data')('26.4')
const bot = Object.assign(new EventEmitter(), { version: '26.4', registry, _client: new EventEmitter(), entities: {}, username: 'observer' })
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
view.removeListenersFromBot(bot)
stopObserver()
assert.equal(bot._client.listenerCount('spawn_entity'), 0)
console.log('Falling block snapshot and live state, cloud spawn, metadata, removal, and observer cleanup passed')
