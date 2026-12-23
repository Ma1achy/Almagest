// The named scenes, picked by search from the seed, never placed by hand: makes src/universe/scenes.json.
// Bundle with esbuild and run as: node scenes.mjs NAME OUT.json   (one scene a process; join.py puts them together)
import { writeFileSync } from 'node:fs';
import { addressRow, mpcOf, NOW, openCatalogue, placeOf, type Sky } from '../../../src/universe/catalogue';
import { chiAt, ETA_NOW, etaOf } from '../../../src/universe/cosmology';
import type { Address, Clock, Place, Vec3 } from '../../../src/universe/interface';

const START: Place = { cell: [96, 224, 96], offset: [0, 0, 0] };
export interface Scene { name: string; what: string; at: Address | null; /** Camera: place, where it looks, up. */ camera: { place: Place; look: Vec3; up: Vec3 }; fov: number; clock: Clock; numbers: Record<string, number | string>; /** Where the galaxy itself lies. */ homePlace?: Place }
const s: Sky = openCatalogue({ hostRoom: 300e6, fieldRoom: 250e6 }), len = (v: Vec3) => Math.hypot(...v), unit = (v: Vec3) => v.map(x => x / len(v)) as Vec3, sub = (a: Vec3, b: Vec3) => a.map((x, i) => x - b[i]!) as Vec3, add = (a: Vec3, b: Vec3, k = 1) => a.map((x, i) => x + k * b[i]!) as Vec3;
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const across = (v: Vec3) => unit(cross(v, Math.abs(v[2]) < 0.8 ? [0, 0, 1] : [1, 0, 0]));
const scene = (name: string, what: string, at: Address | null, from: Vec3, target: Vec3, fov: number, numbers: Scene['numbers'], clock = NOW): Scene => { const look = unit(sub(target, from)); return { name, what, at, camera: { place: placeOf(from), look, up: across(look) }, fov, clock, numbers }; };
const big = (at: Address, eta = ETA_NOW) => { const r = s.recordNow(at, eta); return { r, x: mpcOf(r.place) }; };
/** Large galaxies within a radius, with their places, most stars first. */
const around = (x: Vec3, radius: number, stars: number, leastHalo = 1e11, clock = NOW) => { const e = s.around(placeOf(x), radius, clock, leastHalo); return Array.from({ length: e.count }, (_, i) => big(addressRow(e, i), e.eta[i])).filter(g => g.r.galaxy.stars > stars).sort((a, b) => b.r.galaxy.stars - a.r.galaxy.stars); };
const facts = (g: ReturnType<typeof big>) => ({ kind: g.r.galaxy.kind, logStars: +Math.log10(g.r.galaxy.stars).toFixed(2), logHalo: +Math.log10(g.r.galaxy.halo).toFixed(2), radiusKpc: +g.r.galaxy.radius.toFixed(1), z: +g.r.galaxy.z.toFixed(3) });

const makers: Record<string, () => Scene | null> = {
  group() {
    // two large spirals, each in its own halo, about 780 kpc apart, and nothing as large near them
    for (const at of s.search({ kinds: ['spiral', 'barred spiral'], logStars: [10.5, 11.1], logHost: [11.9, 12.6], satellite: false, reach: 260 }, START, 2500)) {
      const a = big(at), near = around(a.x, 1.8, 2e10).filter(g => len(sub(g.x, a.x)) > 1e-4), b = near[0];
      if (near.length !== 1 || !b) continue;
      const d = len(sub(b.x, a.x));
      if (d < 0.65 || d > 0.9 || !b.r.galaxy.kind.includes('spiral')) continue;
      const n = s.around(placeOf(add(a.x, sub(b.x, a.x), 0.5)), 1.5, NOW, 4e9).count, way = unit(sub(b.x, a.x)), side = across(way);
      return scene('group', 'Two large spirals and their small companions, seen from beside the nearer one', at, add(add(a.x, way, -0.16), side, 0.1), add(a.x, sub(b.x, a.x), 0.5), 60, { ...facts(a), apartMpc: +d.toFixed(3), otherLogStars: +Math.log10(b.r.galaxy.stars).toFixed(2), otherKind: b.r.galaxy.kind, membersWithin1_5Mpc: n });
    }
    return null;
  },
  field() {
    const at = s.search({ kinds: ['spiral', 'barred spiral'], logStars: [10.3, 11], satellite: false, company: [0, 0], shape: 'wall', reach: 120 }, START, 60).find(a => around(big(a).x, 4, 2e10).length === 1);
    if (!at) return null;
    const a = big(at);
    return scene('field', 'A large spiral with no other within 4 Mpc', at, add(a.x, unit([1, 0.4, 0.3]), 0.12), a.x, 60, facts(a));
  },
  cluster() {
    const at = s.search({ logHost: [14.7, 15.6], satellite: false, reach: 500 }, START, 1)[0]!, a = big(at), n = around(a.x, 2, 1e10);
    return scene('cluster', 'Among the members of a rich cluster, its giant ahead', at, add(a.x, unit([1, 0.5, -0.4]), 0.7), a.x, 60, { ...facts(a), logHost: +Math.log10(a.r.galaxy.host).toFixed(2), largeWithin2Mpc: n.length, early: +(n.filter(g => ['elliptical', 'lenticular'].includes(g.r.galaxy.kind)).length / n.length).toFixed(2) });
  },
  'compact-group'() {
    for (const at of s.search({ logHost: [12.9, 13.8], satellite: false, reach: 400 }, START, 3000)) {
      const a = big(at), near = around(a.x, 0.15, 1e10, 8e10);
      if (near.length < 4) continue;
      const wide = around(a.x, 0.4, 1e10, 8e10).length;
      if (wide > near.length + 2) continue;
      return scene('compact-group', 'Four or more large galaxies within some 150 kpc of the middle one', at, add(a.x, unit([0.4, 1, 0.5]), 0.3), a.x, 50, { ...facts(a), large: near.length, furthestKpc: Math.round(1000 * Math.max(...near.map(g => len(sub(g.x, a.x))))) });
    }
    return null;
  },
  merger() {
    for (const at of s.search({ merging: true, logStars: [10.3, 11.2], satellite: false, reach: 260 }, START, 40)) {
      const a = big(at), other = a.r.galaxy.next && a.r.galaxy.next.ratio > 0.25 ? around(a.x, 0.09, a.r.galaxy.stars * 0.15, 2e10).find(g => len(sub(g.x, a.x)) > 0.004) : undefined;
      if (!other) continue;
      return scene('merger', 'Two galaxies about to join', at, add(a.x, unit([0.3, 0.5, 1]), 0.14), add(a.x, sub(other.x, a.x), 0.5), 45, { ...facts(a), ratio: +(other.r.galaxy.stars / a.r.galaxy.stars).toFixed(2), apartKpc: +(1000 * len(sub(other.x, a.x))).toFixed(1), joinInGyr: +(a.r.galaxy.next!.t - a.r.galaxy.t).toFixed(2) });
    }
    return null;
  },
  wall() {
    const at = s.search({ shape: 'wall', density: [2, 6], logStars: [10.3, 11], satellite: false, reach: 200 }, START, 1)[0]!, a = big(at), q = s.squeezed(a.x);
    // beside the sheet, looking along it
    const along = across(q.axis);
    return scene('wall', 'In a sheet of galaxies, looking along it', at, add(add(a.x, along, -4), q.axis, 1.2), add(a.x, along, 20), 75, { ...facts(a), density: +q.density.toFixed(2), squeezed: q.lengths.map(v => v.toFixed(2)).join(' '), normal: q.axis.map(v => v.toFixed(3)).join(' ') });
  },
  void() {
    // the emptiest of places tried, then the galaxy nearest to it
    let best: Vec3 = [0, 0, 0], low = Infinity;
    for (let i = 0; i < 2500; i++) { const x = mpcOf(START).map((v, a) => v + 110 * Math.sin(12.9898 * (i + 1) * (a + 1.37) + a)) as Vec3, d = s.densityAt(x); if (d < low) { low = d; best = x; } }
    const near = around(best, 25, 1e10).sort((p, q) => len(sub(p.x, best)) - len(sub(q.x, best)))[0];
    return scene('void', 'In the emptiest place of the neighbourhood', near ? s.recordNow(near.r.address, ETA_NOW).address : null, best, near ? near.x : add(best, [1, 0, 0]), 75, { density: +low.toFixed(3), nearestLargeMpc: near ? +len(sub(near.x, best)).toFixed(1) : '>25' });
  },
  'z2': () => early('z2', 2, [10.3, 11.3]),
  'z8': () => early('z8', 8, [8.8, 10.5]),
  'dark-ages': () => empty('dark-ages', 40, 'Neutral gas before the first stars; no galaxy yet'),
  'first-light': () => empty('first-light', 700, 'In front of the wall of first light'),
};
const OUT = unit([0.48, 0.62, 0.62]), home = mpcOf(START), stopped: Clock = { etaNow: ETA_NOW, s: 1, origin: START };
function early(name: string, z: number, logStars: [number, number]): Scene | null {
  const x = add(home, OUT, chiAt(z)), at = s.search({ eta: etaOf(z), logStars, satellite: false, logHost: [Math.max(10.6, logStars[0] + 1.4), 14], reach: 160 }, placeOf(x), 1)[0];
  if (!at) return null;
  // its own time on the stopped clock, wherever it lies
  let r = s.recordNow(at, etaOf(z));
  for (let i = 0; i < 3; i++) r = s.recordNow(at, ETA_NOW - len(sub(mpcOf(r.place), home)));
  const g = mpcOf(r.place);
  return scene(name, `A galaxy as it was at redshift ${z}, from beside it, the clock stopped at home`, at, add(g, unit([1, -0.3, 0.6]), z > 5 ? 0.09 : 0.18), g, 60, { ...facts({ r, x: g }), sfr: +r.galaxy.sfr.toFixed(1) }, stopped);
}
function empty(name: string, z: number, what: string): Scene { const x = add(home, OUT, chiAt(z)); return scene(name, what, null, x, add(x, OUT), 60, { z }, stopped); }

const name = process.argv[2]!, t = performance.now(), made = makers[name]!();
if (made?.at) made.homePlace = s.recordNow(made.at, made.clock.s ? ETA_NOW - len(sub(mpcOf(made.camera.place), home)) : ETA_NOW).place;
if (made) writeFileSync(process.argv[3]!, JSON.stringify(made));
console.log(name, made ? JSON.stringify(made.numbers) : 'NONE', ((performance.now() - t) / 1000).toFixed(0) + 's', 'tiles', s.web.made);
