/** Fire and smoke in the air of the trace and of things, as an optional part: engine/body/shaders/fume.wgsl explains it. Its text stands round the air's own functions, so that whoever asks for the air on a ray gets both. */
import fumeWgsl from './shaders/fume.wgsl?raw';
import type { PartLayer, TracePart } from './trace-part.gpu';

/** Words before the numbers of the makers: head, list, a black body's light (engine/body/shaders/fume.wgsl). */
export const FUME_AT = 1536, FUME = { count: 0, um: 4, scale: 8, shock: 12, list: 16, row: 16, mids: 400, torch: 480, kelvin: 512 } as const, MOST_FUME = 16;
export const fumePart: TracePart = { id: 'fume', module: '', at: {} };
/** Nothing of its own to bind: the numbers lie behind the air's. Who has some says so to BodyPass.fume. */
export class FumeLayer implements PartLayer { readonly part = fumePart; wanted() { return false; } write(): void {} entries(): GPUBindGroupEntry[] { return []; } destroy(): void {} }

const swap = (text: string, from: string, to: string) => { if (text.split(from).length !== 2) throw new Error(`The air's text has no single "${from}"`); return text.replace(from, () => to); };
const LIFE = `
fn life_air(b: Ball, eye: vec3f, d: vec3f, start: f32, end: f32, steps: u32) -> Haze {
  if (fume_count() == 0u || air.body != b.id) { return life_air_bare(b, eye, d, start, end, steps); }
  fume_gather(b, eye, d, end);
  var o = Haze(vec3f(0.0), vec3f(1.0), vec3f(1.0)); var from_ = start;
  for (var i = 0u; i <= fume_hits; i++) {
    let last = i == fume_hits; let to = select(clamp(fume_list[min(i, FUME_HITS - 1u)].near, from_, end), end, last);
    if (to > from_) { let a = life_air_bare(b, eye, d, from_, to, steps); o.light += o.soft * a.light; o.soft *= a.soft; o.sharp *= a.sharp; }
    if (!last) { let f = fume_list[i]; o.light += o.soft * f.light; o.soft *= f.left; o.sharp *= f.left; }
    from_ = to;
  }
  return o;
}
`;
/** Where a sun's light falls on ground, water and things: smoke in its way takes some. */
const LIT: readonly (readonly [at: string, more: string])[] = [
  ['    if (air.mist.x > 0.0 && air.body == b.id && any(o.beams[k] > vec3f(0.0))) { o.beams[k] *= exp(-0.45 * mist_depth(there, o.ways[k], 3u)); }\n', '    if (fume_count() > 0u && air.body == b.id && any(o.beams[k] > vec3f(0.0))) { o.beams[k] *= fume_shade(there, o.ways[k]); }\n'],
  ['      beam = air_beam(hit.h, dot(hit.at, l.dir), lands.bodies[ground].radius);\n', '      if (fume_count() > 0u && air.body == body && dot(hit.at, l.dir) > 0.0) { for (var q = 0u; q < view.balls; q++) { let b = balls[q]; if (b.id == body) { beam *= fume_shade(1e3 * (b.dir * b.dist + hit.at * (b.radius + hit.h)), l.dir); } } }\n'],
  ['      direct *= air_beam(h, rise, b.radius);\n', '      if (fume_count() > 0u) { direct *= fume_shade(p * 1e3, l.dir); }\n'],
];
/** A shader's text that has the air, with fire and smoke in it. */
export function withFume(text: string): string {
  let t = text;
  t = swap(t, 'fn air_on(b: Ball', 'fn air_bare(b: Ball');
  if (t.includes('fn life_air(')) t = `${swap(t, 'fn life_air(', 'fn life_air_bare(')}\n${LIFE}`;
  for (const [at, more] of LIT) if (t.includes(at)) t = swap(t, at, at + more);
  return `${t}\n${fumeWgsl}`;
}
/** What lies behind the air's tables in one buffer of them: `head` is new in every picture, `data` where the makers' numbers are others. */
export interface FumeNow { head: Uint32Array<ArrayBuffer>; data: readonly Uint32Array<ArrayBuffer>[]; words: number; key: string }
