/**
 * Pages of one zoom from the home planet of cloud/one-world-2 (README.md): one view an octave, all about one target.
 *   npx vite-node tools/endless-zoom/shots.ts GALAXY OUT NAME TARGET FOV0 OCTAVES W H [sub] [spp]
 * TARGET: star=<address>[:<pc behind it>] | dir=<azimuth>:<height>:<pc> (degrees in the galaxy's frame) | nebula=<region>[:x:y] (x, y in units of its radius, across the line of sight)
 * Writes one-world's shot files, and for narrow views the aim: distance and galaxy point in doubles, and the noise anchor there.
 */
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { galaxy, type V3 } from '../objects/one-world/galaxy';
import { starAt } from '../objects/one-world/ladder';
import { coneStars, lumOf, shownAt, type Found } from './cone';
import { bandColour } from '../objects/one-world/colour';
import { brightT, writeShot, lookAt, type Region } from '../objects/one-world/shots';
import { galaxyFrame } from '../objects/one-world/address';
import { at } from '../../src/rosse-core/frames';
import { systemAnchor } from '../../src/photometric/volume/origin';
import { VT_FRAME_ROWS, VT_SYSTEM_ROWS } from '../../src/photometric/volume/layout';

/** Where one-world's home planet is (journey.ts HOME, NIGHT), scene units; aim.ts prints it. */
export const HERE: V3 = [1.4622566805003276, -0.706309622416897, -0.02692161409492662];
// from: x,y,z in kpc, or `out:<Mpc>:<degrees above the disc>:<azimuth>` about the target
const [dir, out, name, target, f0, n, w, h, sub = '2', spp = '1', from, k0 = '0'] = process.argv.slice(2).filter(x => !x.endsWith('shots.ts')) as string[];
const g = galaxy(4711), b = readFileSync(`${dir}/tables.f32`), tables = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), regions = JSON.parse(readFileSync(`${dir}/regions.json`, 'utf8')) as Region[];
mkdirSync(out!, { recursive: true });
const outside = from?.startsWith('out') ? from.split(':').slice(1).map(Number) as [number, number, number] : null, R0 = Math.PI / 180;
// outside, the eye is set from the target's own region, so that the sight line meets it whatever the angle
const eye = outside ? regions[+target!.split('=')[1]!.split(':')[0]!]!.centre.map((c, i) => c + outside[0] * 1e6 / g.pc * [Math.cos(outside[1] * R0) * Math.cos(outside[2] * R0), Math.cos(outside[1] * R0) * Math.sin(outside[2] * R0), Math.sin(outside[1] * R0)][i]!) as V3 : from && from !== '-' ? from.split(',').map(x => +x * 1000 / g.pc) as V3 : HERE;
let to: V3; const [kind, what] = target!.split('=') as [string, string];
if (kind === 'star') { const [id, behind = '0'] = what.split(':'); to = starAt(g, id!).at; const e = to.map((x, i) => x - eye[i]!), l = Math.hypot(...e); to = to.map((x, i) => x + e[i]! / l * +behind / g.pc) as V3; }
else if (kind === 'dir') { const [l, b, pc] = what.split(':').map(Number) as [number, number, number]; to = [Math.cos(b * R0) * Math.cos(l * R0), Math.cos(b * R0) * Math.sin(l * R0), Math.sin(b * R0)].map((x, i) => eye[i]! + x * pc / g.pc) as V3; }
else { const [i, x = '0', y = '0'] = what.split(':'), r = regions[+i!]!, f = r.centre.map((c, j) => c - eye[j]!) as V3, L = lookAt(f, [0, 0, 1]); to = r.centre.map((c, j) => c + (L.right[j]! * +x + L.up[j]! * +y) * r.radius / g.pc) as V3; }
const d = to.map((x, i) => x - eye[i]!) as V3, D = Math.hypot(...d), L = lookAt(d, [0, 0, 1]), anchorAt = 4 * VT_FRAME_ROWS;
// Where the coarse foreground may start: from outside, the whole galaxy is target until the picture is far smaller than its thickness
const near = (fov: number) => outside ? (fov > 1.5e-4 ? 14 : 0.6) : Math.min(130 / g.pc, 0.6 * D);
const rot = [L.right, L.up, L.fwd];
console.log(name, 'distance pc', (D * g.pc).toFixed(3), 'dir', rot[2]!.map(x => x.toFixed(4)).join(' '));
function stars(page: string, fov: number, mag: number): [Found, number] {
  const half = Math.atan((process.env.STARS ? 2.1 : 1) * Math.tan(fov / 2) * Math.hypot(+w!, +h!) / +h!);
  const f = coneStars(g, eye, L.fwd, half, lumOf(mag) / (10 / g.pc) ** 2, process.env.STARS ? 6e5 : 1.2e5, process.env.STARS ? 3e6 : 4e5), rows: number[] = [], put = (p: V3, lum: number, T: number, id: number) => { const e = p.map((x, i) => x - eye[i]!) as V3, d2 = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, col = bandColour(T), l = e[0] * L.fwd[0] + e[1] * L.fwd[1] + e[2] * L.fwd[2]; if (l > 0 && Math.sqrt(Math.max(0, d2 - l * l)) < 1.05 * l * Math.tan(half)) rows.push(...e, ...col.map(q => q * lum / d2), id); };
  for (const q of f.stars) { const d2 = (q.at[0] - eye[0]) ** 2 + (q.at[1] - eye[1]) ** 2 + (q.at[2] - eye[2]) ** 2; put(q.at, q.lum * shownAt(q.lum / (f.limit * d2)), q.T, 1); }
  g.bright.forEach((q, i) => put(q.at, q.lum, brightT(q.age, i), 2));
  writeFileSync(`${out}/${page}.${process.env.STARS ? 'wide' : 'stars'}.f32`, Buffer.from(Float32Array.from(rows).buffer));
  return [f, rows.length / 7];
}
for (let k = +k0; k < +k0 + +n!; k++) {
  const fov = +f0! * 2 ** -k, page = `${name}_${String(k).padStart(2, '0')}`, aimed = fov < 0.04 || !!process.env.AIM;
  // fainter stars as the view narrows: the light a pixel of sky gathers falls as its area, so the list keeps the same count a picture
  const mag = Math.min((outside ? 12.5 : 8.2) + 5 * Math.log10(1.2 / fov) * 0.72, 30);
  // STARS=1 makes the star lists alone, `.wide.f32`, over twice the page
  if (process.env.STARS) { stars(page, fov, mag); continue; }
  // one-world writes the view and its maps; the stars are ours (cone.ts), so it is asked for none
  const c = writeShot(g, tables, regions, { name: page, eye: at(galaxyFrame(g), eye), ...L, fov, size: [+w!, +h!], sub: +sub, spp: +spp, mag: -30 }, out!);
  const [f, drawn] = stars(page, fov, mag);
  writeFileSync(`${out}/${page}.txt`, readFileSync(`${out}/${page}.txt`, 'utf8').replace(/^limit .*$/m, `limit ${f.limit}`));
  if (aimed) {
    appendFileSync(`${out}/${page}.txt`, [`aim ${D}`, `aimAt ${to.join(' ')}`, `near ${near(fov)}`, `fore ${fov > 0.004 ? 33 : fov > 1e-4 ? 9 : 1}`].join('\n') + '\n');
    writeFileSync(`${out}/${page}.aim.f32`, Buffer.from(systemAnchor(tables.subarray(anchorAt, anchorAt + 4 * VT_SYSTEM_ROWS), to).buffer));
  }
  console.log(page, 'fov', fov.toExponential(3), 'mag', mag.toFixed(1), 'maps', c.maps, 'stars', drawn, 'cells', f.cells, 'born', f.born, 'rungs', f.rungs);
}
