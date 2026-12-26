function simplify (tag) {
  if (tag.type === 'compound') return Object.fromEntries(Object.entries(tag.value).map(([key, value]) => [key, simplify(value)]))
  if (tag.type === 'list') return tag.value.value.map(value => simplify({ type: tag.value.type, value }))
  return tag.value
}

module.exports = { simplify }
