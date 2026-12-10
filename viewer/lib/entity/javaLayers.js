const { reader } = require('../special/readLayer')
const fs = require('node:fs')
const path = require('node:path')

const builders = {
  allay: 'animal/allay/AllayModel',
  armadillo: 'animal/armadillo/AdultArmadilloModel',
  armadillo_baby: 'animal/armadillo/BabyArmadilloModel',
  axolotl: 'animal/axolotl/AdultAxolotlModel',
  axolotl_baby: 'animal/axolotl/BabyAxolotlModel',
  bamboo_raft: ['object/boat/RaftModel', 'createRaftModel'],
  bamboo_chest_raft: ['object/boat/RaftModel', 'createChestRaftModel'],
  breeze: 'monster/breeze/BreezeModel',
  breeze_wind: ['monster/breeze/BreezeModel', 'createWindLayer'],
  camel: 'animal/camel/AdultCamelModel',
  camel_baby: 'animal/camel/BabyCamelModel',
  copper_golem: 'animal/golem/CopperGolemModel',
  creaking: 'monster/creaking/CreakingModel',
  end_crystal: 'object/crystal/EndCrystalModel',
  frog: 'animal/frog/FrogModel',
  minecart: 'object/cart/MinecartModel',
  goat: 'animal/goat/GoatModel',
  happy_ghast: ['animal/ghast/HappyGhastModel', 'createBodyLayer', [false, { inflate: 0 }]],
  goat_baby: 'animal/goat/BabyGoatModel',
  happy_ghast_baby: ['animal/ghast/HappyGhastModel', 'createBodyLayer', [true, { inflate: 0 }]],
  sniffer_baby: 'animal/sniffer/SniffletModel',
  nautilus: 'animal/nautilus/NautilusModel',
  nautilus_baby: ['animal/nautilus/NautilusModel', 'createBabyBodyLayer'],
  zombie_nautilus_coral: 'monster/nautilus/ZombieNautilusCoralModel',
  sniffer: 'animal/sniffer/SnifferModel',
  tadpole: 'animal/frog/TadpoleModel',
  warden: 'monster/warden/WardenModel',
  wind_charge: 'object/projectile/WindChargeModel'
}

function writeEntityLayers (zip, directory) {
  const extract = reader(zip)
  const layers = {}
  for (const [name, spec] of Object.entries(builders)) {
    const [owner, method = 'createBodyLayer', args = []] = Array.isArray(spec) ? spec : [spec]
    layers[name] = extract('net/minecraft/client/model/' + owner, method, args)
  }
  fs.writeFileSync(path.join(directory, 'entity_layers.json'), JSON.stringify(layers))
}

module.exports = { writeEntityLayers, builders }
