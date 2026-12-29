/** The land's word to the clouds for the passes that make pages (word.wgsl): it goes into the weather before a column is made, and moves the column after. Without one both passes keep the text they had. */
import law from './column.wgsl?raw';
import word from './word.wgsl?raw';
import type { Word } from '../core';
import { frameAt } from '../march/sky';

export const WORD_BYTES = 96;
export function wordWords(w: Word): Float32Array<ArrayBuffer> {
  const [e, n] = frameAt(w.c), a = (w.squall?.[2] ?? 0) * Math.PI / 180, s = w.squall ?? [0, 0, 0, 1, 1, 0];
  return new Float32Array([...w.c, w.cells ?? 0, ...e, (w.cellM ?? 1) / 1e3, ...n, w.gain ?? 1, ...(w.breeze ?? [0, 0]), ...(w.shear ?? [0, 0]), s[0], s[1], Math.sin(a), Math.cos(a), s[3], s[4], s[5], 0]);
}
const put = (text: string, from: string, to: string) => { if (text.split(from).length !== 2) throw new Error(`The land's word does not find its place in the shader: ${from.slice(0, 60)}`); return text.replace(from, () => to); };
/** The noise of the old makers, for a pass that has none. */
const noise = ['fn hash(', 'fn g3(', 'fn noise('].map(f => { const i = law.indexOf(f); return law.slice(i, f === 'fn noise(' ? law.indexOf('\n}', i) + 2 : law.indexOf('\n', i)); }).join('\n');
const lift = `
fn word_pushed(p: vec2f, wind: vec2f) -> f32 { let s = length(wind); if (s < 0.3 || word.c.w < 4.0) { return 0.0; } let a = wind / s; return (word_at(p) - 0.30 * word_at(p - a * 8.0) - 0.35 * word_at(p - a * 18.0) - 0.35 * word_at(p - a * 36.0)) * word.n.w * word_sm(1.0, 5.0, s); }
fn word_lift(d: vec3f) {
  let p = word_xy(d); let k = 1.0 - word_sm(40.0, 120.0, length(p)); f[11] += word.winds.x * k; f[12] += word.winds.y * k;
  if (word.band.z > 0.0) {
    let q = p - word.line.xy; let l = q.x * word.line.z + q.y * word.line.w; let w = q.x * word.line.w - q.y * word.line.z + 0.0045 * l * l + 5.0 * noise(vec3f(p / 26.0, 0.3), 811u); let end = 1.0 - word_sm(0.7, 1.1, abs(l) / word.band.x);
    let x = w / word.band.y; let core = end * exp(-x * x); let wide = end * exp(-(x / 3.2) * (x / 3.2)); f[8] += core * word.band.z; f[16] += max(298.0 - f[16], 0.0) * wide; f[1] += 0.10 * core; f[2] += 0.35 * core; f[3] += 0.25 * wide;
    let full = vec4f(0.90, 0.92, 0.95, 1.0); for (var i = 0u; i < 4u; i++) { f[4u + i] += max(full[i] - f[4u + i], 0.0) * wide; }
  }
  let e = word_pushed(p, vec2f(f[11], f[12])); if (abs(e) < 0.004) { return; } let less = vec4f(1.0, 0.55, 0.18, 0.0); for (var i = 0u; i < 4u; i++) { f[4u + i] = min(f[4u + i] * exp(e * less[i] / 1.8), 1.08); } f[10] -= 5.0 * max(e, 0.0);
}`;
const seat = `
fn word_seat(d: vec3f, was: array<f32, 24>) -> array<f32, 24> {
  var c = was; let k = 1.0 - word_sm(6.0, 16.0, length(vec2f(c[20], c[21]))); c[20] += word.winds.z * k; c[21] += word.winds.w * k; let h = 0.5 * word_at(word_xy(d)); if (h < 0.01) { return c; }
  var lay = array<u32, 4>(0u, 3u, 12u, 6u); for (var i = 0u; i < 4u; i++) { let q = h * select(1.0, 0.2, lay[i] == 6u); c[lay[i]] += q; c[lay[i] + 1u] += q; } return c;
}`;
/** window.wgsl with it: the weather of a texel as the hills, the breeze and the squall leave it. */
export const wordedWindow = (text: string) => `${put(text, 'fine_read(d);\n', 'fine_read(d); word_lift(d);\n')}\n${noise}\n${word}${lift}`;
/** column.wgsl and tiles.wgsl with it. */
export const wordedTiles = (text: string) => `${put(text, 'let c = column(at_(f32(id.x), f32(id.y)), at);', 'let there = at_(f32(id.x), f32(id.y)); let c = word_seat(there, column(there, at));')}\n${word}${seat}`;
