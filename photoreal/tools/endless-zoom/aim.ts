/**
 * What there is to zoom to from the home planet of cloud/one-world-2: stars inside a nebula, near Sun-like stars.
 * Runs in a checkout of cloud/one-world-2 with this folder beside its tools/objects (README.md).
 *   npx vite-node tools/endless-zoom/aim.ts GALAXY nebula|near [region]
 * Prints address, magnitude, distance, angle from the nebula's middle.
 */
import { readFileSync } from 'node:fs';
import { starsFrom, lumOf } from '../objects/one-world/ladder';
import { kit, NIGHT, line } from '../objects/one-world/journey';
import { system } from '../objects/one-world/address';
const [dir, what, reg = '284'] = process.argv.slice(2).filter(x => !x.endsWith('aim.ts'));
const b = readFileSync(`${dir}/tables.f32`), k = kit({ tables: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), regions: JSON.parse(readFileSync(`${dir}/regions.json`, 'utf8')) }, '/tmp'), l = line(k), g = k.place.galaxy, eye = l.here as number[];
const d3 = (p: number[]) => Math.hypot(p[0]! - eye[0]!, p[1]! - eye[1]!, p[2]! - eye[2]!) * g.pc;
if (what === 'nebula') {
  const c = k.regions[+reg]!, D = d3(c.centre), n = c.centre.map((x: number, i: number) => (x - eye[i]!) * g.pc / D);
  console.log('region', reg, 'pc', D.toFixed(1), 'radius', c.radius, 'rMax', c.rMax, 'q49', c.q49, 'age', c.age, 'eye', eye, 'night', NIGHT);
  const near = starsFrom(g, c.centre, lumOf(6.2) / (c.rMax / g.pc) ** 2).filter((q: any) => q.M > 3.8 && q.M < 6 && Math.hypot(...q.at.map((x: number, i: number) => x - c.centre[i])) * g.pc < c.rMax);
  for (const q of near.sort((a: any, z: any) => a.M - z.M).slice(0, 60)) { const v = q.at.map((x: number, i: number) => (x - eye[i]!) * g.pc), z = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], r = Math.hypot(...v), off = Math.sqrt(Math.max(0, r * r - z * z)); console.log(q.id, 'M', q.M.toFixed(2), 'T', q.T.toFixed(0), 'pc', r.toFixed(2), 'before centre', (D - z).toFixed(1), 'off axis pc', off.toFixed(2)); }
} else {
  const near = starsFrom(g, eye, lumOf(5.8) / (25 / g.pc) ** 2).filter((q: any) => q.M > 4 && q.M < 5.8 && d3(q.at) < 25 && d3(q.at) > 1).sort((x: any, y: any) => d3(x.at) - d3(y.at)).slice(0, 12);
  for (const q of near) { const s = system(g, q), v = q.at.map((x: number, i: number) => (x - eye[i]!) * g.pc / d3(q.at)); console.log(q.id, 'M', q.M.toFixed(2), 'T', q.T.toFixed(0), 'pc', d3(q.at).toFixed(2), 'dir', v.map((x: number) => x.toFixed(3)).join(' '), 'planets', s.planets.map((p: any) => `${p.kind}@${p.orbit.a.toFixed(2)}`).join(' ')); }
}
