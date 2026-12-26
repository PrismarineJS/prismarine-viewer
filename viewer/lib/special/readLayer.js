// Evaluate the pinned client's declarative cube builders without loading client classes or starting a JVM.
const { JavaClassFileReader, InstructionParser, Opcode } = require('java-class-tools')
const opNames = Object.fromEntries(Object.entries(Opcode).map(([name, id]) => [id, name]))
const zeroPose = () => [0, 0, 0, 0, 0, 0]
const part = (pose = zeroPose(), cubes = []) => ({ pose, cubes, children: {} })
const directions = ['down', 'up', 'north', 'south', 'west', 'east']

function reader (zip) {
  const classes = new Map()
  function classFile (name) {
    if (!classes.has(name)) {
      const bytes = zip.readFile(name + '.class')
      if (!bytes) throw Error('Missing model class ' + name)
      classes.set(name, new JavaClassFileReader().read(bytes))
    }
    return classes.get(name)
  }

  function call (className, methodName, descriptor, args = []) {
    const cf = classFile(className)
    const pool = cf.constant_pool
    const utf = i => Buffer.from(pool[i].bytes).toString()
    const method = cf.methods.find(m => utf(m.name_index) === methodName && (!descriptor || utf(m.descriptor_index) === descriptor))
    if (!method) {
      const parent = utf(pool[cf.super_class].name_index)
      if (parent.startsWith('net/minecraft/client/model/')) return call(parent, methodName, descriptor, args)
      throw Error('Unknown model builder ' + className + '.' + methodName)
    }
    const code = method.attributes.find(a => a.code).code
    const instructions = InstructionParser.fromBytecode(code)
    const offsets = new Map(instructions.map((ins, i) => [ins.bytecodeOffset, i]))
    const stack = []
    const locals = [...args]
    function constant (i) {
      const c = pool[i]
      if (c.tag === 8) return utf(c.string_index)
      if (c.tag === 3) return c.bytes | 0
      if (c.tag === 4) {
        const buf = Buffer.alloc(4)
        buf.writeUInt32BE(c.bytes)
        return buf.readFloatBE()
      }
      throw Error('Unknown model constant ' + c.tag)
    }
    function invoke (owner, name, self, a, desc) {
      const type = owner.split('/').pop()
      if (name === '<init>') {
        if (type === 'MeshDefinition') self.root = part()
        else if (type === 'CubeDeformation') self.inflate = a[0]
        else throw Error('Unknown model constructor ' + type)
      } else if (type === 'MeshDefinition' && name === 'getRoot') return self.root
      else if (type === 'MeshDefinition' && name === 'apply') {
        self.root.pose = a[0]
        return self
      } else if (type === 'CubeListBuilder' && name === 'create') return { cubes: [], uv: [0, 0], mirror: false }
      else if (type === 'CubeListBuilder' && name === 'texOffs') { self.uv = a; return self } else if (type === 'CubeListBuilder' && name === 'mirror') { self.mirror = a.length ? Boolean(a[0]) : true; return self } else if (type === 'CubeListBuilder' && name === 'addBox') {
        if (typeof a[0] === 'string') a.shift()
        if (desc.startsWith('(Ljava/lang/String;FFFIIIII)')) self.uv = a.splice(6, 2)
        const cube = { origin: a.slice(0, 3), size: a.slice(3, 6), uv: self.uv }
        if (self.mirror) cube.mirror = true
        if (a[6]?.inflate) cube.inflate = a[6].inflate
        if (Array.isArray(a[6])) cube.faces = a[6]
        self.cubes.push(cube)
        return self
      } else if (type === 'PartPose' && name === 'offset') return [...a, 0, 0, 0]
      else if (type === 'PartPose' && name === 'rotation') return [0, 0, 0, ...a]
      else if (type === 'PartPose' && name === 'offsetAndRotation') return a
      else if (type === 'PartPose' && name === 'scaled') {
        const scale = a.length === 1 ? [a[0], a[0], a[0]] : a
        return [...self.slice(0, 3).map((v, i) => v * scale[i]), ...self.slice(3, 6), ...scale]
      } else if (type === 'PartDefinition' && name === 'addOrReplaceChild') {
        const child = part(a[2], a[1].cubes)
        if (self.children[a[0]]) Object.assign(child.children, self.children[a[0]].children)
        self.children[a[0]] = child
        return child
      } else if (type === 'PartDefinition' && name === 'getChild') return self.children[a[0]]
      else if (type === 'PartDefinition' && name === 'retainPartsAndChildren') {
        function retain (node) {
          for (const [key, child] of Object.entries(node.children)) {
            if (a[0].includes(key)) continue
            child.cubes = []
            retain(child)
          }
        }
        retain(self)
      } else if (type === 'PartPose' && name === 'withScale') return [...self.slice(0, 6), a[0], a[0], a[0]]
      else if (type === 'CubeDeformation' && name === 'extend') return { inflate: self.inflate + a[0] }
      else if (type === 'PartNames' && name === 'tentacle') return 'tentacle' + a[0]
      else if (type === 'MeshTransformer' && name === 'scaling') return a[0]
      else if (type === 'LayerDefinition' && name === 'apply' && typeof a[0] === 'number') {
        const scale = a[0]
        const pose = self.root.pose
        self.root.pose = [...pose.slice(0, 3).map((v, i) => v * scale + (i === 1 ? 24.016 * (1 - scale) : 0)),
          ...pose.slice(3, 6), ...[6, 7, 8].map(i => (pose[i] ?? 1) * scale)]
        return self
      } else if (type === 'LayerDefinition' && name === 'create') return { width: a[1], height: a[2], root: a[0].root }
      else if (['Set', 'EnumSet'].includes(type) && name === 'of') return a
      else if (type === 'Util' && name === 'allOfEnumExcept') return directions.filter(dir => !a.includes(dir))
      else if (!self && (owner === className || owner.startsWith('net/minecraft/client/model/'))) return call(owner, name, desc, a)
      else throw Error('Unrecognized geometry call ' + type + '.' + name + desc)
    }

    for (let i = 0; i < instructions.length; i++) {
      const { opcode, operands, bytecodeOffset } = instructions[i]
      const op = opNames[opcode]
      const [a, b] = operands
      const index = (a << 8) | b
      if (op === 'ARETURN') return stack.pop()
      if (op === 'RETURN') return
      if (op === 'NEW') stack.push({})
      else if (op === 'DUP') stack.push(stack.at(-1))
      else if (op === 'POP') stack.pop()
      else if (op === 'LDC' || op === 'LDC_W') stack.push(constant(op === 'LDC' ? a : index))
      else if (op === 'BIPUSH') stack.push((a << 24) >> 24)
      else if (op === 'SIPUSH') stack.push((index << 16) >> 16)
      else if (/^[IF]CONST_/.test(op)) stack.push(op.endsWith('M1') ? -1 : Number(op.at(-1)))
      else if (/^[AIF]LOAD/.test(op)) stack.push(locals[op.includes('_') ? Number(op.at(-1)) : a])
      else if (/^[AIF]STORE/.test(op)) locals[op.includes('_') ? Number(op.at(-1)) : a] = stack.pop()
      else if (op === 'FNEG') stack.push(-stack.pop())
      else if (op === 'I2F') continue
      else if (op === 'GOTO' || op === 'IFEQ' || op === 'IFNE') {
        if (op === 'GOTO' || (op === 'IFEQ') === !stack.pop()) i = offsets.get(bytecodeOffset + ((index << 16) >> 16)) - 1
      } else if (op === 'GETSTATIC' || op.startsWith('INVOKE')) {
        const ref = pool[index]
        const owner = utf(pool[ref.class_index].name_index)
        const sig = pool[ref.name_and_type_index]
        const name = utf(sig.name_index)
        const desc = utf(sig.descriptor_index)
        if (op === 'GETSTATIC') {
          if (owner.endsWith('/Direction')) stack.push(name.toLowerCase())
          else if (name === 'ZERO') stack.push(zeroPose())
          else if (name === 'NONE') stack.push({ inflate: 0 })
          else if (name === 'BABY_TRANSFORMER' && owner.endsWith('/HappyGhastModel')) stack.push(0.2375)
          else if (name === 'BODY_TRANSLATION' && owner.endsWith('/CopperGolemModel')) stack.push([0, 24, 0, 0, 0, 0])
          else throw Error('Unknown geometry field ' + owner + '.' + name)
        } else {
          const count = (desc.slice(1, desc.indexOf(')')).match(/\[*(?:L[^;]+;|[ZBCSIJFD])/g) || []).length
          const values = stack.splice(stack.length - count, count)
          const self = op === 'INVOKESTATIC' ? null : stack.pop()
          const result = invoke(owner, name, self, values, desc)
          if (!desc.endsWith(')V')) stack.push(result)
        }
      } else throw Error('Unknown opcode ' + op + ' in ' + className + '.' + methodName)
    }
  }
  return (name, method, args) => call(name, method, null, args)
}

module.exports = { reader }
