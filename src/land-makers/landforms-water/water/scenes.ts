import type { Scene } from '../view.ts';
import { type RGB, albedo, earthLook } from '../view.ts';
import { type Region, clamp, cover, f2, mix, n2, region, distance, smooth, spread, timed } from '../region.ts';
import { type Path, along, lazy, plain, resample } from './meander.ts';
import { braided } from './braid.ts';
import { GRAND, canyon, stack } from './canyon.ts';
import { migrate } from './meander.ts';
import { dress, glaciers, ice, lakes } from './glacier.ts';
import { karst } from './karst.ts';
import { coast } from './coast.ts';
import { delta } from './delta.ts';
import { frozen } from './frozen.ts';
import { atoll } from './reef.ts';
import { fans } from './fan.ts';
import { lowCoast } from './lowcoast.ts';
import { falls } from './falls.ts';
import { till } from './till.ts';
import { arch } from './arch.ts';
import { cutDown, dressCut, travertine } from './terraces.ts';
import { iceFront } from './icefront.ts';
import { scabland } from './flood.ts';
import { layered, nitrogen } from './polar.ts';
import { relief } from '../relief.ts';

/** Lowland rivers: brown with silt, their cut-off lakes dark with plant stain. */
const PLAINS = { ext: [0.55, 0.55, 1.1] as RGB, scat: [0.006, 0.0085, 0.006] as RGB, waves: 0.5 };
export const WATER: Record<string, Scene> = {
  meander: {
    build() { const r: Region = region('meander', 2048, 5, 11); timed(r, 'river', () => plain(r, { W: 120, D: 6, Cf: 0.0172, k: 5, steps: 1500, bounds: [0, 0], slope: 1.2e-4, free: 2, silt: 0.32, forest: true }, lazy(r, 5100, 260, 1500))); return r; },
    look: () => earthLook({ water: PLAINS }),
    views: [{ name: 'air', eye: [4300, 2600, 1300], at: [5300, 5000, 0], fov: 62, sun: [235, 42] }, { name: 'low', eye: [2500, 2500, 260], at: [5200, 5400, 0], fov: 55, sun: [250, 24] }, { name: 'ground', on: 'sand', eye: [2500, 4600, 1.8], at: [2900, 4780, 6], fov: 62, sun: [215, 32] }],
  },
  braid: {
    build() {
      const r = region('braid', 1024, 6, 23), S = 6144, axis = (x: number) => S * 0.5 + 420 * Math.sin(x / S * 5.2 + 0.4) + 160 * n2(x / 1700, 0.5, 4), wide = (x: number) => 1500 + 260 * n2(x / 1500, 3.5, 8), bed = (x: number, _y: number) => 640 - x * 0.007;
      timed(r, 'mountains', () => relief(r, { uplift: (x, y) => 190 * smooth(0.5, 1.9, Math.abs(y - axis(x)) / wide(x)) + 12, fix: (x, y) => Math.abs(y - axis(x)) < wide(x) * 0.5 ? bed(x, y) : null, limit: 0.8, steps: [90, 40, 16, 6], start: x => bed(x, 0) }));
      const g = cover(r, 'grass'), f = cover(r, 'forest'), d = cover(r, 'debris'), sn = cover(r, 'snow'); timed(r, 'cover', () => skin(r, { grass: g, forest: f, debris: d, snow: sn, treeline: 1050, snowline: 1750, seed: 5 }));
      timed(r, 'braid', () => braided(r, { axis, width: 1150, W: 105, D: 2.2, threads: 5, ages: 9, bed, milk: 0.05, green: 0.9 })); return r;
    },
    look: () => earthLook({ water: MILK, stones: 1.2 }),
    views: [{ name: 'air', eye: [700, 1500, 900], at: [3300, 3150, 0], fov: 60, sun: [310, 34] }, { name: 'low', eye: [1500, 2900, 130], at: [4200, 3000, 0], fov: 60, sun: [300, 26] }, { name: 'ground', on: 'gravel', eye: [2600, 3050, 1.7], at: [4600, 2900, 120], fov: 60, sun: [285, 30] }],
  },
  glacier: {
    build: () => iced('glacier', 110), look: () => alpine(),
    views: [{ name: 'air', eye: [9800, 5600, 1500], at: [5600, 6500, 0], fov: 62, sun: [175, 34] }, { name: 'low', eye: [8000, 6050, 170], at: [6200, 6350, 0], fov: 62, sun: [205, 30] }, { name: 'ice', on: 'ice', eye: [7500, 6000, 2.2], at: [6000, 6500, 60], fov: 64, sun: [215, 34] }],
  },
  fjord: {
    build: () => iced('fjord', 1300, 900), look: () => earthLook({ water: { ext: [0.45, 0.13, 0.14], scat: [0.0008, 0.0035, 0.0036], waves: 0.9 }, rock: GNEISS, face: { bed: 26, joint: 30, massive: 0.85, relief: 0.24, stain: 0.5 }, cover: { forest: { a: albedo('forest', 1.05), b: albedo('grass', 0.7), l: 60, rough: 0.05, tree: [5.5, 13] } } }),
    views: [{ name: 'air', eye: [10600, 5500, 1350], at: [6500, 6500, 0], fov: 62, sun: [160, 34] }, { name: 'low', eye: [9300, 5980, 70], at: [6500, 6350, 120], fov: 66, sun: [150, 38] }],
  },
  snout: {
    build: () => iced('snout', 820), look: () => alpine(),
    views: [{ name: 'air', eye: [9800, 5600, 1500], at: [5600, 6500, 0], fov: 62, sun: [175, 34] }, { name: 'low', eye: [8000, 6050, 260], at: [6200, 6350, 0], fov: 62, sun: [205, 30] }],
  },
  karst: {
    build() { const r = region('karst', 1024, 6, 61), S = 6144; const p = timed(r, 'river', () => migrate(lazy(r, S * 0.42, 420, 2600), { W: 95, D: 4, Cf: 0.014, k: 6, steps: 260, bounds: [0, 0] }, () => { })); const fl = timed(r, 'karst', () => karst(r, { spacing: 235, plateau: 235, table: 0, deepen: 90, widen: 26, steep: 5, age: (x, y) => 4.0 + 3.9 * smooth(4200, 1500, y + 400 * n2(x / 1500, 0.5, 3)) })); timed(r, 'plain', () => riverIn(r, p, 95, 3.5, fl)); return r; },
    look: () => earthLook({ water: { ext: [0.5, 0.22, 0.32], scat: [0.004, 0.011, 0.008], waves: 0.4 }, rock: { a: albedo('limestone', 0.72), b: albedo('shale', 0.8), l: 24, rough: 0.12 }, face: { bed: 15, joint: 12, massive: 0.6, relief: 0.34, stain: 0.85 }, wood: { H: 11, spire: 0 }, cover: { grass: { a: albedo('grass', 1.25), b: albedo('dryGrass', 0.8), l: 90, rough: 0.012 }, forest: { a: albedo('forest', 1.1), b: albedo('grass', 0.7), l: 50, rough: 0.05, tree: [5.5, 8] } } }),
    views: [{ name: 'air', eye: [1500, 300, 620], at: [3300, 3600, 0], fov: 60, sun: [285, 28] }, { name: 'low', on: 'grass', eye: [3000, 1500, 45], at: [2700, 3600, 40], fov: 62, sun: [255, 24] }, { name: 'ground', on: 'grass', eye: [2100, 2150, 2], at: [3300, 2900, 90], fov: 62, sun: [290, 26] }],
  },
  coast: {
    build() { const r = region('coast', 1024, 1.6, 71); timed(r, 'coast', () => coast(r, { shore: (x, y) => y - 520 - 90 * n2(x / 700, 0.5, 5) - 40 * n2(x / 240, 0.5, 6), retreat: 150, joint: 40, contrast: 0.75, cliff: (x, y) => 62 + 16 * n2(x / 500, y / 500, 8) + 0.03 * y, tide: 0, sand: 1 })); r.beds = stack([{ thick: 6, hard: 1, steep: 1, rgb: [0.20, 0.13, 0.085] }, { thick: 5, hard: 1, steep: 1, rgb: [0.36, 0.245, 0.15] }, { thick: 9, hard: 1, steep: 1, rgb: [0.42, 0.30, 0.19] }, { thick: 3, hard: 1, steep: 1, rgb: [0.26, 0.17, 0.11] }, { thick: 11, hard: 1, steep: 1, rgb: [0.45, 0.33, 0.21] }]); r.bedPeriod = 34; r.dip = [0.02, 0.01]; r.outside = 'edge'; return r; },
    look: () => earthLook({ water: { ext: [0.36, 0.075, 0.07], scat: [0.0012, 0.0055, 0.0062], waves: 2.4, swell: 1.3 }, cover: { dark: { a: [0.09, 0.08, 0.05], b: [0.05, 0.055, 0.03], l: 7, rough: 0.09, stone: 0.4 } } }),
    views: [{ name: 'air', eye: [250, 250, 190], at: [900, 830, 0], fov: 60, sun: [215, 34], wind: 7 }, { name: 'low', eye: [520, 560, 28], at: [1000, 830, 20], fov: 60, sun: [225, 24], wind: 7 }],
  },
  delta: {
    build() { const r = region('delta', 1024, 24, 81), S = 24576; timed(r, 'delta', () => delta(r, { x: S * 0.06, y: S * 0.5, dir: 0, W: 460, D: 12, lobes: 8, reach: 17500, land: (x, y) => S * 0.10 - x + 900 * n2(y / 5000, 0.5, 4), sea: (x) => 3 + 14 * smooth(S * 0.2, S, x), waves: 0, silt: 0.45 })); r.outside = 'edge'; return r; },
    look: () => earthLook({ water: { ext: [0.40, 0.10, 0.085], scat: [0.0015, 0.006, 0.0062], waves: 1 } }),
    views: [{ name: 'orbit', eye: [13500, 8800, 9000], at: [13500, 12300, 0], fov: 70, sun: [140, 48] }, { name: 'air', eye: [9000, 7000, 1500], at: [12500, 12500, 0], fov: 60, sun: [130, 36] }],
  },
  arch: {
    build() { const r = WATER.coast!.build(); r.name = 'arch'; const a = timed(r, 'arch', () => arch(r, 900, 640, 0)); console.log('  arch at', a.x.toFixed(0), a.y.toFixed(0), 'through', a.ax.toFixed(2), a.ay.toFixed(2)); return r; },
    look: () => WATER.coast!.look(null as never), views: [{ name: 'low', eye: [928, 625, 9], at: [977, 703, 24], fov: 60, sun: [240, 34], wind: 6 }],
  },
  terraces: {
    build() { const r = region('terraces', 1024, 5, 171), S = 5120; timed(r, 'river cutting in bursts', () => cutDown(r, { W: 62, D: 3, Cf: 0.018, k: 3.4, steps: 900, bounds: [0, 0], side: 0.62, fall: t => { const u = t / 900 * 6, k = Math.floor(u), f = u - k; return 150 - 21 * (k + smooth(0.0, 0.28, f)); }, high: (x, y) => 185 + 45 * n2(x / 1500, y / 1500, 3) + 14 * n2(x / 420, y / 420, 4) + 0.05 * Math.abs(y - S / 2) }, lazy(r, S / 2, 200, 1100))); dressCut(r, 0.5, 0.55); return r; },
    look: () => earthLook({ water: MILK, cover: { grass: { a: albedo('grass', 1.1), b: albedo('dryGrass', 0.75), l: 130, rough: 0.012 } } }),
    views: [{ name: 'air', eye: [900, 900, 620], at: [2700, 2700, 0], fov: 60, sun: [285, 21] }, { name: 'low', eye: [1700, 1900, 130], at: [3100, 2800, 0], fov: 60, sun: [290, 18] }],
  },
  incised: {
    build() { const r = region('incised', 1024, 3, 181), S = 3072; r.beds = stack(SLICK); r.bedPeriod = 118; timed(r, 'river cutting steadily', () => cutDown(r, { W: 52, D: 4, Cf: 0.02, k: 1.5, steps: 700, bounds: [0, 0], side: 3.2, fall: t => 330 - 290 * smooth(180, 700, t), high: (x, y) => 335 + 9 * n2(x / 600, y / 600, 3) + 5 * n2(x / 170, y / 170, 4) }, migrate(lazy(r, S / 2, 150, 800), { W: 52, D: 4, Cf: 0.02, k: 3, steps: 430, bounds: [0, 0] }, () => { }))); dressCut(r, 0, 0.2); r.cover.grass!.forEach((v, i, a) => { a[i] = v * (0.16 + 0.14 * n2((i % 1024) / 60, i / 1024 / 60, 8)); }); return r; },
    look: () => WATER.canyon!.look(null as never), views: [{ name: 'air', eye: [700, 250, 760], at: [1650, 1500, 0], fov: 62, sun: [270, 38] }, { name: 'rim', eye: [1000, 700, 260], at: [1700, 1600, 0], fov: 66, sun: [255, 42] }],
  },
  travertine: {
    build() { const r = region('travertine', 1024, 0.25, 191), S = 256; timed(r, 'rims and pools', () => travertine(r, (_x, y) => 0.13 * y, 1.5)); r.outside = 'edge'; void S; return r; },
    look: () => earthLook({ water: { ext: [0.75, 0.10, 0.055], scat: [0.004, 0.022, 0.030], waves: 0.15 }, cover: { travertine: { a: [0.66, 0.61, 0.51], b: [0.50, 0.375, 0.235], l: 5, rough: 0.02 } } }),
    views: [{ name: 'air', eye: [105, 60, 32], at: [130, 128, 0], fov: 56, sun: [240, 40] }, { name: 'low', eye: [120, 70, 7], at: [132, 100, 0], fov: 62, sun: [240, 34] }],
  },
  calving: {
    build() { const r = region('calving', 1024, 2, 201); timed(r, 'front and bergs', () => iceFront(r, { front: x => 1250 + 160 * n2(x / 900, 0.5, 3) - 0.00016 * (x - 1024) ** 2, cliff: 52, shelf: false, bergs: 240, brash: 0.75 })); r.outside = 'edge'; r.band = { low: [2048, 700], high: [2048, 420] }; return r; },
    look: () => polar(), views: [{ name: 'air', eye: [500, 420, 190], at: [1050, 1300, 0], fov: 60, sun: [235, 30] }, { name: 'low', eye: [960, 900, 8], at: [1080, 1300, 30], fov: 60, sun: [250, 24] }],
  },
  shelf: {
    build() { const r = region('shelf', 1024, 8, 211); timed(r, 'front and bergs', () => iceFront(r, { front: x => 5200 + 500 * n2(x / 4000, 0.5, 3), cliff: 38, shelf: true, bergs: 90, brash: 0.05 })); r.outside = 'edge'; return r; },
    look: () => polar(), views: [{ name: 'air', eye: [3000, 3900, 170], at: [4700, 5100, 0], fov: 58, sun: [255, 16] }],
  },
  /** Joined by cause: peaks above the snow line feed a glacier; its melt, grey with rock flour, braids down the trough the greater ice cut, and ends in a lake or the sea. */
  joined: {
    build() {
      const n = 1024, dx = 14, S = n * dx, r = region('joined', n, dx, 53), ax = (x: number) => S * 0.5 + 700 * Math.sin(x / S * 5 + 1) + 200 * n2(x / 2600, 0.5, 3), bed = (x: number) => 40 + Math.max(0, x < S * 0.5 ? (S * 0.5 - x) * 0.085 + S * 0.27 * 0.011 : (S * 0.77 - x) * 0.011) - Math.max(0, x - S * 0.77) * 0.02, wide = (x: number) => 330 + 720 * smooth(0.12 * S, 0.8 * S, x);
      timed(r, 'mountains', () => relief(r, { uplift: (x, y) => (175 - 95 * smooth(0.45, 1, x / S)) * (0.35 + 0.65 * smooth(200, 2600, Math.abs(y - ax(x)))) * (1 + 0.35 * n2(x / 2300, y / 2300, 5)), fix: (x, y, d) => Math.abs(y - ax(x)) < Math.max(wide(x) * 0.5, d) ? bed(x) : null, limit: 1.0, steps: [100, 40, 16, 6] }));
      const GL = { ela: 1290, grad: 0.007, cap: 2.6, melt: 10, carve: 170, rounds: 3, now: 560 }, g = timed(r, 'ice and carving', () => glaciers(r, GL));
      timed(r, 'cover', () => skin(r, { grass: cover(r, 'grass'), forest: cover(r, 'forest'), snow: cover(r, 'snow'), debris: cover(r, 'debris'), treeline: 860, snowline: 1750, seed: 3, hold: 1.15 }));
      timed(r, 'surface', () => dress(r, GL, g, null)); let foot = 0; for (let i = 0; i < n * n; i++) if (r.ice[i]! > 35 && Math.abs((((i / n) | 0) + 0.5) * dx - ax((i % n) * dx)) < 40) foot = Math.max(foot, (i % n) * dx); console.log('  ice ends at', foot);
      timed(r, 'river', () => { // the melt river fills the trough with gravel to its own slope
        for (let i = 0; i < n * n; i++) { const x = (i % n) * dx, y = ((i / n) | 0) * dx, d = Math.abs(y - ax(x)), z = bed(x) + 1.5 + 0.022 * Math.max(0, d - 380) + 1.2 * n2(x / 160, y / 160, 9); const arc = foot + 130 - (y - ax(x)) ** 2 / 1500 + 45 * n2(y / 170, x / 900, 14), ridge = (26 + 9 * n2(y / 120, x / 300, 15)) * Math.exp(-(((x - arc) / 62) ** 2)) * smooth(45, 130, Math.abs(y - ax(x) - 60)); if (x > arc - 150 && d < 1500 && r.rock[i]! < z + ridge && r.ice[i]! < 30) { const h = z + ridge - 60 * smooth(arc + 0, arc - 150, x); if (h <= r.rock[i]!) continue; r.soil[i] = h - r.rock[i]!; r.ice[i] = 0; for (const c of ['debris', 'ice', 'snow', 'gravel'] as const) if (r.cover[c]) r.cover[c]![i] = 0; r.cover.grass![i] = 1; r.cover.forest![i] = z > 3 ? smooth(-0.2, 0.5, n2(x / 210, y / 210, 11) + 0.25 + (d - 500) / 900) * smooth(foot + 300, foot + 1500, x) : 0; r.cover.gravel![i] = smooth(foot + 1300, foot + 200, x); if (ridge > 5) r.cover.debris![i] = 0.7 * smooth(5, 14, ridge); } }
        const lake = bed(foot) - 0.4; // the lake stands behind the end moraine at the height of its outlet
       
        braided(r, { axis: ax, width: 780, W: 90, D: 2.4, threads: 4, ages: 8, bed: x => bed(x), milk: 0.09, green: 0.8, from: foot + 130 }); for (let i = 0; i < n * n; i++) { const x = (i % n) * dx, y = ((i / n) | 0) * dx; if (x < foot + 140 && x > foot - 4500 && Math.abs(y - ax(x)) < 1500 && r.water[i]! < -1e5 && r.rock[i]! + r.soil[i]! + r.ice[i]! < lake) { r.water[i] = lake; r.silt[i] = 0.10; r.cover.forest![i] = 0; } } for (let i = 0; i < n * n; i++) if (r.rock[i]! + r.soil[i]! + r.ice[i]! < 0 && r.water[i]! < -1e5) { r.water[i] = 0; r.silt[i] = 0.10 * smooth(-14, 0, r.rock[i]!) + 0.012; r.cover.forest![i] = 0; } spread(r, 2); for (let i = 0; i < n * n; i++) if (r.water[i]! > -1e5 && !r.silt[i]) r.silt[i] = 0.09; });
      return r;
    },
    look: () => alpine(), views: [{ name: 'air', eye: [13000, 5300, 1500], at: [8000, 6900, 0], fov: 62, sun: [200, 32] }, { name: 'valley', eye: [10700, 6050, 260], at: [7500, 6900, 100], fov: 62, sun: [205, 28] }],
  },
  badlands: {
    build() { const r = region('badlands', 1024, 1.6, 221), S = 1638; r.beds = stack([{ thick: 9, hard: 1, steep: 1, rgb: [0.36, 0.30, 0.235] }, { thick: 3, hard: 1, steep: 1, rgb: [0.36, 0.20, 0.155] }, { thick: 7, hard: 1, steep: 1, rgb: [0.41, 0.36, 0.29] }, { thick: 4, hard: 1, steep: 1, rgb: [0.31, 0.175, 0.14] }, { thick: 11, hard: 1, steep: 1, rgb: [0.44, 0.385, 0.30] }, { thick: 3, hard: 1, steep: 1, rgb: [0.26, 0.22, 0.20] }]); r.bedPeriod = 37;
      timed(r, 'gullies', () => relief(r, { uplift: (x, y) => 5.5 * (1 + 0.6 * n2(x / 420, y / 420, 4)), fix: (x, y) => y < 330 + 90 * n2(x / 420, 0.5, 7) + 40 * n2(x / 130, 0.5, 8) ? 6 + 0.01 * (400 - y) * 0 : null, start: () => 8, limit: 0.95, creep: 0, steps: [110, 45, 18, 7], silt: 0.9 })); const g = cover(r, 'grass'), so = cover(r, 'soil'); for (let y = 1; y < r.n - 1; y++) for (let x = 1; x < r.n - 1; x++) { const i = y * r.n + x, s = Math.hypot(r.rock[i + 1]! - r.rock[i - 1]!, r.rock[i + r.n]! - r.rock[i - r.n]!) / 2 / r.dx; so[i] = smooth(0.12, 0.05, s); g[i] = smooth(0.07, 0.02, s) * (0.2 + 0.12 * n2(x / 70, y / 70, 6)); } void S; return r; },
    look: () => earthLook({ face: { bed: 2.6, joint: 3.4, massive: 0.05, relief: 0.22, stain: 0 }, floor: { plate: 0.35, stone: 0.12, cover: 0.2, wash: 26, tuft: 0.02, shrubs: 0.02 }, cover: { soil: { a: [0.38, 0.32, 0.25], b: [0.32, 0.26, 0.20], l: 20, rough: 0.015, f: { stone: 0.1, cover: 0.12, tuft: 0.05, shrubs: 0.05 } }, grass: { ...dry(), f: { tuft: 0.5, shrubs: 0.2, stone: 0.1, cover: 0.08 } } } }),
    views: [{ name: 'air', eye: [500, 60, 170], at: [850, 700, 0], fov: 60, sun: [255, 26] }, { name: 'low', eye: [720, 210, 22], at: [880, 600, 20], fov: 60, sun: [250, 22] }],
  },
  scabland: {
    build() { const r = region('scabland', 1024, 9, 231); r.beds = stack([{ thick: 15, hard: 1, steep: 1, rgb: [0.105, 0.085, 0.07] }, { thick: 4, hard: 1, steep: 1, rgb: [0.165, 0.115, 0.08] }, { thick: 18, hard: 1, steep: 1, rgb: [0.09, 0.077, 0.066] }, { thick: 5, hard: 1, steep: 1, rgb: [0.15, 0.11, 0.08] }]); r.bedPeriod = 42; timed(r, 'flood', () => scabland(r, { depth: 58, step: 34 })); spread(r, 2); return r; },
    look: () => earthLook({ water: PLAINS, cover: { grass: { a: albedo('dryGrass', 0.8), b: albedo('dryGrass', 0.6), l: 160, rough: 0.012 } } }),
    views: [{ name: 'air', eye: [1500, 1900, 900], at: [4300, 4500, 0], fov: 60, sun: [285, 22] }, { name: 'low', eye: [3000, 3200, 170], at: [5200, 4700, 0], fov: 60, sun: [280, 18] }],
  },
  marspolar: {
    build() { const r = region('marspolar', 1024, 6, 241, 3.71, 3.39e6); r.beds = stack([3, 7, 2, 11, 5, 3, 8, 4, 14, 3].map((t, k) => { const f = [0.42, 0.75, 0.3, 0.66, 0.85, 0.36, 0.6, 0.45, 0.8, 0.33][k]!; return { thick: t * 1.6, hard: 1, steep: 1, rgb: [0.62 * f, 0.44 * f, 0.31 * f] as RGB }; })); r.bedPeriod = 96; timed(r, 'layers and jets', () => layered(r, { wind: 0.5, jets: 0.55 })); return r; },
    look: () => earthLook({ barren: true,  cover: { frost: { a: albedo('co2Ice', 0.92), b: albedo('co2Ice', 0.8), l: 120, rough: 0.01 }, dark: { a: [0.14, 0.09, 0.06], b: [0.19, 0.12, 0.08], l: 30, rough: 0.01 } } }),
    views: [{ name: 'air', eye: [2000, 700, 700], at: [3600, 3300, 0], fov: 60, sun: [30, 22], air: 'mars' }, { name: 'jets', eye: [2600, 500, 330], at: [3300, 1500, 0], fov: 60, sun: [60, 24], air: 'mars' }],
  },
  pluto: {
    build() { const r = region('pluto', 1024, 120, 251, 0.62, 1.188e6), S = 122880, shore = (x: number, y: number) => y - S * 0.60 + 9000 * n2(x / 30000, 0.5, 4) + 3500 * n2(x / 9000, y / 9000, 5) - 4000 * Math.max(0, n2(x / 12000, 7.5, 6)); timed(r, 'water-ice mountains', () => relief(r, { uplift: (x, y) => 17 * (1 + 0.5 * n2(x / 16000, y / 16000, 4)), fix: (x, y) => shore(x, y) < 0 ? 0 : null, limit: 0.8, steps: [90, 34, 12, 4] })); timed(r, 'nitrogen cells', () => nitrogen(r, { cell: 26000, shore })); const f = r.cover.frost!; for (let y = 1; y < r.n - 1; y++) for (let x = 1; x < r.n - 1; x++) { const i = y * r.n + x; if (shore(x * 120, y * 120) < 0) continue; const s = Math.hypot(r.rock[i + 1]! - r.rock[i - 1]!, r.rock[i + r.n]! - r.rock[i - r.n]!) / 240; f[i] = Math.max(smooth(0.16, 0.06, s), 0.8 * smooth(1500, 2600, r.rock[i]!) * smooth(0.5, 0.3, s)); } return r; },
    look: () => earthLook({ barren: true,  rock: { a: [0.40, 0.29, 0.21], b: [0.27, 0.17, 0.115], l: 5000, rough: 0.06 }, cover: { frost: { a: [0.78, 0.73, 0.64], b: [0.70, 0.62, 0.50], l: 9000, rough: 0.006 }, dark: { a: [0.42, 0.32, 0.23], b: [0.34, 0.24, 0.17], l: 3000, rough: 0.01 } }, stones: 0.2 }),
    views: [{ name: 'orbit', eye: [52000, 2000, 52000], at: [60000, 66000, 0], fov: 62, sun: [40, 24], air: 'pluto' }, { name: 'low', eye: [50000, 48000, 7000], at: [70000, 84000, 0], fov: 58, sun: [70, 11], air: 'pluto' }],
  },
  frozen: {
    build() { const r = region('frozen', 2048, 0.8, 91), S = 1638; timed(r, 'polygons, lakes, pingos', () => frozen(r, { size: 19, thaw: (x, y) => smooth(-0.5, 0.9, n2(x / 420, y / 420, 5) + (x / S - 0.5)), lakes: 34, pingos: 3, slope: 0.0008, lay: 1.2 })); return r; },
    look: () => earthLook({ water: { ext: [0.6, 0.7, 1.5], scat: [0.004, 0.005, 0.0035], waves: 0.5 }, cover: { grass: { a: albedo('dryGrass', 0.62), b: albedo('grass', 0.95), l: 30, rough: 0.05 }, reed: { a: albedo('grass', 1.0), b: albedo('dryGrass', 0.5), l: 8, rough: 0.07 } } }),
    views: [{ name: 'air', eye: [500, 120, 230], at: [840, 700, 0], fov: 60, sun: [300, 24] }, { name: 'map', eye: [820, 640, 700], at: [820, 820, 0], fov: 62, sun: [300, 28] }, { name: 'ground', on: 'grass', eye: [700, 500, 3.5], at: [900, 900, 0], fov: 62, sun: [290, 20] }],
  },
  atoll: {
    build() { const r = region('atoll', 1024, 9, 101), S = 9216; timed(r, 'reef', () => atoll(r, { x: S / 2, y: S / 2, rim: a => 3050 * (1 + 0.16 * Math.cos(2 * a + 0.6) + 0.07 * n2(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 4)), sunk: 900, wind: 0.6, lagoon: 26 })); r.outside = 'edge'; return r; }, look: () => tropic(),
    views: [{ name: 'air', eye: [4600, -400, 2700], at: [4600, 3900, 0], fov: 64, sun: [130, 52] }, { name: 'low', eye: [7700, 3000, 160], at: [7100, 5400, 0], fov: 66, sun: [240, 40] }],
  },
  barrier: {
    build() { const r = region('barrier', 1024, 9, 103), S = 9216; const hill = timed(r, 'old volcano worn by rivers', () => { const d = (x: number, y: number) => Math.hypot(x - S / 2, y - S / 2) * (1 + 0.14 * n2(x / 2600, y / 2600, 7)); relief(r, { uplift: (x, y) => 105 * smooth(3300, 500, d(x, y)) * (1 + 0.35 * n2(x / 1500, y / 1500, 8)) + 14, start: (x, y) => 900 * smooth(3300, 0, d(x, y)), fix: (x, y) => d(x, y) > 3300 ? 0 : null, limit: 1.1, steps: [100, 40, 16, 6] }); return r.rock.slice(); }); timed(r, 'reef', () => atoll(r, { x: S / 2, y: S / 2, rim: a => 3350 * (1 + 0.10 * Math.cos(2 * a + 2) + 0.07 * n2(Math.cos(a) * 1.6, Math.sin(a) * 1.6, 9)), island: hill, sunk: 250, wind: 2.2, lagoon: 30 })); r.outside = 'edge'; return r; }, look: () => tropic(),
    views: [{ name: 'air', eye: [2600, -300, 1700], at: [4700, 4300, 0], fov: 60, sun: [120, 46] }],
  },
  fan: {
    build() { const r = region('fan', 1024, 12, 111), S = 12288, front = (y: number) => S * 0.42 + 420 * n2(y / 3300, 0.5, 5), plain = (x: number, y: number) => 60 - 0.004 * (x - S * 0.4) + 1.5 * n2(x / 900, y / 900, 6); timed(r, 'mountains', () => relief(r, { uplift: (x, y) => 125 * (1 + 0.3 * n2(x / 2500, y / 2500, 4)), fix: (x, y) => x > front(y) ? plain(x, y) : null, start: () => 60, limit: 0.85, run: 0.6, steps: [100, 40, 16, 6] })); timed(r, 'fans', () => fans(r, { front, plain, least: 0.22 })); const d = cover(r, 'debris'); skin(r, { debris: d, treeline: -900, snowline: 9000, seed: 4 }); return r; },
    look: () => earthLook({ rock: { a: [0.21, 0.155, 0.115], b: [0.13, 0.10, 0.082], l: 90, rough: 0.12 }, cover: { gravel: { a: [0.25, 0.20, 0.155], b: [0.20, 0.155, 0.12], l: 40, rough: 0.03, stone: 0.25 }, dark: { a: [0.105, 0.075, 0.058], b: [0.13, 0.095, 0.072], l: 30, rough: 0.02, stone: 0.12 }, sand: { a: [0.40, 0.34, 0.265], b: [0.33, 0.27, 0.205], l: 30, rough: 0.01 } } }),
    views: [{ name: 'air', eye: [10800, 2200, 2100], at: [5600, 6200, 0], fov: 60, sun: [200, 30] }, { name: 'low', eye: [9300, 4200, 260], at: [4800, 6000, 200], fov: 58, sun: [200, 24] }],
  },
  lagoon: {
    build() { const r = region('lagoon', 1024, 6, 121); timed(r, 'coast and creeks', () => lowCoast(r, { shore: x => 4100 + 200 * n2(x / 3000, 0.5, 2), barrier: 2050, wide: 260, gap: 3300, tide: 0, drift: 1 })); return r; },
    look: () => earthLook({ water: { ext: [0.42, 0.11, 0.10], scat: [0.0018, 0.0068, 0.0066], waves: 1.4, swell: 0.7 }, cover: { sand: { a: [0.46, 0.39, 0.29], b: [0.39, 0.32, 0.23], l: 40, rough: 0.012 }, reed: { a: albedo('grass', 1.05), b: albedo('dryGrass', 0.55), l: 90, rough: 0.05 } } }),
    views: [{ name: 'air', eye: [2200, 200, 1050], at: [3300, 2900, 0], fov: 62, sun: [215, 40] }, { name: 'marsh', eye: [2700, 2750, 330], at: [3300, 3700, 0], fov: 60, sun: [250, 30] }],
  },
  falls: {
    build() { const r = region('falls', 1024, 1.2, 131), S = 1229; r.beds = stack([{ thick: 8, hard: 1, steep: 1, rgb: [0.12, 0.10, 0.088] }, { thick: 5, hard: 1, steep: 1, rgb: [0.17, 0.14, 0.115] }, { thick: 12, hard: 1, steep: 1, rgb: [0.10, 0.088, 0.08] }]); r.bedPeriod = 25; timed(r, 'fall', () => { const p = resample(lazy(r, S * 0.5, 60, 700), 6); falls(r, { river: p, W: 150, lip: Math.round((0.35 * S + S * 0.42) / 6), H: 52, top: 120, pool: 16, gorge: 1.12 }); }); r.outside = 'edge'; return r; },
    look: () => earthLook({ water: { ext: [0.42, 0.10, 0.10], scat: [0.0014, 0.006, 0.0058], waves: 1.6 }, cover: { dark: { a: [0.05, 0.055, 0.03], b: [0.07, 0.07, 0.04], l: 5, rough: 0.05 }, forest: { a: albedo('forest', 1.1), b: albedo('grass', 0.7), l: 40, rough: 0.05, tree: [6, 12] } } }),
    views: [{ name: 'air', eye: [690, 612, 62], at: [530, 612, -10], fov: 66, sun: [150, 46] }, { name: 'low', eye: [690, 612, 5], at: [500, 612, 34], fov: 74, sun: [130, 52] }],
  },
  till: {
    build() { const r = region('till', 1024, 6, 141); timed(r, 'drumlins', () => till(r, { flow: 0.35, esker: true, kettles: 1, end: 0 })); return r; },
    look: () => earthLook({ water: PLAINS, cover: { grass: { a: albedo('grass', 1.15), b: albedo('dryGrass', 0.6), l: 120, rough: 0.012 }, forest: { a: albedo('forest', 1.1), b: albedo('grass', 0.62), l: 60, rough: 0.05, tree: [6.5, 12] } } }),
    views: [{ name: 'air', eye: [900, 900, 620], at: [3000, 2900, 0], fov: 60, sun: [300, 17] }, { name: 'low', eye: [1500, 2500, 110], at: [3600, 3000, 0], fov: 58, sun: [320, 15] }],
  },
  titan: {
    build() { const r = region('titan', 1024, 24, 151, 1.352, 2.575e6), S = 24576; timed(r, 'valleys', () => relief(r, { uplift: (x, y) => 16 * (1 + 0.5 * n2(x / 5200, y / 5200, 4)), start: () => 0, fix: (x, y) => y < S * 0.32 + 2200 * n2(x / 5200, 0.5, 6) ? 0 : null, limit: 0.45, creep: 0, steps: [100, 40, 16, 6] })); timed(r, 'rise of the sea', () => { const d = distance(i => r.rock[i]! <= 0.5, r.n, r.dx), dark = cover(r, 'dark'), snd = cover(r, 'sand'); for (let i = 0; i < r.rock.length; i++) { const h = r.rock[i]!; r.water[i] = 48; if (h <= 0.5) r.rock[i] = -40; const W = Math.sqrt(r.A[i]!) * 0.006; if (h > 48 && W > 10) { dark[i] = clamp(W / 40, 0.3, 1); } snd[i] = 0.9 * smooth(85, 50, h); } void d; }); return r; },
    look: () => earthLook({ barren: true,  rock: { a: [0.30, 0.20, 0.10], b: [0.20, 0.13, 0.065], l: 600, rough: 0.08 }, water: { ext: [0.35, 0.45, 0.9], scat: [0.0004, 0.0003, 0.0001], ior: 1.28, waves: 0.12, silt: [0.1, 0.06, 0.03] }, cover: { dark: { a: [0.07, 0.042, 0.02], b: [0.05, 0.03, 0.016], l: 200, rough: 0.01 }, sand: { a: [0.12, 0.072, 0.034], b: [0.09, 0.055, 0.027], l: 300, rough: 0.01 } }, stones: 0.4 }),
    views: [{ name: 'air', eye: [9000, 1500, 3800], at: [12500, 12000, 0], fov: 62, sun: [240, 40], air: 'titan', wb: 0, wind: 0.4 }, { name: 'low', eye: [9000, 6200, 420], at: [13500, 11000, 0], fov: 60, sun: [240, 30], air: 'titan', wb: 0, wind: 0.4 }],
  },
  marspits: {
    build() { const r = region('marspits', 1024, 1.5, 161, 3.71, 3.39e6), S = 1536; timed(r, 'pits', () => { karst(r, { spacing: 125, plateau: 9, table: 0.6, deepen: 6, widen: 10, steep: 5, age: (x, y) => 3.4 + 4.2 * smooth(0.2 * S, 0.9 * S, y + 200 * n2(x / 500, 0.5, 3)) }); const f = cover(r, 'forest'), g = cover(r, 'grass'), fr = cover(r, 'frost'), dk = cover(r, 'dark'); f.fill(0); g.fill(0); fr.fill(1); for (let y = 1; y < r.n - 1; y++) for (let x = 1; x < r.n - 1; x++) { const i = y * r.n + x, s = Math.hypot(r.rock[i + 1]! - r.rock[i - 1]!, r.rock[i + r.n]! - r.rock[i - r.n]!) / 2 / r.dx; fr[i] = 1; dk[i] = 0.75 * smooth(0.35, 0.9, s) + 0.28 * smooth(1.6, 0.8, r.rock[i]!); } }); return r; },
    look: () => earthLook({ barren: true,  rock: { a: albedo('ash'), b: albedo('marsDust'), l: 20, rough: 0.05 }, cover: { frost: { a: albedo('co2Ice', 1.0), b: albedo('co2Ice', 0.9), l: 70, rough: 0.012 }, dark: { a: [0.42, 0.29, 0.20], b: [0.34, 0.22, 0.145], l: 16, rough: 0.02 } } }),
    views: [{ name: 'air', eye: [500, -60, 520], at: [760, 700, 0], fov: 62, sun: [290, 20], air: 'mars' }, { name: 'ground', on: 'frost', eye: [700, 760, 2], at: [900, 1200, 0], fov: 64, sun: [290, 16], air: 'mars' }],
  },
  canyon: {
    build() {
      const r = region('canyon', 1024, 14, 31), S = 14336; timed(r, 'canyon', () => { const p = migrate(lazy(r, S * 0.5, 700, 5200), { W: 330, D: 30, Cf: 0.03, k: 26, steps: 60, bounds: [0, 0] }, () => { }); canyon(r, { layers: GRAND, base: 380, plateau: 1845, river: p, W: 95, drop: 60, floor: 520, dry: 0.12, dt: 0.07, steps: [60, 40, 24, 14] }); }); return r;
    },
    look: () => earthLook({ water: { ext: [0.5, 0.4, 0.7], scat: [0.004, 0.009, 0.006] }, cover: { grass: dry(), debris: { a: [0.24, 0.155, 0.10], b: [0.17, 0.12, 0.085], l: 30, rough: 0.06, stone: 0.8 }, soil: { a: [0.33, 0.23, 0.145], b: [0.26, 0.17, 0.11], l: 25, rough: 0.03 } } }),
    views: [{ name: 'air', eye: [2200, 2400, 2100], at: [6800, 7600, 0], fov: 58, sun: [285, 24] }, { name: 'rim', brink: true, eye: [4300, 2800, 6], at: [7400, 8600, -200], fov: 68, sun: [262, 22] }, { name: 'river', on: 'sand', eye: [5200, 6700, 2.5], at: [3000, 7100, 350], fov: 74, sun: [200, 50] }],
  },
};
const level = (r: Region, p: number) => Float32Array.from(r.rock).sort()[Math.floor(p * r.rock.length)]!;
const ICE = { ela: 0, grad: 0.007, cap: 2.2, melt: 9, carve: 300, rounds: 4, now: 110 };
const alps = (name: string, seed: number) => { const n = 1024, dx = 12, S = n * dx, r = region(name, n, dx, seed), ax = (x: number) => S * 0.42 + 900 * Math.sin(x / S * 4.1) + 300 * n2(x / 2500, 0.5, seed); timed(r, 'mountains', () => relief(r, { uplift: (x, y) => (115 * smooth(0, 2600, Math.abs(y - ax(x))) * smooth(-0.1, 0.5, 1 - x / S) + 25) * (1 + 0.45 * n2(x / 2300, y / 2300, seed + 1)), fix: (x, y, d) => x > S - 2 * d && Math.abs(y - ax(S)) < 250 ? 900 : null, start: x => 900 + (S - x) * 0.05, limit: 1.05, steps: [110, 40, 16, 5] })); return r; };
const GNEISS = { a: [0.17, 0.155, 0.14] as RGB, b: [0.105, 0.098, 0.092] as RGB, l: 55, rough: 0.12 };
const iced = (name: string, now: number, green = 0) => { const r = alps(name, 47), GL = { ...ICE, now, ela: level(r, 0.52) }, g = timed(r, 'ice and carving', () => glaciers(r, GL)), old = timed(r, 'greatest ice', () => ice(r, GL, GL.ela).H); timed(r, 'cover', () => skin(r, { grass: cover(r, 'grass'), forest: cover(r, 'forest'), snow: cover(r, 'snow'), debris: cover(r, 'debris'), treeline: GL.ela - 420 + (green || now * 0.5), snowline: GL.ela + 230 + (green || now), seed: 3, ...(green ? { hold: 1.35 } : {}) })); timed(r, 'surface', () => { dress(r, GL, g, old); lakes(r, 4e3, 0.05); }); return r; };
const alpine = () => earthLook({ water: MILK, rock: GNEISS, cover: { forest: { a: albedo('forest'), b: albedo('forest', 1.4), l: 60, rough: 0.05, tree: [5.5, 15] } } });
/** A plain river laid in a ready channel line across flat ground. floor: share of flat ground, set to 1 along the river. */
function riverIn(r: Region, p: Path, W: number, D: number, floor: Float32Array): void {
  const N = r.n * r.n, best = new Float32Array(N), st = new Int32Array(N).fill(-1), sand = cover(r, 'sand'), reed = cover(r, 'reed'); along(r, p, W * 2.6, (i, off, s) => { const u = Math.abs(off) / (W / 2), w = 1 + 0.25 * n2(s * 0.08, 0.5, 3), v = u / w, near = smooth(3.4, 1.6, v), x = (i % r.n) * r.dx, y = ((i / r.n) | 0) * r.dx; r.rock[i] = mix(r.rock[i]!, 2.4 + 0.5 * n2(x / 60, y / 60, 4), near); if (r.cover.forest) r.cover.forest[i] = r.cover.forest[i]! * (1 - near) + 0.0; if (r.cover.grass) r.cover.grass[i] = Math.max(r.cover.grass[i]!, near); floor[i] = Math.max(floor[i]!, near); if (v < 1.2) { r.rock[i] = Math.min(r.rock[i]!, -D * (1 - v * v) + (v > 0.9 ? (v - 0.9) * 8 : 0)); if (v > 0.93) reed[i] = 0.7; sand[i] = v < 0.98 ? 0.8 : 0; const k = Math.min(p.n - 2, s | 0), ax = p.x[k + 1]! - p.x[k]!, ay = p.y[k + 1]! - p.y[k]!, l = Math.hypot(ax, ay) || 1; r.vx[i] = ax / l * 0.6; r.vy[i] = ay / l * 0.6; r.silt[i] = 0.02; } if (r.rock[i]! < 0.8) r.water[i] = 0; }, best, st, 0); spread(r, 3);
}
/** Red sandstone in thick beds with thin shales, like canyon country round the Colorado and San Juan. Colours by eye, thicknesses OURS. */
const SLICK = [{ thick: 34, hard: 6, steep: 4, rgb: [0.36, 0.20, 0.125] as RGB }, { thick: 5, hard: 1, steep: 1, rgb: [0.24, 0.115, 0.075] as RGB }, { thick: 26, hard: 6, steep: 4, rgb: [0.40, 0.235, 0.15] as RGB }, { thick: 8, hard: 1, steep: 1, rgb: [0.27, 0.13, 0.085] as RGB }, { thick: 45, hard: 6, steep: 4, rgb: [0.38, 0.21, 0.13] as RGB }];
const polar = () => earthLook({ water: { ext: [0.40, 0.075, 0.055], scat: [0.0008, 0.0036, 0.0046], waves: 0.7 }, cover: { ice: { a: albedo('oldIce', 0.68), b: albedo('blueIce', 0.86), l: 26, rough: 0.05 } } });
/** Clear warm sea over coral sand. */
const tropic = () => earthLook({ water: { ext: [0.36, 0.055, 0.024], scat: [0.0004, 0.0022, 0.0045], waves: 1.6, swell: 0.7 }, cover: { sand: { a: [0.62, 0.57, 0.46], b: [0.56, 0.50, 0.39], l: 60, rough: 0.012 }, dark: { a: [0.13, 0.115, 0.062], b: [0.19, 0.155, 0.085], l: 12, rough: 0.08, stone: 0.5 }, forest: { a: albedo('grass', 0.85), b: albedo('forest', 1.3), l: 50, rough: 0.05, tree: [6, 11] } } });
const dry = () => ({ a: albedo('dryGrass', 0.62), b: albedo('soil', 1.05), l: 14, rough: 0.05 });
/** Rivers from glaciers: rock flour makes the water pale and blue-green. */
const MILK = { ext: [0.40, 0.09, 0.075] as RGB, scat: [0.006, 0.012, 0.0125] as RGB, silt: [0.30, 0.36, 0.34] as RGB, siltExt: 14, waves: 1 };
interface Skin { grass?: Float32Array; forest?: Float32Array; debris?: Float32Array; snow?: Float32Array; hold?: number; treeline: number; snowline: number; seed: number }
/** Plain mountain cover by height, slope and gathered water. Plants belong to planet-plants; this is only enough to read the land. */
export function skin(r: Region, q: Skin): void {
  const { n, dx } = r; for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x, h = r.rock[i]!, sx = (r.rock[i + 1]! - r.rock[i - 1]!) / 2 / dx, sy = (r.rock[i + n]! - r.rock[i - n]!) / 2 / dx, s = Math.hypot(sx, sy), X = x * dx, Y = y * dx, k = f2(X, Y, 500, 0.5, 0.5, 30, q.seed), lap = (r.rock[i + 1]! + r.rock[i - 1]! + r.rock[i + n]! + r.rock[i - n]! - 4 * h) / dx;
    if (q.grass) q.grass[i] = smooth(0.95, 0.62, s + 0.06 * k) * smooth(q.treeline + 650, q.treeline + 250, h + 90 * k); if (q.forest) q.forest[i] = smooth(q.hold ?? 0.9, (q.hold ?? 0.9) - 0.2, s) * smooth(q.treeline + 60, q.treeline - 60, h + 130 * k + 60 * (lap < 0 ? 1 : -1)); if (q.debris) q.debris[i] = smooth(0.5, 0.62, s) * smooth(0.85, 0.72, s) * smooth(-0.02, 0.04, lap); if (q.snow) q.snow[i] = smooth(q.snowline - 60, q.snowline + 140, h + 100 * k - 260 * sy * 0.5 + 300 * clamp(lap, -0.3, 0.3)) * smooth(1.15, 0.85, s); }
}
void mix;