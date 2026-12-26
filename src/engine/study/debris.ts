/** Remnants by element: what the old program (tools/objects/elements/march.cpp) works out before it marches. The march itself is engine/study/shaders/debris.wgsl. */
import data from './debris.json';
import type { ChannelSpec, StudyBuild, V3 } from './types';

type Name = keyof typeof data;
/** march.cpp hash(); whole numbers of 32 bits throughout. */
export function hash(x: number, y: number, z: number, s: number): number {
  let h = (Math.imul(x, 0x8da6b343) + Math.imul(y, 0xd8163841) + Math.imul(z, 0xcb1ab31f) + Math.imul(s, 0x9E3779B1)) >>> 0;
  h = Math.imul(h ^ h >>> 16, 0x7feb352d); h = Math.imul(h ^ h >>> 15, 0x846ca68b);
  return (h ^ h >>> 16) >>> 0;
}
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => { const l = 1 / Math.max(Math.hypot(...a), 1e-20); return [a[0] * l, a[1] * l, a[2] * l]; };

/** Black-body-like light of warm dust, as energy at places evenly spread in the logarithm of the wavelength. */
const warm = (kelvin: number, from: number, to: number, n = 40): [number, number][] => {
  const out = Array.from({ length: n }, (_, i) => { const um = from * (to / from) ** ((i + .5) / n); return [um, um ** -5.5 / Math.expm1(14387.77 / um / kelvin)] as [number, number]; });
  const sum = out.reduce((t, x) => t + x[1], 0); return out.map(([um, e]) => [um, e / sum]);
};
/** Energy per logarithm of frequency going as nu^slope between two wavelengths. */
export const power = (slope: number, from: number, to: number, n = 60): [number, number][] => {
  const out = Array.from({ length: n }, (_, i) => { const um = from * (to / from) ** ((i + .5) / n); return [um, (from / um) ** slope] as [number, number]; });
  const sum = out.reduce((t, x) => t + x[1], 0); return out.map(([um, e]) => [um, e / sum]);
};
/**
 * The seventeen lights of march.cpp (tables.py debris(), then its three layers of the shell), where each lies in the spectrum (um), and
 * its strength beside the others in the old pictures (sheets.py remnant(): each at its own bright level, sulphur 3.2 times).
 */
const LIGHTS: { name: string; at: [number, number][]; weight: number }[] = [
  { name: 'O', at: [[1.897e-3, .6], [2.16e-3, .4]], weight: 1 }, { name: 'Ne', at: [[1.345e-3, .65], [1.213e-3, .35]], weight: 1 },
  { name: 'Mg', at: [[9.17e-4, .75], [8.42e-4, .25]], weight: 1 }, { name: 'Si', at: [[6.65e-4, .8], [6.18e-4, .2]], weight: 1 },
  { name: 'S', at: [[5.04e-4, .85], [4.73e-4, .15]], weight: 1 }, { name: 'Ar and Ca', at: [[3.95e-4, .6], [3.18e-4, .4]], weight: 1 },
  { name: 'Fe L', at: [[1.7e-3, .4], [1.5e-3, .3], [1.1e-3, .3]], weight: 1 },
  { name: '[O III]', at: [[.5007, .749], [.4959, .251]], weight: 1 }, { name: '[S II]', at: [[.6716, .5], [.6731, .5]], weight: 3.2 },
  { name: 'Warm new dust', at: warm(100, 8, 160), weight: 1 }, { name: '44Ti', at: [[1.826e-5, .47], [1.581e-5, .53]], weight: 1 },
  { name: '[Fe II]', at: [[17.94, .3], [25.99, .7]], weight: 0 }, { name: '[Si II]', at: [[34.81, 1]], weight: 1 }, { name: 'Fe K', at: [[1.85e-4, 1]], weight: 0 },
  // The swept shell: hot gas in X-rays, and its dust in the infrared.
  { name: 'Swept shell', at: [...power(-.3, 1.5e-4, 4e-3, 30).map(([um, e]) => [um, .5 * e] as [number, number]), ...warm(75, 12, 160).map(([um, e]) => [um, .5 * e] as [number, number])], weight: .1 },
  { name: 'Synchrotron rim', at: power(-.6, 1e-4, 4e-3), weight: .4 }, { name: 'H-alpha', at: [[.6563, 1]], weight: 1 },
];

export function debris(name: Name): StudyBuild {
  const o = data[name], rnd = (k: number) => (hash(k, 7, 3, o.seed) >>> 8) / 16777216;
  const dir = (k: number): V3 => { const z = 2 * rnd(k) - 1, p = 6.2831853 * rnd(k + 1), r = Math.sqrt(1 - z * z); return [r * Math.cos(p), r * Math.sin(p), z]; };
  const axis = dir(10), kick = dir(20), view = dir(30), up = unit(cross(view, [.3, .2, .93])), right = cross(up, view), off = [40 * rnd(40), 40 * rnd(41), 40 * rnd(42)];
  const own = new Float32Array(4 * (8 + 4 * o.rows)), ia = o.kind === 1, [rr, msh, plume, jets, lop] = o.head as [number, number, number, number, number];
  own.set([rr, msh, plume, jets, lop, o.rows, o.kind, 0, ...o.how], 0); own.set(axis, 16); own.set(kick, 20); own.set(off, 24);
  const level = (c: number) => o.level[c]! > 0 ? o.level[c]! : 1;
  // Each column over its own bright level: X-ray lights of 1e-23 would not survive single precision.
  for (let i = 0; i < o.rows; i++) for (let c = 0; c < 14; c++) own[4 * (8 + 4 * i) + c] = o.table[14 * i + c]! / level(c);
  // In visible light a Type Ia shows its thin hydrogen sheet and nothing else; a core collapse shows no sheet (sheets.py).
  const shows = (c: number) => ia ? c !== 7 && c !== 8 && c !== 10 : c !== 16;
  const channels: ChannelSpec[] = LIGHTS.map((l, c) => ({ name: l.name, at: l.at, strength: shows(c) && o.level[c]! > 0 ? c > 13 ? l.weight / level(c) : l.weight : 0 }));
  return { kind: 'debris', seed: o.seed, steps: 96, reach: Math.sqrt(1.02), pcPerUnit: o.radiusPc, brightness: 4e34, own, channels, view, up, right, half: 1.12 };
}
