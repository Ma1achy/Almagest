// Work of the catalogue sky at 3024 x 1890, counted from the lists themselves: npx vite-node tools/universe/sky-counts.ts [MAGNITUDE]
// The home view of the scene `group` at 50 degrees, then a list filled to its limit by copies turned about the eye, then telescope fields.
import { openCatalogue } from '../../src/universe/catalogue';
import { ETA_NOW } from '../../src/universe/cosmology';
import type { Vec3 } from '../../src/universe/interface';
import { HOME } from '../../src/session/universe';
import { readEntries, skyTable, type Seen, type View } from '../../src/universe/sky';

const SAMPLE_SIZE = 8192;
const m = +(process.argv[2] ?? 10), W = 3024, H = 1890, focal = H / 2 / Math.tan(25 * Math.PI / 180), sky = openCatalogue(), at = sky.recordNow(HOME, ETA_NOW).place;
const e = sky.look({ etaNow: ETA_NOW, s: 1, origin: at, apex: at, axis: [0, 0, -1], cosHalf: Math.cos(0.75), chi: [0, 9600], cut: { magnitude: m } }), list = readEntries(e, at).filter(s => Math.hypot(...s.at) > 0.05);
const view = (f: number): View => ({ width: W, height: H, focal: f, rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], eye: [0, 0, 0] });
const say = (what: string, v: View, l: Seen[]) => {
  const t0 = performance.now(), n = 5; let r = skyTable(v, l, [0.62, 0.53, 0.47], 1e5, new Set()); for (let i = 1; i < n; i++) r = skyTable(v, l, [0.62, 0.53, 0.47], 1e5, new Set());
  const c = r.counts, tiles = Math.ceil(W / 16) * Math.ceil(H / 16);
  // cone_field: 4 rows of headers and one of the tile; then for each source listed there one list word and its four rows.
  console.log(what, '| galaxies', c.galaxies, '| rows', c.rows, '| a tile: mean', (c.listed / tiles).toFixed(2), 'most', c.most, '| reads a pixel: mean', (5 + 5 * c.listed / tiles).toFixed(1), 'most', 5 + 5 * c.most, '| upload', (c.bytes / 1e6).toFixed(2), 'MB | list made in', ((performance.now() - t0) / n).toFixed(1), 'ms (this machine)');
};
const turn = (s: Seen, a: number, k: number): Seen => ({ ...s, key: `${s.key}/${k}`, at: [s.at[0] * Math.cos(a) - s.at[1] * Math.sin(a), s.at[0] * Math.sin(a) + s.at[1] * Math.cos(a), s.at[2]] as Vec3 });
say(`home, 50 degrees, to ${m}`, view(focal), list);
const full = Array.from({ length: Math.ceil(2 * SAMPLE_SIZE / list.length) }, (_, k) => list.map(s => turn(s, 0.7 * k + 0.01, k))).flat();
say(`rotated test sample (${full.length})`, view(focal), full);
say('the same through a lens ten times as long', view(10 * focal), full);
