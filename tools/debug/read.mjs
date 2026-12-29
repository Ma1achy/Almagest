// Reads what a take wrote: numbers of a texture by its format, of a buffer by the WGSL struct of its variable, pictures, faults.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { deflateSync } from 'node:zlib'
import { WgslReflect } from 'wgsl_reflect/wgsl_reflect.module.js'
import { TEXEL } from './wgsl.mjs'

// ---------------------------------------------------------------- numbers
const HALF = new Float32Array(65536); for (let i = 0; i < 65536; i++) { const s = i & 32768 ? -1 : 1, e = i >> 10 & 31, m = i & 1023; HALF[i] = e === 31 ? m ? NaN : s * Infinity : e ? s * 2 ** (e - 15) * (1 + m / 1024) : s * 2 ** -24 * m }
const small = (bits, m, e) => e === 31 ? m ? NaN : Infinity : e ? 2 ** (e - 15) * (1 + m / 2 ** bits) : 2 ** -14 * m / 2 ** bits
const linear = v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
const LIST = { uint32: Uint32Array, sint32: Int32Array, uint16: Uint16Array, sint16: Int16Array, uint8: Uint8Array, sint8: Int8Array }
/** One layer of a copied texture: { w, h, c, v } with v[(y * w + x) * c + k], in the order r, g, b, a, as a shader reads it. */
export function texels(bytes, format, part, layer = 0) {
  const { w, h, row } = part, from = part.from + layer * row * h, [, names, bits, type] = /^([a-z]+?)(\d+)([a-z]+)/.exec(format), px = TEXEL[format]
  const at = bytes.byteOffset + from, ab = bytes.buffer
  if (/^rg11b10|^rgb10a2|^rgb9e5/.test(format)) {
    const c = format.startsWith('rgb10') ? 4 : 3, v = new Float32Array(w * h * c)
    for (let y = 0; y < h; y++) { const q = new Uint32Array(ab.slice(at + y * row, at + y * row + 4 * w)); for (let x = 0; x < w; x++) { const u = q[x], o = (y * w + x) * c
      if (c === 4) { const f = format === 'rgb10a2uint' ? 1 : 1023; v[o] = (u & 1023) / f; v[o + 1] = (u >>> 10 & 1023) / f; v[o + 2] = (u >>> 20 & 1023) / f; v[o + 3] = (u >>> 30) / (f === 1 ? 1 : 3) }
      else if (format.startsWith('rg11')) { v[o] = small(6, u & 63, u >>> 6 & 31); v[o + 1] = small(6, u >>> 11 & 63, u >>> 17 & 31); v[o + 2] = small(5, u >>> 22 & 31, u >>> 27) }
      else { const s = 2 ** ((u >>> 27) - 24); v[o] = (u & 511) * s; v[o + 1] = (u >>> 9 & 511) * s; v[o + 2] = (u >>> 18 & 511) * s } } }
    return { w, h, c, v }
  }
  const c = names === 'depth' ? 1 : names.length, n = +bits, half = type === 'float' && n === 16, A = half ? Uint16Array : type === 'float' ? Float32Array : LIST[(type.startsWith('s') ? 'sint' : 'uint') + n], v = new Float32Array(w * h * c)
  const most = type === 'unorm' ? 2 ** n - 1 : type === 'snorm' ? 2 ** (n - 1) - 1 : 0, srgb = format.endsWith('srgb'), swap = names === 'bgra'
  for (let y = 0; y < h; y++) {
    const q = new A(ab.slice(at + y * row, at + y * row + px * w))
    for (let i = 0; i < w * c; i++) { let x = q[i]; if (half) x = HALF[x]; else if (most) { x = Math.max(-1, x / most); if (srgb && i % 4 !== 3) x = linear(x) } v[y * w * c + (swap && i % 2 === 0 ? i ^ 2 : i)] = x }
  }
  return { w, h, c, v }
}

/** Light packed by pack_light. The word for "none" also stands for what was no finite number: it reads as 0. */
export function unpacked(words, w, h) {
  const v = new Float32Array(3 * w * h); for (let i = 0; i < w * h; i++) { const u = words[i], s = u === 0x01000000 ? 0 : 2 ** ((u >>> 24 & 127) + 69 - 127); v[3 * i] = (u >>> 16 & 255) * s; v[3 * i + 1] = .5 * (u >>> 8 & 255 | u >>> 31 << 8) * s; v[3 * i + 2] = (u & 255) * s }
  return { w, h, c: 3, v }
}

// ---------------------------------------------------------------- structs
const texts = new Map()
export function reflect(code) { let r = texts.get(code); if (!r) texts.set(code, r = new WgslReflect(code)); return r }
/** The scalars of a type: [{ path, at, base }]; an array of open length gives { stride, of } of one element. */
export function layout(type, path = '', at = 0, out = []) {
  if (!type) throw Error('no type')
  const name = type.name, args = type.format?.name
  if (type.isStruct) for (const m of type.members) layout(m.type, path ? `${path}.${m.name}` : m.name, at + m.offset, out)
  else if (type.isArray) { if (!type.count) { out.push({ path: path + '[]', at, stride: type.stride, of: layout(type.format) }); return out } for (let i = 0; i < type.count; i++) layout(type.format, `${path}[${i}]`, at + i * type.stride, out) }
  else if (name === 'atomic') layout(type.format, path, at, out)
  else {
    const m = /^(?:vec(\d)|mat(\d)x(\d))([fiuh])?$/.exec(name), base = m ? { f: 'f32', i: 'i32', u: 'u32', h: 'f16' }[m[4]] ?? args : name, wide = base === 'f16' ? 2 : 4
    if (!m) out.push({ path, at, base })
    else { const rows = +(m[1] ?? m[3]), cols = +(m[2] ?? 1), step = (rows === 3 ? 4 : rows) * wide; for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) out.push({ path: `${path}${m[2] ? `[${c}]` : ''}.${'xyzw'[r]}`, at: at + c * step + r * wide, base }) }
  }
  return out
}
const scalar = (d, at, base) => base === 'f32' ? d.getFloat32(at, true) : base === 'i32' ? d.getInt32(at, true) : base === 'f16' ? HALF[d.getUint16(at, true)] : d.getUint32(at, true)
/** The type of a variable in a shader text, laid out. */
export function variable(code, group, binding) {
  const r = reflect(code), v = [...r.uniforms, ...r.storage].find(x => x.group === group && x.binding === binding); if (!v) return null
  return { name: v.name, leaves: layout(v.type) }
}
/** Every number in a buffer, one by one: f(path, value, base, element). f32 or f16 can be faulty; whole numbers cannot. */
export function walk(bytes, leaves, f, from = 0) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), end = bytes.byteLength
  for (const l of leaves) {
    if (!l.of) { if (from + l.at + (l.base === 'f16' ? 2 : 4) <= end) f(l.path, scalar(d, from + l.at, l.base), l.base, 0); continue }
    const n = Math.floor((end - from - l.at) / l.stride); for (let i = 0; i < n; i++) for (const e of l.of) if (f(e.path, scalar(d, from + l.at + i * l.stride + e.at, e.base), e.base, i) === false) return
  }
}

// ---------------------------------------------------------------- a take
export class Take {
  constructor(dir) {
    this.dir = dir; Object.assign(this, JSON.parse(readFileSync(join(dir, 'frame.json'), 'utf8')))
    this.of = new Map(this.things.map(t => [t.id, t])); this.screen = this.page.canvas ?? this.page.css.map(x => x * this.page.ratio)
    // A readback's picture may have a size of its own; the canvas counts where something of its size is drawn.
    const shapes = this.steps.flatMap(s => [...s.targets, ...s.binds.filter(b => /write/.test(b.how))].map(t => this.of.get(t.thing))).filter(t => t?.kind === 'texture' && t.dimension === '2d').map(t => t.size)
    if (shapes.length && !shapes.some(s => s[0] === this.screen[0] && s[1] === this.screen[1])) this.screen = shapes.reduce((a, b) => b[0] * b[1] > a[0] * a[1] ? b : a).slice(0, 2)
  }
  text(id) { return readFileSync(join(this.dir, 'wgsl', `${id}.wgsl`), 'utf8') }
  bytes(copy) { const b = readFileSync(join(this.dir, copy.file)); return new Uint8Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }
  label(copy) { return this.of.get(copy.thing).label }
  step(copy) { return this.steps[copy.step] }
  /** Copies whose label or variable fits `what`, of a step whose name or number fits `step`. */
  find(what, step, why) {
    const w = new RegExp(what ?? '.', 'i'), s = step === undefined ? null : /^\d+$/.test(step) ? +step : new RegExp(step, 'i')
    return this.copies.filter(c => (w.test(this.label(c)) || w.test(this.bind(c)?.name ?? '')) && (s === null || (typeof s === 'number' ? c.step === s : s.test(this.step(c).name))) && (!why || c.why === why))
  }
  bind(copy) { return this.step(copy)?.binds.find(b => b.thing === copy.thing && b.name) }
  /** Which numbers a buffer holds, by the variable of the step it was copied at; else by any step that names it. */
  leaves(copy) {
    for (const s of [this.step(copy), ...this.steps]) { const b = s?.binds.find(b => b.thing === copy.thing && b.name); if (!b) continue; for (const id of s.texts ?? []) { try { const v = variable(this.text(id), b.group, b.binding); if (v?.name === b.name) return { ...v, offset: copy.part ? b.offset - copy.parts[0].at : b.offset ?? 0 } } catch { /* a type this reader does not know */ } } }
    return null
  }
  /** Light packed into one word a pixel (src/shaders/photometric/packed-light.wgsl), where a shader packs or unpacks what it writes to or reads from this variable. */
  packed(id) {
    return (this.packs_ ??= new Map()).get(id) ?? this.packs_.set(id, this.steps.some(s => s.binds.some(b => b.thing === id && b.name && s.texts?.some(x => this.text(x).split('\n').some(l => new RegExp(`\\b${b.name}\\b`).test(l) && /\b(un)?pack_light\(/.test(l)))))).get(id)
  }
  image(copy, mip = 0, layer = 0) {
    const t = this.of.get(copy.thing), b = this.bytes(copy), g = this.shape(t)
    if (t.kind === 'buffer') { const [w, h] = g; return g[2] === 4 ? unpacked(new Uint32Array(b.buffer, 0, w * h), w, h) : g[2] === 8 ? unpacked(new Uint32Array(b.buffer, 0, 2 * w * h).filter((_, i) => i % 2 === 0), w, h) : { w, h, c: 4, v: new Float32Array(b.buffer, 0, 4 * w * h) } }
    if (t.format === 'r32uint' && this.packed(t.id)) { const p = copy.parts[mip], q = new Uint32Array(p.w * p.h), all = new Uint32Array(b.buffer); for (let y = 0; y < p.h; y++) q.set(all.subarray((p.from + (layer * p.h + y) * p.row) / 4, (p.from + (layer * p.h + y) * p.row) / 4 + p.w), y * p.w); return unpacked(q, p.w, p.h) }
    return texels(b, t.format, copy.parts[mip], layer)
  }
  /** Width, height and bytes a pixel of what is a picture: a buffer is one if a shader has it as vec4f and it holds just the screen's pixels, whole or packed, or as vec2f with packed light first. */
  shape(t) {
    if (t?.kind === 'texture') return t.size; if (t?.kind !== 'buffer') return null
    const [w, h] = this.screen; const type = this.steps.flatMap(s => s.binds).find(b => b.thing === t.id && /^array<\s*vec[24](f|<f32>)/.test(b.type ?? ''))?.type; if (!type) return null
    for (const px of type.includes('vec2') ? [8] : [16, 4]) if (t.size >= w * h * px && t.size < w * h * px * 1.02 + 256) return px < 16 && !this.packed(t.id) ? null : [w, h, px]
    return null
  }
  /** Drawn at the shape of the screen, whatever its size. */
  onScreen(t) { if (t?.kind === 'buffer') return !!this.shape(t); const [w, h] = this.screen; return t?.kind === 'texture' && t.dimension === '2d' && t.size[0] > 16 && Math.abs(t.size[0] / t.size[1] / (w / h) - 1) < 0.04 }
}

/** Counts of a set of numbers: not a number, infinite, nothing, below nothing; the first bad place. */
export function count(v, c = 1) {
  const o = { n: v.length, c, nan: 0, inf: 0, zero: 0, below: 0, min: Infinity, max: -Infinity, first: -1 }
  for (let i = 0; i < v.length; i++) { const x = v[i]; if (!Number.isFinite(x)) { if (x !== x) o.nan++; else o.inf++; if (o.first < 0) o.first = i } else { if (x === 0) o.zero++; else if (x < 0) o.below++; if (x < o.min) o.min = x; if (x > o.max) o.max = x } }
  return o
}
const light = ({ w, h, c, v }) => { const o = new Float32Array(w * h), k = Math.min(3, c); for (let i = 0; i < w * h; i++) { let t = 0; for (let j = 0; j < k; j++) t += v[i * c + j]; o[i] = t / k } return o }
export const median = a => { const b = Array.from(a).filter(Number.isFinite).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : NaN }
/** Places much darker than what is around them: [{ x, y, w, h, n, at, inside, around }], largest first. Those that reach the edge of the picture are left out. */
export function holes(img, { depth = 0.05, least = 6 } = {}) {
  const { w, h } = img, l = light(img), B = 16, bw = Math.ceil(w / B), bh = Math.ceil(h / B), mid = new Float32Array(bw * bh), level = new Float32Array(bw * bh)
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const a = []; for (let j = y * B; j < Math.min(h, y * B + B); j++) for (let i = x * B; i < Math.min(w, x * B + B); i++) a.push(l[j * w + i]); mid[y * bw + x] = median(a) || 0 }
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) { const a = []; for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) { const p = x + i, q = y + j; if (p >= 0 && q >= 0 && p < bw && q < bh) a.push(mid[q * bw + p]) } a.sort((p, q) => p - q); level[y * bw + x] = a[Math.floor(a.length * 0.6)] }
  const near = i => level[Math.floor((i / w | 0) / B) * bw + Math.floor(i % w / B)], dark = new Uint8Array(w * h), out = [], go = []
  for (let i = 0; i < w * h; i++) dark[i] = !Number.isFinite(l[i]) || near(i) > 0 && l[i] < depth * near(i) ? 1 : 0
  for (let i = 0; i < w * h; i++) {
    if (dark[i] !== 1) continue; go.push(i); dark[i] = 2; let n = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, sum = 0, edge = false
    while (go.length) { const k = go.pop(), x = k % w, y = k / w | 0; n++; sum += l[k] || 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); if (!x || !y || x === w - 1 || y === h - 1) edge = true; for (const [q, ok] of [[k - 1, x > 0], [k + 1, x < w - 1], [k - w, y > 0], [k + w, y < h - 1]]) if (ok && dark[q] === 1) { dark[q] = 2; go.push(q) } }
    if (!edge && n >= least) out.push({ x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1, n, at: [i % w, i / w | 0], inside: sum / n, around: near(i) })
  }
  return out.sort((a, b) => b.n - a.n)
}
/** What stands at a place of the picture (u, v from 0 to 1) and on a ring around it, r of the picture's height away. */
export function place(img, u, v, r = 0.03) {
  const { w, h, c } = img, x = Math.min(w - 1, Math.floor(u * w)), y = Math.min(h - 1, Math.floor(v * h)), at = (i, j) => Array.from(img.v.subarray((j * w + i) * c, (j * w + i) * c + c)), ring = []
  for (let k = 0; k < 48; k++) { const i = Math.round(x + Math.cos(k / 24 * Math.PI) * Math.max(2, r * h)), j = Math.round(y + Math.sin(k / 24 * Math.PI) * Math.max(2, r * h)); if (i >= 0 && j >= 0 && i < w && j < h) ring.push(at(i, j)) }
  return { x, y, here: at(x, y), around: Array.from({ length: c }, (_, k) => median(ring.map(p => p[k]))) }
}

/** A spot of light at a place: its peak above what is around it, where, and its width at half and at a tenth of the peak, in pixels, across and down. */
export function spot(img, u, v, r = 8) {
  const { w, h } = img, l = light(img), x0 = Math.floor(u * w), y0 = Math.floor(v * h), at = (x, y) => l[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))], ring = []
  for (let k = 0; k < 64; k++) ring.push(at(Math.round(x0 + r * Math.cos(k / 32 * Math.PI)), Math.round(y0 + r * Math.sin(k / 32 * Math.PI))))
  const under = median(ring); let px = x0, py = y0; for (let y = y0 - 2; y <= y0 + 2; y++) for (let x = x0 - 2; x <= x0 + 2; x++) if (at(x, y) > at(px, py)) { px = x; py = y }
  const peak = at(px, py) - under, reach = (dx, dy, part) => { let last = peak; for (let i = 1; i <= r; i++) { const q = at(px + dx * i, py + dy * i) - under; if (q < part * peak) return i - 1 + (last - part * peak) / (last - q); last = q } return Infinity }
  return { x: px, y: py, under, peak, half: [reach(1, 0, .5) + reach(-1, 0, .5), reach(0, 1, .5) + reach(0, -1, .5)], tenth: [reach(1, 0, .1) + reach(-1, 0, .1), reach(0, 1, .1) + reach(0, -1, .1)] }
}

// ---------------------------------------------------------------- pictures
const TABLE = new Uint32Array(256).map((_, i) => { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ c >>> 1 : c >>> 1; return c >>> 0 })
const crc = b => { let c = ~0; for (const x of b) c = TABLE[(c ^ x) & 255] ^ c >>> 8; return ~c >>> 0 }
export function png(rgb, w, h) {
  const raw = Buffer.alloc((3 * w + 1) * h); for (let y = 0; y < h; y++) Buffer.from(rgb.buffer, rgb.byteOffset + 3 * w * y, 3 * w).copy(raw, (3 * w + 1) * y + 1)
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length); return b }, head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}
/** For the eye: the brightest half percent is white, gamma 2.2; not a number is magenta, infinite cyan, below nothing green. `top` holds two pictures to one scale. */
export function picture(img, { top, channel } = {}) {
  const { w, h, c, v } = img, one = c < 3 || channel !== undefined, k = channel ?? 0, all = []
  const step = Math.max(1, Math.floor(w * h / 50000)); for (let i = 0; i < w * h; i += step) for (let j = 0; j < (one ? 1 : 3); j++) { const x = v[i * c + (one ? k : j)]; if (Number.isFinite(x)) all.push(x) }
  all.sort((a, b) => a - b); const most = top ?? (all[Math.floor(all.length * 0.995)] || all.at(-1) || 1), rgb = new Uint8Array(3 * w * h)
  for (let i = 0; i < w * h; i++) {
    const p = one ? [v[i * c + k], v[i * c + k], v[i * c + k]] : [v[i * c], v[i * c + 1], v[i * c + 2]]
    rgb.set(p.some(Number.isNaN) ? [255, 0, 255] : p.some(x => !Number.isFinite(x)) ? [0, 255, 255] : p.some(x => x < 0) ? [0, 160, 0] : p.map(x => 255 * Math.min(1, x / most) ** (1 / 2.2)), 3 * i)
  }
  return { rgb, w, h, top: most }
}
export const isTake = dir => existsSync(join(dir, 'frame.json'))
