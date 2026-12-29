// One invocation of a compute shader on the processor, with no graphics at all: wgsl_reflect's interpreter, made to run one place and to tell every value.
// A second opinion, and what works where no browser does. Its numbers are doubles between two storings, so the last digits are not a chip's.
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js'
import { reach, read } from './wgsl.mjs'
import { WIDE } from './probe.mjs'

const numbers = d => d?.data ? Array.from(d.data) : typeof d?.value === 'number' || typeof d?.value === 'boolean' ? [d.value] : null
class One extends WgslExec {
  rows = []
  tell(node, name, value) { const v = numbers(value); if (v && v.length <= WIDE - 4) this.rows.push({ line: node.line, fn: this.at_ ?? '', name, values: v }) }
  execStatement(s, context) {
    const was = this.at_; this.at_ = context.currentFunctionName || this.entry; const kind = s?.astNodeType, watched = !this.fns || this.fns.has(this.at_)
    try {
      const r = super.execStatement(s, context)
      if (watched) { if (kind === 'let' || kind === 'var') this.tell(s, s.name, context.getVariableValue(s.name)); else if (kind === 'assign') { let v = s.variable, path = ''; if (v?.name) { for (let p = v.postfix; p; p = p.postfix) path += p.name ? `.${p.name}` : p.value !== undefined ? `.${p.value}` : '[]'; this.tell(s, v.name + path, context.getVariableValue(v.name)) } } else if (kind === 'return' && r) this.tell(s, 'return', r) }
      return r
    } finally { this.at_ = was }
  }
  _dispatchWorkgroup(f, _, context) {
    const size = [1, 1, 1]; for (const a of f.node.attributes) if (a.name === 'workgroup_size') [a.value].flat().forEach((x, i) => { size[i] = context.getVariableValue(x)?.value ?? parseInt(x) })
    const u3 = this.getTypeInfo('vec3u'), set = (name, v) => { const x = this.make(v, u3); context.setVariable('@' + name, x) }, group = this.place.map((x, i) => Math.floor(x / size[i])), local = this.place.map((x, i) => x % size[i])
    set('workgroup_size', size); set('workgroup_id', group); set('local_invocation_id', local); set('global_invocation_id', this.place); if (this.groups) set('num_workgroups', this.groups)
    context.setVariable('@local_invocation_index', this.scalar(local[0] + size[0] * (local[1] + size[1] * local[2]))); this._dispatchExec(f, context)
  }
}
/**
 * inputs: [{ group, binding, buffer: Uint8Array } or { group, binding, texture: [bytes of each mip, rows without gaps], size, format, mips, dimension, view } or { group, binding, sampler }].
 * Gives { rows: [{ line, fn, name, values }], said } in the order they were made.
 */
export function interpret(code, { entry, at, groups, trace, constants, inputs }) {
  const r = read(code), live = reach(r, entry); let text = r.text; for (const [name, f] of Object.entries(r.functions)) if (!live.has(name)) text = text.slice(0, f.from) + text.slice(f.from, f.end).replace(/[^\n]/g, ' ') + text.slice(f.end)
  const said = new Set(), old = console.error; console.error = (...a) => { if (said.size < 40) said.add(a.map(x => typeof x === 'object' ? x?.constructor?.name : String(x)).join(' ').slice(0, 300)) }
  try {
    const x = new One(new WgslParser().parse(text)), bind = {}; x.entry = entry; x.place = [...at, 0, 0].slice(0, 3); x.groups = groups; x.fns = trace && !trace.includes('*') ? new Set(trace) : null
    for (const i of inputs) (bind[i.group] ??= {})[i.binding] = i.texture ? { texture: i.texture, descriptor: { size: i.size, format: i.format, mipLevelCount: i.mips, dimension: i.dimension }, view: i.view } : i.sampler ? { sampler: i.sampler } : i.buffer.buffer
    // The classes of its values are not all handed out: they are taken from values it makes itself.
    const probe = new WgslExec(new WgslParser().parse('const a = vec3u(1u, 2u, 3u); const b = 1u;')); probe.execute(); const V = probe.context.getVariableValue('a').constructor, S = probe.context.getVariableValue('b').constructor
    x.make = (v, t) => new V(v, t); x.scalar = v => new S(v, x.getTypeInfo('u32'))
    x.dispatchWorkgroups(entry, [1, 1, 1], bind, constants ? { constants } : undefined); return { rows: x.rows, said: [...said] }
  } finally { console.error = old }
}
