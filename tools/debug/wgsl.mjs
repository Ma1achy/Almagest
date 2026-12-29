// What a WGSL text says of itself, by reading it, with no compiler: bindings, functions, and what an entry point reaches.
// One function without imports: inside.mjs puts its text into the page too, so the page and the reader agree.
export const WGSL = () => {
  /** Comments become blanks of the same length: every place in the text stays where it was. */
  const bare = code => {
    let out = '', i = 0, from = 0
    while (i < code.length) {
      if (code[i] !== '/' || code[i + 1] !== '/' && code[i + 1] !== '*') { i++; continue }
      out += code.slice(from, i); let j = i + 2
      if (code[i + 1] === '/') { while (j < code.length && code[j] !== '\n') j++ }
      else for (let deep = 1; deep && j < code.length;) { if (code.startsWith('/*', j)) { deep++; j += 2 } else if (code.startsWith('*/', j)) { deep--; j += 2 } else j++ }
      out += code.slice(i, j).replace(/[^\n]/g, ' '); i = from = j
    }
    return out + code.slice(from)
  }
  /** The place just after the bracket that closes the one at `at`. */
  const close = (s, at) => { const a = s[at], b = { '{': '}', '(': ')', '[': ']' }[a]; let n = 0; for (let i = at; i < s.length; i++) { if (s[i] === a) n++; else if (s[i] === b && !--n) return i + 1 } return s.length }
  const read = code => {
    const text = bare(code), bindings = [], functions = {}, words = s => new Set(s.match(/[A-Za-z_]\w*/g) ?? [])
    const num = x => /^\d/.test(x) ? parseInt(x) : parseInt(new RegExp(`\\bconst\\s+${x}\\b[^=;]*=\\s*(\\d+)`).exec(text)?.[1] ?? 'NaN')
    for (const m of text.matchAll(/@(group|binding)\(\s*(\w+)\s*\)\s*@(group|binding)\(\s*(\w+)\s*\)\s*var\s*(?:<([^>]*)>)?\s*(\w+)\s*:\s*([^;]+);/g)) {
      const [g, b] = m[1] === 'group' ? [m[2], m[4]] : [m[4], m[2]], space = (m[5] ?? '').split(',').map(x => x.trim()), type = m[7].replace(/\s+/g, ' ').trim()
      const storage = /^texture_storage\w*<\s*\w+\s*,\s*(\w+)/.exec(type)?.[1]
      const how = space[0] === 'uniform' ? 'uniform' : space[0] === 'storage' ? (space[1] ?? 'read') : storage ?? (/^sampler/.test(type) ? 'sampler' : 'read')
      bindings.push({ group: num(g), binding: num(b), name: m[6], type, how, kind: space[0] ? 'buffer' : /^sampler/.test(type) ? 'sampler' : 'texture' })
    }
    for (const m of text.matchAll(/\bfn\s+(\w+)\s*\(/g)) {
      const open = m.index + m[0].length - 1, args = close(text, open), body = text.indexOf('{', args), end = close(text, body)
      const before = /((?:@\w+(?:\s*\([^()]*(?:\([^()]*\)[^()]*)*\))?\s*)*)$/.exec(text.slice(Math.max(0, m.index - 400), m.index))[1]
      functions[m[1]] = { from: m.index - before.length, open, args, body, end, stage: /@(compute|fragment|vertex)\b/.exec(before)?.[1] ?? null, before: before.trim(), uses: words(text.slice(open, end)) }
    }
    return { text, bindings, functions }
  }
  const reach = (r, entry) => {
    const seen = new Set(), go = [entry]
    while (go.length) { const f = go.pop(); if (seen.has(f) || !r.functions[f]) continue; seen.add(f); for (const w of r.functions[f].uses) if (r.functions[w]) go.push(w) }
    return seen
  }
  /** The bindings an entry point can touch. A local of the same name counts as a touch: too many, never too few. */
  const used = (r, entry) => { const words = new Set(); for (const f of reach(r, entry)) for (const w of r.functions[f].uses) words.add(w); return r.bindings.filter(b => words.has(b.name)) }
  const entries = (r, stage) => Object.keys(r.functions).filter(f => r.functions[f].stage === stage)
  return { bare, close, read, reach, used, entries }
}
export const { bare, close, read, reach, used, entries } = WGSL()
/** Bytes of one texel of a format that can be copied. */
export const TEXEL = { r8unorm: 1, r8snorm: 1, r8uint: 1, r8sint: 1, r16uint: 2, r16sint: 2, r16float: 2, rg8unorm: 2, rg8snorm: 2, rg8uint: 2, rg8sint: 2, r32float: 4, r32uint: 4, r32sint: 4, rg16uint: 4, rg16sint: 4, rg16float: 4, rgba8unorm: 4, 'rgba8unorm-srgb': 4, rgba8snorm: 4, rgba8uint: 4, rgba8sint: 4, bgra8unorm: 4, 'bgra8unorm-srgb': 4, rgb10a2unorm: 4, rgb10a2uint: 4, rg11b10ufloat: 4, rgb9e5ufloat: 4, rg32float: 8, rg32uint: 8, rg32sint: 8, rgba16float: 8, rgba16uint: 8, rgba16sint: 8, rgba32float: 16, rgba32uint: 16, rgba32sint: 16, depth32float: 4, depth16unorm: 2 }
