function blockKind (name) {
  if (name.endsWith('_banner')) return 'banner'
  if (name.endsWith('copper_golem_statue')) return 'statue'
  if (/^(?:(?:creeper|dragon|piglin|player|zombie)(?:_wall)?_head|(?:wither_)?skeleton(?:_wall)?_skull)$/.test(name)) return 'skull'
  if (['moving_piston', 'decorated_pot', 'end_gateway', 'end_portal', 'conduit'].includes(name)) return name
}

module.exports = { blockKind }
