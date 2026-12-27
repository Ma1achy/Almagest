/** Discs under falling gas, held against the third renderer of cloud/discs-systems (tools/birth/reference-field.py): the core by numbers, the shader's march on the processor, whole rays through tables as the page makes them. */
import { describe, expect, test } from 'vitest';
import { fieldAt, fieldRow, fieldSoft, fieldWarm, fieldWarmed, type Room } from '../../../../src/kinds/young-disc/core';
import { FieldTables, fieldNumbers, fieldRows, heatNumbers, planOf, type Plan } from '../../../../src/kinds/young-disc/belts/field';
import { FIELDS, type FieldKind } from '../../../../src/universe/systems/discs/field';
import { BIRTH_JOBS, tell } from '../../../../src/kinds/young-disc/jobs/index';
import type { Crew } from '../../../../src/engine/jobs';
import wgsl from '../../../../src/kinds/young-disc/belts/field.wgsl?raw';
import OLD from '../../../fixtures/birth-field.json';
import { able, runNative } from '../../makers/made/core/native';

const share = (a: number, b: number) => Math.abs(a - b) / Math.max(Math.abs(b), 1e-300), KINDS = Object.keys(OLD.cells) as FieldKind[];
const half = (h: number) => { const e = h >> 10 & 31, m = h & 1023; return (h & 0x8000 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); };
describe('the core of the discs under falling gas', () => {
  test.each(KINDS)('%s: densities, cells and warmth are the old ones', kind => {
    const old = OLD.cells[kind], n = fieldNumbers(FIELDS[kind]), at = fieldAt(n, old.dens.flatMap(d => d.slice(0, 3))); old.dens.forEach((d, i) => { for (const k of [0, 1]) expect(Math.abs(at[2 * i + k]! - d[3 + k]!), `${i}`).toBeLessThan(1e-6 * Math.abs(d[3 + k]!) + 1e-26); });
    const room: Room = [30, 20, 1], rho = new Float64Array(30 * 20 * 2); for (let i = 0; i < 30; i++) rho.set(fieldRow(n, room, 6, i), 40 * i); old.rho.forEach((r, a) => r.forEach((c, b) => c.forEach((v, k) => expect(Math.abs(rho[2 * (3 * a * 20 + 3 * b) + k]! - v)).toBeLessThan(1e-6 * v + 1e-26))));
    const star = heatNumbers(FIELDS[kind]); let t: Float64Array<ArrayBuffer> | null = null;
    for (let k = 0; k < 3; k++) { const packets = 20000 * (k === 2 ? 4 : 1), all = [0, 1, 2, 3].map(q => fieldWarm(n, rho, room, star, t, packets / 4, 5 + 100 * k + q)), sum = all[0]!; for (const a of all.slice(1)) a.forEach((v, i) => { sum[i]! += v; }); t = fieldWarmed(n, rho, room, star, sum, packets, 8); }
    // the same dice; where the last bit of a number sends one packet another way, all after it in its chain go other ways too: then only chance is left between the two
    const off = old.heat.flatMap((r, a) => r.map((v, b) => share(t![3 * a * 20 + 2 * b]!, v))).sort((a, b) => a - b); expect(off[off.length >> 1]).toBeLessThan(.01); expect(off[Math.floor(.95 * off.length)]).toBeLessThan(.25);
    const soft = fieldSoft(t!, room), o2 = old.heat_soft.flatMap((r, a) => r.map((v, b) => share(soft[3 * a * 20 + 2 * b]!, v))).sort((a, b) => a - b); expect(o2[Math.floor(.95 * o2.length)]).toBeLessThan(.15);
  }, 120000);
});

/** The tables a page would make, on the spot: what is written to the card, as numbers. */
async function made(kind: FieldKind, um: readonly number[], sand: boolean, plan: Plan) {
  const wrote: { label: string; size: number[]; data: Float32Array }[] = [], device = { queue: { writeTexture: ({ texture }: { texture: { label: string; size: number[] } }, d: Uint16Array) => wrote.push({ label: texture.label, size: texture.size, data: Float32Array.from(d, half) }) }, createTexture: (d: object) => ({ ...d, destroy() {} }) } as unknown as GPUDevice;
  const crew = { size: 4, know: (topic: string, _: string, v: unknown) => tell(topic, v), run: async (_: string, job: string, data: unknown) => (BIRTH_JOBS.jobs![job]!.run as (d: unknown) => object)(data), stop() {} } as unknown as Crew;
  Object.assign(globalThis, { GPUTextureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2 } }); const t = await new Promise<FieldTables>((yes, no) => { const t = new FieldTables(device, kind, () => { if (t.done) yes(t); if (t.failed) no(Error('failed')); }, () => crew, plan); t.ask(um, sand); }); void t; return wrote;
}
const MARCH = wgsl.replace(/^\/\/ #import.*$/gm, '').replace(/^@group\(0\) @binding\(\d\) var \w+: (texture_3d<f32>|sampler);$/gm, '').replace(/@compute[\s\S]*$/, '').replace(/textureSampleLevel\((\w+), smooth_, /g, (_, n: string) => `pick(${['columns_t', 'many0', 'many1', 'many2', 'heat_t'].indexOf(n)}u, `) + `
@group(0) @binding(1) var<storage, read> tables: array<f32>;
@group(0) @binding(2) var<storage, read> heads: array<vec4u>;
@group(0) @binding(3) var<storage, read> ways: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> told: array<vec4f>;
fn point(which: u32, x: i32, y: i32, z: i32) -> vec4f { let h = heads[2u * which]; let n = heads[2u * which + 1u].x; let i = h.w + ((u32(z) * h.y + u32(y)) * h.x + u32(x)) * n; var o = vec4f(0.0); if (n > 0u) { o.x = tables[i]; } if (n > 1u) { o.y = tables[i + 1u]; } if (n > 2u) { o.z = tables[i + 2u]; o.w = tables[i + 3u]; } return o; }
fn pick(which: u32, at: vec3f, lod: f32) -> vec4f {
  let h = vec3i(heads[2u * which].xyz); let px = at.x * f32(h.x) - 0.5; let py = clamp(at.y * f32(h.y) - 0.5, 0.0, f32(h.y - 1)); let pz = clamp(at.z * f32(h.z) - 0.5, 0.0, f32(h.z - 1)); let fx = floor(px); let x0 = ((i32(fx) % h.x) + h.x) % h.x; let x1 = (x0 + 1) % h.x; let y0 = i32(floor(py)); let y1 = min(y0 + 1, h.y - 1); let z0 = i32(floor(pz)); let z1 = min(z0 + 1, h.z - 1);
  let a = px - fx; let b = py - floor(py); let c = pz - floor(pz);
  return mix(mix(mix(point(which, x0, y0, z0), point(which, x1, y0, z0), a), mix(point(which, x0, y1, z0), point(which, x1, y1, z0), a), b), mix(mix(point(which, x0, y0, z1), point(which, x1, y0, z1), a), mix(point(which, x0, y1, z1), point(which, x1, y1, z1), a), b), c);
}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let w0 = ways[2u * id.x]; let w1 = ways[2u * id.x + 1u]; let o = along(w0.xyz, w1.xyz, w0.w, w1.w); told[2u * id.x] = vec4f(o.light, 0.0); told[2u * id.x + 1u] = vec4f(o.clear, 0.0); }`;
describe.skipIf(!able)('the march of the discs under falling gas', () => {
  test.each(OLD.rays.map((r, i) => [`${r.kind} at ${r.um[0]} um`, i] as const))('%s: light and what is let through', async (_, i) => {
    const old = OLD.rays[i]!, kind = old.kind as FieldKind, small = OLD.plans[kind.startsWith('age') ? 'one' : 'round'], [n, m, nf, seg] = small.col as [number, number, number, number], plan: Plan = { ...planOf(kind), heat: small.heat as unknown as Room, many: small.many as unknown as Room, samples: small.ns, columns: { n, m, nf, seg }, packets: small.packets, warm: small.warm };
    const wrote = await made(kind, old.um, old.sand, plan), none = { label: '', size: [1, 1, 1], data: new Float32Array(4) }, find = (l: string) => wrote.find(w => w.label === l) ?? none, all = [find('birth columns'), ...[0, 1, 2].map(b => find(`birth light, band ${b}`)), find('birth warmth')];
    const heads = new Uint32Array(8 * 5), tables = new Float32Array(all.reduce((a, t) => a + t.data.length, 0)); let o = 0; all.forEach((t, k) => { heads.set([...t.size, o, t.data.length / (t.size[0]! * t.size[1]! * t.size[2]!)], 8 * k); tables.set(t.data, o); o += t.data.length; });
    const e: [number, number, number] = [0, 0, 0], { data } = fieldRows(kind, old.um, old.sand, { near: e, away: 0, right: e, up: e, fwd: e, pixel: 0, width: 1, height: 1 }, plan), reach = FIELDS[kind].p[20]!, dirs = old.dirs as number[][], ways = new Float32Array(8 * dirs.length);
    dirs.forEach((d, k) => { const E = old.eye, near = E[0]! * d[0]! + E[1]! * d[1]! + E[2]! * d[2]!, q = E.map((x, a) => x - near * d[a]!), p2 = q[0]! ** 2 + q[1]! ** 2 + q[2]! ** 2, L = Math.sqrt(Math.max(0, reach * reach - p2)); ways.set([...q, Math.max(near, -L), ...d, L], 8 * k); });
    const told = runNative(MARCH, [new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4), tables, heads, ways, new Float32Array(8 * dirs.length)], dirs.length), light: number[] = [], clear: number[] = [], top = Math.max(...(old.light as number[][]).flat());
    dirs.forEach((_, k) => { for (let c = 0; c < 3; c++) { const v = old.light[k]![c]!; if (v > 1e-4 * top) light.push(told[8 * k + c]! / v); clear.push(Math.abs(told[8 * k + 4 + c]! - old.clear[k]![c]!)); } }); light.sort((a, b) => a - b); const at = (s: number) => light[Math.min(light.length - 1, Math.floor(s * light.length))]!;
    console.log(old.kind, old.um[0], 'rays with light', light.length, 'light over the old: 1 %', at(.01).toFixed(4), '16 %', at(.16).toFixed(4), 'middle', at(.5).toFixed(4), '84 %', at(.84).toFixed(4), '99 %', at(.99).toFixed(4), 'let through, most off', Math.max(...clear).toExponential(1));
    expect(Math.abs(at(.5) - 1)).toBeLessThan(.02); expect(at(.16)).toBeGreaterThan(.95); expect(at(.84)).toBeLessThan(1.05); expect(Math.max(...clear)).toBeLessThan(.02);
  }, 240000);
});
