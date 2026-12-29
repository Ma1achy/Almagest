/** Fire and smoke in the air of the trace and of things, as an optional part: body/fume.wgsl explains it. Its text stands round the air's own functions, so that whoever asks for the air on a ray gets both. */
import fumeWgsl from '../../shaders/photometric/body/fume.wgsl?raw';
import { AIR_BYTES } from './air';
import type { PartLayer, TracePart } from './parts';

/** Words before the numbers of the makers: head, list, a black body's light (body/fume.wgsl). */
export const FUME_AT = 1536, FUME = { count: 0, um: 4, scale: 8, shock: 12, list: 16, row: 16, mids: 400, torch: 480, kelvin: 512 } as const, MOST_FUME = 16;
export const fumePart: TracePart = { id: 'fume', module: '', at: {} };
/** Nothing of its own to bind: the numbers lie behind the air's. Who has some says so to BodyPass.fume. */
export class FumeLayer implements PartLayer { readonly part = fumePart; wanted() { return false; } write(): void {} entries(): GPUBindGroupEntry[] { return []; } destroy(): void {} }

const swap = (text: string, from: string, to: string) => { if (text.split(from).length !== 2) throw new Error(`The air's text has no single "${from}"`); return text.replace(from, () => to); };
const HEAD = '\n@group(0) @binding(15) var<storage, read> air: AirData;';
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
/** A shader's text that has the air, with fire and smoke in it. */
export function withFume(text: string): string {
  const at = text.indexOf(HEAD); if (at < 0 || text[at - 1] !== '}') throw new Error("The air's table is not where fire and smoke expect it");
  let t = `${text.slice(0, at - 1)}  fumes: array<u32>,\n}${text.slice(at)}`;
  t = swap(t, 'fn air_on(b: Ball', 'fn air_bare(b: Ball');
  if (t.includes('fn life_air(')) t = `${swap(t, 'fn life_air(', 'fn life_air_bare(')}\n${LIFE}`;
  return `${t}\n${fumeWgsl}`;
}
/** What lies behind the air's tables in one buffer of them: `head` is new in every picture, `data` where the makers' numbers are others. */
export interface FumeNow { head: Uint32Array<ArrayBuffer>; data: readonly Uint32Array<ArrayBuffer>[]; words: number; key: string }
export const AIR_ROOM = AIR_BYTES + 16;
/** Writes them, into a larger buffer where the old one has no room (`larger` is then given that one, and must fill the air's tables again). Returns the key of what is in it. */
export function layFume(device: GPUDevice, buffer: GPUBuffer, now: FumeNow | null, had: string, larger: (size: number) => GPUBuffer): string {
  if (!now) { if (had) device.queue.writeBuffer(buffer, AIR_BYTES, new Uint32Array(4)); return ''; }
  const size = AIR_BYTES + 4 * (FUME_AT + now.words);
  if (buffer.size < size) { buffer = larger(size); had = ''; }
  device.queue.writeBuffer(buffer, AIR_BYTES, now.head);
  if (now.key !== had) { let o = FUME_AT; for (const d of now.data) { device.queue.writeBuffer(buffer, AIR_BYTES + 4 * o, d); o += d.length; } }
  return now.key;
}
