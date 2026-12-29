// Puts a probe into a shader: at one pixel (or one invocation of a compute shader) every named value is written into a buffer, in the order it is made.
// The rest of the text keeps its lines. Functions the entry point does not reach are blanked: compiling is then quick.
import { close, reach, read } from './wgsl.mjs'

export const ROWS = 40000, WIDE = 20
const TYPES = { f32: 1, i32: 1, u32: 1, bool: 1, f16: 1 }
/** WGSL's short names written out, without spaces: vec3f is vec3<f32>. */
export const long = t => { t = t.replace(/\s+/g, ''); const m = /^(vec\d|mat\dx\d)([fiuh])$/.exec(t); return m ? `${m[1]}<${{ f: 'f32', i: 'i32', u: 'u32', h: 'f16' }[m[2]]}>` : t }
const parts = t => { const m = /^vec(\d)<(\w+)>$/.exec(t), q = /^mat(\d)x(\d)<(\w+)>$/.exec(t); return TYPES[t] ? { base: t, n: 1, one: () => 'v' } : m ? { base: m[2], n: +m[1], one: i => `v[${i}]` } : q ? { base: q[3], n: q[1] * q[2], one: i => `v[${Math.floor(i / q[2])}][${i % q[2]}]` } : null }
const bits = (base, x) => ({ f32: `bitcast<u32>(${x})`, f16: `bitcast<u32>(f32(${x}))`, i32: `bitcast<u32>(${x})`, u32: x, bool: `select(0u,1u,${x})` }[base])
const named = t => `dbg_${t.replace(/\W+/g, '_')}`

/** The statements of a function's body: [{ from, to }] of those that end in a semicolon, for-heads left out. */
export function statements(text, f) {
  const out = []; let from = f.body + 1
  for (let i = from; i < f.end - 1; i++) { const c = text[i]; if (c === '(' || c === '[') i = close(text, i) - 1; else if (c === '{' || c === '}') from = i + 1; else if (c === ';') { const lead = /^\s*/.exec(text.slice(from, i))[0].length; out.push({ from: from + lead, to: i }); from = i + 1 } }
  return out
}
/**
 * o: { stage, entry, at: [x, y, z], groups: the dispatch (compute), trace: names of functions ('*' for all that the entry reaches), says: ['expression @ text of a line'],
 *   group: where the probe's buffer is bound, bad: 'number' (every place, but only what is not a number or infinite) or 'below' (also what is below nothing) }. Gives { code(types), sites, one }: code makes the text for the types known so far.
 */
export function instrument(source, o) {
  const r = read(source), { text } = r, live = reach(r, o.entry), e = r.functions[o.entry]; if (!e) throw Error(`no entry point ${o.entry}`)
  const lineOf = at => { let n = 1; for (let i = text.indexOf('\n'); i >= 0 && i < at; i = text.indexOf('\n', i + 1)) n++; return n }
  const cuts = [], put = (from, to, s) => cuts.push({ from, to, s: () => s }), sites = []
  for (const [name, f] of Object.entries(r.functions)) if (!live.has(name)) put(f.from, f.end, text.slice(f.from, f.end).replace(/[^\n]/g, ' '))

  // ---- where in the picture this is
  const args = text.slice(e.open + 1, e.args - 1), num = x => /^\d/.test(x) ? parseInt(x) : parseInt(new RegExp(`\\bconst\\s+${x}\\b[^=;]*=\\s*(\\d+)`).exec(text)?.[1] ?? 'NaN')
  const lines = [], extra = []
  /** Where a builtin comes in: a parameter of its own, a member of a struct, or added. f gives what the body then sees in its place. */
  const input = (name, type, f, needed) => {
    const own = new RegExp(`@builtin\\(\\s*${name}\\s*\\)\\s*(\\w+)\\s*:`).exec(args)
    if (own) { if (f) { const a = e.open + 1 + own.index + own[0].lastIndexOf(own[1]); put(a, a + own[1].length, `dbg_in_${own[1]}`); lines.push(`let ${own[1]} = ${f(`dbg_in_${own[1]}`)};`) } return own[1] }
    for (const m of args.matchAll(/(\w+)\s*:\s*(\w+)/g)) {
      const s = new RegExp(`\\bstruct\\s+${m[2]}\\s*\\{([^}]*)\\}`).exec(text), member = s && new RegExp(`@builtin\\(\\s*${name}\\s*\\)[^,]*?(\\w+)\\s*:`).exec(s[1]); if (!member) continue
      if (f) { if (!cuts.some(c => c.param === m[1])) { const a = e.open + 1 + m.index; cuts.push({ from: a, to: a + m[1].length, s: () => `dbg_in_${m[1]}`, param: m[1] }); lines.push(`var ${m[1]} = dbg_in_${m[1]};`) } lines.push(`${m[1]}.${member[1]} = ${f(`${m[1]}.${member[1]}`)};`) }
      return `${m[1]}.${member[1]}`
    }
    if (!needed) return null
    extra.push(`@builtin(${name}) dbg_${name}: ${type}`); if (f) lines.push(`let dbg_${name}_ = ${f(`dbg_${name}`)};`); return f ? `dbg_${name}_` : `dbg_${name}`
  }
  const at = [...o.at ?? [], 0, 0, 0].slice(0, 3); let one = null
  if (o.stage === 'compute') {
    const w = /@workgroup_size\(([^)]*)\)/.exec(e.before)?.[1].split(',').map(x => num(x.trim())) ?? [1], size = [...w, 1, 1].slice(0, 3)
    if (!o.bad && size.every(Number.isFinite)) one = at.map((x, i) => Math.floor(x / size[i]))
    if (one && o.groups?.some((n, i) => one[i] >= n)) throw Error(`${at} lies outside the dispatch: ${o.groups.join('x')} groups of ${size.join('x')}`)
    // One workgroup is sent, and told that it is another.
    const move = v => `vec3u(${v.map(x => `${x}u`)})`, gid = input('global_invocation_id', 'vec3u', one && (x => `${x}+${move(one.map((g, i) => g * size[i]))}`), true)
    if (one) { input('workgroup_id', 'vec3u', x => `${x}+${move(one)}`); if (o.groups) input('num_workgroups', 'vec3u', () => move(o.groups)) }
    lines.push(o.bad ? `dbg_here = true; dbg_id = ${gid}.xy;` : `dbg_here = all(${gid} == vec3u(${at.map(x => `${x}u`)})); dbg_id = ${gid}.xy;`)
  } else { const xy = `vec2u(${input('position', 'vec4f', null, true)}.xy)`; lines.push(`dbg_here = ${o.bad ? 'true' : `all(${xy} == vec2u(${at[0]}u,${at[1]}u))`}; dbg_id = ${xy};`) }
  if (extra.length) put(e.open + 1, e.open + 1, extra.join(', ') + (args.trim() ? ', ' : ''))
  put(e.body + 1, e.body + 1, ' ' + lines.join(' '))

  // ---- what is written down
  const returns = f => /->\s*(?:@\w+\([^)]*\)\s*)*([^{]+)$/.exec(text.slice(f.args, f.body))?.[1].trim(), aliases = new Map([...text.matchAll(/\balias\s+(\w+)\s*=\s*([^;]+);/g)].map(m => [m[1], long(m[2])]))
  const type = t => { t = long(t); return aliases.get(t) ?? t }
  const guess = (x, wrote) => { if (wrote) return type(wrote); x = x.trim(); const call = /^([\w]+(?:<\w+>)?)\s*\(/.exec(x); if (call && close(x, x.indexOf('(')) === x.length) { const t = type(call[1]); if (parts(t)) return t; const f = r.functions[call[1]]; if (f && returns(f)) return type(returns(f)) } return /^\d+u$/.test(x) ? 'u32' : /^-?\d+i?$/.test(x) ? 'i32' : 'f32' }
  const site = (name, fn, where, t) => { const s = { id: sites.length, name, fn, line: lineOf(where), type: t, gone: false }; sites.push(s); return s }
  const say = (s, x) => s.gone ? '' : ` ${named(s.type)}(${s.id}u, ${x});`
  const fns = o.trace?.includes('*') ? [...live] : o.trace ?? []; for (const n of fns) if (!live.has(n)) throw Error(`${o.entry} does not reach a function ${n}. It reaches: ${[...live].join(', ')}`)
  for (const name of fns) for (const { from, to } of statements(text, r.functions[name])) {
    const st = text.slice(from, to); let m
    if ((m = /^(?:let|var)\s+(\w+)\s*(?::([^=]+))?(?:=([\s\S]*))?$/.exec(st))) { if (m[3] === undefined || /^\s*&/.test(m[3])) continue; const s = site(m[1], name, from, guess(m[3], m[2]?.trim())); cuts.push({ from: to + 1, to: to + 1, s: () => say(s, m[1]) }) }
    else if ((m = /^return\b([\s\S]+)$/.exec(st)) && returns(r.functions[name])) { const t = type(returns(r.functions[name])); if (!parts(t)) continue; const s = site('return', name, from, t); cuts.push({ from, to: to + 1, s: () => `{ let dbg_r: ${t} = ${m[1].trim()};${say(s, 'dbg_r')} return dbg_r; }` }) }
    else if ((m = /^([A-Za-z]\w*(?:\.\w+|\[\w+\])*)\s*(?:[-+*/%&|^]|<<|>>)?=(?!=)/.exec(st)) && !r.bindings.some(b => b.name === /^\w+/.exec(m[1])[0])) { const s = site(m[1], name, from, 'f32'); cuts.push({ from: to + 1, to: to + 1, s: () => say(s, m[1]) }) }
  }
  for (const w of o.says ?? []) {
    const k = w.lastIndexOf('@'), x = w.slice(0, k).trim(), where = w.slice(k + 1).trim(), hits = [...live].flatMap(name => statements(text, r.functions[name]).filter(s => /^\d+$/.test(where) ? lineOf(s.from) <= +where && lineOf(s.to) >= +where : text.slice(s.from, s.to + 1).includes(where)).map(s => [name, s])); if (k < 1 || !hits.length) throw Error(`no statement has "${where}" (write: expression @ part of a statement, or its line)`)
    for (const [name, s] of hits) { const t = site(x, name, s.from, guess(x)); const before = /^(return|discard|break|continue)\b/.test(text.slice(s.from, s.to)); cuts.push(before ? { from: s.from, to: s.from, s: () => say(t, x) + ' ' } : { from: s.to + 1, to: s.to + 1, s: () => say(t, x) }) }
  }
  const order = cuts.map((c, i) => ({ ...c, i })).sort((a, b) => a.from - b.from || a.i - b.i)
  const code = () => {
    let out = '', at = 0; for (const c of order) { out += text.slice(at, c.from) + c.s(); at = Math.max(at, c.to) }
    const kinds = [...new Set(sites.filter(s => !s.gone).map(s => s.type))]
    return out + text.slice(at) + `\nvar<private> dbg_here: bool;\n@group(${o.group}) @binding(900) var<storage, read_write> dbg_out: DbgOut;\nvar<private> dbg_id: vec2u;\nstruct DbgOut { n: atomic<u32>, rows: array<u32> }\nfn dbg_row(id: u32, n: u32) -> u32 { let k = atomicAdd(&dbg_out.n, 1u); if (k >= ${ROWS}u) { return 0u; } let at = k*${WIDE}u; dbg_out.rows[at] = id; dbg_out.rows[at+1u] = n; dbg_out.rows[at+2u] = dbg_id.x; dbg_out.rows[at+3u] = dbg_id.y; return at+4u; }\n` +
      `fn dbg_bad(b: u32) -> bool { return (b & 0x7f800000u) == 0x7f800000u${o.bad === 'below' ? ' || (b > 0x80000000u)' : ''}; }\n` +
      kinds.map(t => { const p = parts(t); return `fn ${named(t)}(id: u32, v: ${t}) { if (!dbg_here${o.bad ? ` || !(${p.base[0] === 'f' ? Array.from({ length: p.n }, (_, i) => `dbg_bad(${bits(p.base, p.one(i))})`).join(' || ') : 'false'})` : ''}) { return; } let at = dbg_row(id, ${p.n}u); if (at == 0u) { return; } ${Array.from({ length: p.n }, (_, i) => `dbg_out.rows[at+${i}u] = ${bits(p.base, p.one(i))};`).join(' ')} }` }).join('\n') + '\n'
  }
  for (const s of sites) if (!parts(s.type)) s.gone = true
  /** Learns a type from what the compiler refused, `text` being the line up to there: true if it is worth another try. */
  const learn = said => {
    const m = /call to 'dbg_\w+'[^']*'[^']*', got '([^']+)'/.exec(said.message) ?? /got '([^']+)'/.exec(said.message), s = sites[+([...said.text.matchAll(/dbg_\w+\((\d+)u/g)].at(-1)?.[1] ?? NaN)]; if (!s || s.gone) return false
    const t = m && long(m[1].replace(/^(ref|ptr)<.*$/, '')); if (t && parts(t) && t !== s.type) s.type = t; else s.gone = true; return true
  }
  return { code, sites, one, learn, live: [...live] }
}
/** The rows the probe wrote: [{ line, fn, name, at, values }], and how many there were in all. */
export function told(words, sites) {
  const f = new Float32Array(words.buffer, words.byteOffset, words.length), i = new Int32Array(words.buffer, words.byteOffset, words.length), n = Math.min(words[0], ROWS), rows = []
  for (let k = 0; k < n; k++) { const at = 1 + k * WIDE, s = sites[words[at]], base = parts(s.type).base; rows.push({ line: s.line, fn: s.fn, name: s.name, at: [words[at + 2], words[at + 3]], values: Array.from({ length: words[at + 1] }, (_, j) => base === 'bool' ? !!words[at + 4 + j] : (base[0] === 'f' ? f : base === 'i32' ? i : words)[at + 4 + j]) }) }
  return { all: words[0], rows }
}
/** With `bad`: at which line it begins, for each pixel its first row; [{ line, fn, name, pixels, first, values }], most pixels first. */
export function begins(rows) {
  const seen = new Set(), by = new Map(); for (const r of rows) { const k = r.at.join(); if (seen.has(k)) continue; seen.add(k); const s = `${r.line} ${r.fn} ${r.name}`, o = by.get(s) ?? by.set(s, { line: r.line, fn: r.fn, name: r.name, pixels: 0, first: r.at, values: r.values }).get(s); o.pixels++ }
  return [...by.values()].sort((a, b) => b.pixels - a.pixels)
}
