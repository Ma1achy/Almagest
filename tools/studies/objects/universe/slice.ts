import { checked } from '../../../../src/app/measure/bench/proof/checked.dev';
// Bundle with esbuild and run as: node slice.mjs X Y Z NX NY NZ (tiles of level 9, 64 Mpc) REDSHIFT LEAST_HALO OUT.f64
import { writeFileSync } from 'node:fs';
import { BAND_NAMES } from '../../../../src/universe/census/starlight';
import { defaultCosmology } from '../../../../src/core/physics/cosmology';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { D2_NOW, pathFor, type HostTile } from '../../../../src/universe/catalogue/hosts';
import { spacing } from '../../../../src/universe/address/field';
import type { Vec3 } from '../../../../src/universe/interface';
import { recordOf } from '../../../../src/universe/time/light';
import { family, momentAt } from '../../../../src/universe/catalogue/members';

const cosmos = defaultCosmology();
const [X, Y, Z, nx, ny, nz, z, least] = process.argv.slice(2, 10).map(Number) as [number, number, number, number, number, number, number, number];
const s = openCatalogue({ hostRoom: 400e6, fieldRoom: 60e6 }), m = momentAt(z), D2 = cosmos.growth2(z), rows: number[] = [], lo = [X, Y, Z].map(v => v * 64), hi = [X + nx, Y + ny, Z + nz].map(v => v * 64);
const KINDS = ['spiral', 'barred spiral', 'lenticular', 'elliptical', 'irregular', 'clumpy', 'compact', 'merger', 'disc'];
let id = 0;
const add = (t: HostTile, i: number) => {
  id++;
  const x = [0, 1, 2].map(a => t.corner[a]! + t.at[3 * i + a]! + t.pull[3 * i + a]! * (m.D - 1) + t.pull2[3 * i + a]! * (D2 - D2_NOW)), path = pathFor(t.logM[i]!, t.speed[i]!), M = path.mass(z);
  for (const q of family({ hi: t.name[2 * i]!, lo: t.name[2 * i + 1]! }, path, m, least)) {
    const g = recordOf(q, m);
    rows.push(id, x[0]! + q.at[0], x[1]! + q.at[1], x[2]! + q.at[2], Math.log10(M), Math.log10(g.halo), q.from ? q.from.t <= m.t ? q.slots.length : -1 : 0, Math.log10(g.stars), Math.log10(Math.max(1e-9, g.sfr)), KINDS.indexOf(g.kind), g.disturbed, g.next && g.next.ratio > 0.25 ? g.next.t - m.t : 99, ...BAND_NAMES.map(b => g.seen[b]));
  }
};
const tops = [1.6e13, 3e11, 3.3e10], go = (level: number, c: Vec3) => {
  const t = checked(s.hosts(level, c));
  for (let i = 0; i < t.count && 10 ** t.logM[i]! >= least; i++) add(t, i);
  if (level < 12 && tops[level - 9]! > least) for (let o = 0; o < 8; o++) go(level + 1, [2 * c[0] + (o >> 2 & 1), 2 * c[1] + (o >> 1 & 1), 2 * c[2] + (o & 1)]);
};
for (const level of [6, 7, 8]) {
  const w = 512 / 2 ** (level - 6), h = spacing(level), a = lo.map(v => Math.floor(v / w)), b = hi.map(v => Math.ceil(v / w));
  for (let i = a[0]!; i < b[0]!; i++) for (let j = a[1]!; j < b[1]!; j++) for (let k = a[2]!; k < b[2]!; k++) { const t = checked(s.hosts(level, [i, j, k])); for (let q = 0; q < t.count; q++) if ([0, 1, 2].every(e => { const v = t.lattice[3 * q + e]! * h; return v >= lo[e]! && v < hi[e]!; })) add(t, q); }
}
for (let i = X; i < X + nx; i++) for (let j = Y; j < Y + ny; j++) for (let k = Z; k < Z + nz; k++) go(9, [i, j, k]);
writeFileSync(process.argv[10]!, new Uint8Array(Float64Array.from(rows).buffer));
console.log('galaxies', rows.length / 20, 'tiles', s.web.made, 'seconds in the web', s.cost().seconds.toFixed(1));
