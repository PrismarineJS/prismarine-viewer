const sheets = {
  allay: 'allay/allay',
  armadillo: 'armadillo/armadillo',
  axolotl: 'axolotl/axolotl_lucy',
  bamboo_raft: 'boat/bamboo',
  bamboo_chest_raft: 'chest_boat/bamboo',
  breeze: 'breeze/breeze',
  breeze_wind_charge: 'projectiles/wind_charge',
  camel: 'camel/camel',
  camel_husk: 'camel/camel_husk',
  copper_golem: 'copper_golem/copper_golem',
  creaking: 'creaking/creaking',
  end_crystal: 'end_crystal/end_crystal',
  frog: 'frog/frog_temperate',
  furnace_minecart: 'minecart/minecart',
  happy_ghast: 'ghast/happy_ghast',
  goat: 'goat/goat',
  nautilus: 'nautilus/nautilus',
  sniffer: 'sniffer/sniffer',
  spawner_minecart: 'minecart/minecart',
  tadpole: 'tadpole/tadpole',
  warden: 'warden/warden',
  wind_charge: 'projectiles/wind_charge',
  zombie_nautilus: 'nautilus/zombie_nautilus'
}
const effects = ['area_effect_cloud', 'lightning_bolt']
const displays = ['block_display', 'falling_block', 'glow_item_frame', 'item_display', 'item_frame', 'ominous_item_spawner', 'painting', 'text_display', 'tnt']
const specials = new Set([...Object.keys(sheets), ...displays, ...effects])
module.exports = { sheets, effects, specials }
