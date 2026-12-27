// Finds the first sky that the page ships (src/universe/sky/opening.ts). PART=i/n makes one part of n and writes it beside; JOIN=n puts them together.
//   npx esbuild tools/universe/first-sky.ts --bundle --platform=node --format=esm --loader:.txt=text --outfile=/tmp/first-sky.mjs
import { deserialize } from 'node:v8';
import { readFileSync, writeFileSync } from 'node:fs';
import { cameraFocalPx, cameraRotationMatrix, defaultCamera } from '../../src/core/camera/state';
import { INITIAL_SCENARIO } from '../../src/engine/config/initial-scenario';
import { findScenario } from '../../src/makers/galaxy/presets';
import { openCatalogue } from '../../src/universe/catalogue';
import { ETA_NOW } from '../../src/universe/time/cosmology';
import { packSky, unpackSky, type FirstLook } from '../../src/universe/sky/opening';
import type { Cone, FarEntries, Place, Vec3 } from '../../src/universe/interface';
import { FIELD_AXIS, FIELD_HALF_RAD, FIELD_SEARCH_R } from '../../src/universe/address/field-survey';
import { HOME } from '../../src/universe/address/home';

const OUT = process.env.OUT ?? 'out', ALL = Number(process.env.ALL ?? 14), AHEAD = Number(process.env.AHEAD ?? 25);
// The page's opening view, in the axes of the universe (a guest's own are those), with the room the session asks for beyond the corners.
const c = { ...defaultCamera(1600, 1000), ...findScenario(INITIAL_SCENARIO).camera }, m = cameraRotationMatrix({ ...c, width: 1600, height: 1000 });
const half = Math.atan(Math.hypot(1600, 1000) / 2 / cameraFocalPx({ ...c, width: 1600, height: 1000 })) * 1.5 + 0.002;
const looks: FirstLook[] = [{ axis: [0, 0, 1], half: Math.PI, magnitude: ALL }, { axis: [-m[6]!, -m[7]!, -m[8]!] as Vec3, half, magnitude: AHEAD },
  { axis: FIELD_AXIS, half: FIELD_HALF_RAD, magnitude: FIELD_SEARCH_R }];
/** All in one, each galaxy once, brightest first. */
function join(all: FarEntries[], ranks = true): FarEntries {
  const rows: [e: FarEntries, i: number][] = [], had = new Set<string>();
  for (const e of all) for (let i = 0; i < e.count; i++) { const k = e.address.subarray(7 * i, 7 * i + 7).join(); if (!had.has(k)) { had.add(k); rows.push([e, i]); } }
  if (ranks) rows.sort(([a,i], [b,j]) => a.rank[i]! - b.rank[j]! || a.name[2*i]! - b.name[2*j]! || a.name[2*i+1]! - b.name[2*j+1]!);
  const n = rows.length, gpu = new ArrayBuffer(64 * n), out: FarEntries = { count: n, missing: 0, gpu, name: new Uint32Array(2 * n), light: new Float32Array(8 * n), rank: new Float32Array(n), eta: new Float64Array(n), address: new Int32Array(7 * n), offset: new Float64Array(3 * n), velocity: new Float32Array(3 * n) };
  rows.forEach(([e, i], o) => {
    new Uint8Array(gpu, 64 * o, 64).set(new Uint8Array(e.gpu, 64 * i, 64));
    for (const [k, w] of [['name', 2], ['light', 8], ['rank', 1], ['address', 7], ['offset', 3]] as const) out[k].set(e[k].subarray(w * i, w * i + w) as never, w * o);
  });
  return out;
}
const say = (e: FarEntries, bytes: number) => console.log('galaxies', e.count, 'to 12', e.rank.filter(r => r < 12).length, 'to 13', e.rank.filter(r => r < 13).length, 'to 14', e.rank.filter(r => r < 14).length, 'bytes', bytes);
if (process.env.JOIN) {
  const parts = Array.from({ length: Number(process.env.JOIN) }, (_, i) => unpackSky(new Uint8Array(readFileSync(`${OUT}/part-${i}.bin`))));
  const { from, looks } = parts[0]!;
  const all = parts.map(p => p.entries);
  if (process.env.DEEP && !looks.some(l => l.magnitude >= FIELD_SEARCH_R && l.axis.join() === FIELD_AXIS.join() && l.half >= FIELD_HALF_RAD)) {
    const { complete, seed, cone, answers } = deserialize(readFileSync(process.env.DEEP));
    if (!complete || (seed ?? 1) !== 1 || cone.etaNow !== ETA_NOW || cone.s !== 1 || cone.chi[0] || cone.chi[1] !== 9600 ||
      [cone.origin, cone.apex].some(p => JSON.stringify(p) !== JSON.stringify(from))) throw Error('Use a complete light cone from home today');
    looks.push({ axis: cone.axis, half: Math.acos(cone.cosHalf), magnitude: cone.cut.magnitude });
    all.unshift(...answers);
  }
  const entries = join(all), bytes = packSky({ from, looks, entries });
  writeFileSync(`${OUT}/first-sky.bin`, bytes); say(entries, bytes.length); console.log(JSON.stringify(looks));
} else {
  const [part, of] = (process.env.PART ?? '0/1').split('/').map(Number) as [number, number], sky = openCatalogue({ hostRoom: 4e8, fieldRoom: 3e8 }), from: Place = (await sky.record(HOME, ETA_NOW)).place, found: FarEntries[] = [];
  const keep = (e: FarEntries, had: FirstLook[]) => {
    const bytes = packSky({ from, looks: had, entries: e }), back = unpackSky(bytes);
    if (back.entries.count !== e.count || back.entries.address.some((a, i) => a !== e.address[i])) throw new Error('What was packed does not come back the same');
    writeFileSync(`${OUT}/part-${part}.bin`, bytes); say(e, bytes.length);
  };
  // Before the hours of work: a small sample goes through the packing and back.
  const cone = (l: FirstLook): Cone => ({ etaNow: ETA_NOW, s: 1, origin: from, apex: from, axis: l.axis, cosHalf: Math.cos(l.half), chi: [0, 9600], cut: { magnitude: l.magnitude }, share: [part, of] });
  const small: FirstLook = { axis: [0, 0, 1], half: Math.PI, magnitude: 10 }; keep(join([...sky.stream(cone(small))]), [small]);
  for (const [k, l] of looks.entries()) {
    // Step by step, as the tiles of the bright ones serve the fainter.
    const t = performance.now(); let last = t, n = 0;
    for (const e of sky.stream(cone(l))) { found.push(e); n += e.count; if (performance.now() - last > 6e4) { last = performance.now(); console.log('part', part, 'so far', n, 'tiles', sky.cost().tiles, 's', Math.round((last - t) / 1000)); } }
    console.log('part', part, 'half angle', (l.half * 180 / Math.PI).toFixed(2), 'r <', l.magnitude, 'galaxies', n, 's', Math.round((performance.now() - t) / 1000));
    // Kept after each look, so that a fault in a later one loses nothing.
    keep(join(found), looks.slice(0, k + 1));
  }
}
