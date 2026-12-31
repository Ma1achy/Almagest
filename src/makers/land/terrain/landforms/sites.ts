import { type Kind } from '../../surfaces/worlds.ts';
import type { Material } from '../../surfaces/materials.ts';
import { type Cam, type Ground } from './scene.ts';
import { Cliffs } from './erosion/scarps.ts';
import { SaltPan, Yardangs } from './erosion/wear.ts';
import { IceGround } from './ice.ts';
import { Slide } from './erosion/slide.ts';
import { Crust } from './crust.ts';
import { Fins, Hoodoos } from './erosion/towers.ts';
import { ColdGround } from './cold.ts';
import { SandedCliffs } from './joined.ts';
import { SandSea } from './erosion/dunes.ts';
import { madeOf, type Solved } from './store.ts';
export interface Site { world: Kind; ground: (coarse?: boolean) => Ground; cam: Cam | ((g: Ground) => Cam); note: string; exposure?: number; pct?: number }
const memo = new Map<string, { made: Ground; fields: Solved[] }>(), slow = new Set<Site['ground']>(), solvedIn = new WeakMap<Ground, readonly Solved[]>();
const once = (k: string, f: () => Ground) => () => {
  let g = memo.get(k);
  if (!g) { memo.set(k, g = madeOf(f)); solvedIn.set(g.made, g.fields); }
  return g.made;
};
/** Ground whose law runs over time for seconds to minutes; its coarse form is there at once. */
const solved = (k: string, f: (coarse: boolean) => Ground) => {
  const fine = once(k, () => f(false)), first = once(k + ' coarse', () => f(true)), ground = (coarse = false) => coarse ? first() : fine();
  slow.add(ground);
  return ground;
};
export const isSlow = (id: string) => slow.has(SITES[id]!.ground);
export const fieldsOf = (id: string): readonly Solved[] => solvedIn.get(SITES[id]!.ground()) ?? [];
const gold: { sand: [Material, number][]; floor: [Material, number][] } = {
  sand: [['sand', 1], ['redRock', 0.22]],
  floor: [['gravel', 1], ['soil', 0.45]],
};
const namib: { sand: [Material, number][]; floor: [Material, number][] } = {
  sand: [['sand', 1], ['redRock', 0.55]],
  floor: [['limestone', 1], ['soil', 0.35]],
};
const trans = solved('trans', coarse => new SandSea({ coarse, regime: 'transverse', ...gold })), barchan = solved('barchan', coarse => new SandSea({ coarse, regime: 'barchan', ...gold })), linear = solved('linear', coarse => new SandSea({ coarse, regime: 'linear', size: 2, ...namib })), star = solved('star', coarse => new SandSea({ coarse, regime: 'star', size: 3, ...namib }));
const mars = solved('mars', coarse => new SandSea({ coarse, regime: 'barchan', size: 1.6, turn: 25, sand: [['marsSand', 1], ['marsDust', 0.08]], floor: [['marsRock', 1], ['marsDust', 0.7]], ripple: 2.6, soil: true, seed: 9 }));
export function facing(g: Ground, w: { x: number; y: number; r: number }, from: number, back: number, up: number, o: { fov: number; sunAz: number; sunEl: number; el?: number; aim?: number }): Cam {
  let b = -1e9, X = w.x, Y = w.y; const s = w.r / 60; for (let y = w.y - w.r; y <= w.y + w.r; y += s) for (let x = w.x - w.r; x <= w.x + w.r; x += s) { const h = g.height(x, y, 2 * s); if (h > b) { b = h; X = x; Y = y; } }
  const a = from * Math.PI / 180, x = X + back * Math.sin(a), y = Y + back * Math.cos(a), h = g.height(x, y, 0.3); return { x, y, up, az: from + 180 + (o.aim ?? 0), el: o.el ?? Math.atan2(b * 0.6 - h - up, back) * 180 / Math.PI, fov: o.fov, sunAz: o.sunAz, sunEl: o.sunEl };
}
const para = solved('para', coarse => new SandSea({ coarse, regime: 'parabolic', ...gold, floor: [['soil', 1]], green: [['dryGrass', 1], ['forest', 0.35]] }));
const canyon = solved('canyon', coarse => new Cliffs({ coarse, seed: 21, age: 20, relief: 620, column: 3, area: 2.4e6, dx: 10 })), mesas = solved('mesas', coarse => new Cliffs({ coarse, seed: 21, age: 330, relief: 300, column: 5, area: 5e5, dx: 8 })), buttes = solved('buttes', coarse => new Cliffs({ coarse, seed: 21, age: 560, relief: 260, column: 10, area: 5e5, dx: 8, plant: 0.35 }));
const yard = once('yard', () => new Yardangs({ H: 45, W: 150, seed: 4, age: 0.35 })), salt = once('salt', () => new SaltPan({ seed: 6 })), chaos = solved('chaos', coarse => new IceGround({ coarse, seed: 12, chaos: 1 })), slideE = solved('slideE', coarse => new Slide({ coarse, seed: 8, n: 384, dx: 8, H: 420, g: 9.81, mu: 0.2, world: 'earth' })), slideM = solved('slideM', coarse => new Slide({ coarse, seed: 15, n: 384, dx: 120, H: 6000, g: 3.71, mu: 0.12, world: 'mars' }));
const riftG = solved('rift', coarse => new Crust({ coarse, kind: 'rift', seed: 5, time: 14, column: 10 })), foldG = solved('folds', coarse => new Crust({ coarse, kind: 'folds', seed: 9, time: 60, column: 5 }));
const hood = once('hood', () => new Hoodoos(3)), fins = once('fins', () => new Fins(14));
const cold = (k: 'blades' | 'grooves' | 'cantaloupe' | 'hollows', s: number) => once(k, () => new ColdGround(k, s));
const TITAN = { top: 250e3, ray: 2.2e-6, hr: 21e3, mie: 1.3e-5, hm: 55e3, mieSlope: 1.2, ssa: (um: number) => Math.min(0.97, 0.55 + 1.6 * (um - 0.4)), g: 0.6, ozone: 0, ground: 0.1 };
const titan = solved('titan', coarse => { const g = new SandSea({ coarse, regime: 'linear', size: 4, turn: 0, sand: [['soil', 1], ['basalt', 0.5]], floor: [['shale', 1], ['oldIce', 0.22]], seed: 31 }); g.air = TITAN; return g; });
const joined = solved('joined', coarse => new SandedCliffs({ coarse, seed: 21, age: 520, relief: 260, column: 10, area: 5e5, dx: 8, plant: 0.12, x: 1900, y: 1800, winds: [{ to: 0.35, share: 0.65 }, { to: -0.6, share: 0.35 }], mean: 5, turns: 1500 }));
export const SITES: Record<string, Site> = {
  'joined-desert-ground': { world: 'earth', ground: joined, cam: { x: 3050, y: 3180, up: 2, az: 300, el: 4, fov: 60, sunAz: 215, sunEl: 20 }, note: '' },
  'joined-desert': { world: 'earth', ground: joined, cam: { x: 3950, y: 2050, up: 210, az: 312, el: -9, fov: 54, sunAz: 235, sunEl: 20 }, note: '' },
  'ice-blades': { world: 'ice', ground: cold('blades', 4), cam: { x: 0, y: 0, up: 3800, az: 40, el: -23, fov: 50, sunAz: 285, sunEl: 20 }, note: '' },
  'ice-grooves': { world: 'ice', ground: cold('grooves', 6), cam: { x: -9000, y: -16000, up: 9500, az: 20, el: -28, fov: 50, sunAz: 292, sunEl: 17 }, note: '' },
  'ice-cantaloupe': { world: 'ice', ground: cold('cantaloupe', 8), cam: { x: -20000, y: -60000, up: 60000, az: 18, el: -40, fov: 52, sunAz: 290, sunEl: 9 }, note: '' },
  'hollows': { world: 'moon', ground: cold('hollows', 11), cam: { x: 0, y: 0, up: 1700, az: 30, el: -30, fov: 52, sunAz: 300, sunEl: 28 }, note: '' },
  'dunes-titan': { world: 'earth', ground: titan, cam: { x: 300, y: 200, up: 900, az: 72, el: -13, fov: 52, sunAz: 165, sunEl: 32 }, note: '' },
  'hoodoos': { world: 'earth', ground: hood, cam: { x: 60, y: 165, up: 30, az: 20, el: 3, fov: 55, sunAz: 142, sunEl: 34 }, note: '' },
  'arch': { world: 'earth', ground: fins, cam: { x: -20, y: -58, up: 1.7, az: 20, el: 8, fov: 58, sunAz: 232, sunEl: 22 }, note: '' },
  'rift-air': { world: 'earth', ground: riftG, cam: { x: 20500, y: 7000, up: 2300, az: -42, el: -10, fov: 55, sunAz: 100, sunEl: 21 }, note: '' },
  'folds-air': { world: 'earth', ground: foldG, cam: { x: 19000, y: 4500, up: 5200, az: 14, el: -23, fov: 50, sunAz: 282, sunEl: 19 }, note: '' },
  'yardangs-air': { world: 'earth', ground: yard, cam: { x: 1500, y: 900, up: 210, az: 52, el: -13, fov: 50, sunAz: 330, sunEl: 21 }, note: '' },
  'yardangs-ground': { world: 'earth', ground: yard, cam: g => facing(g, { x: 1500, y: 900, r: 500 }, 200, 300, 3, { fov: 58, sunAz: 250, sunEl: 27, el: 3 }), note: '' },
  'salt-ground': { world: 'earth', ground: salt, cam: { x: 200, y: 100, up: 1.6, az: 8, el: -9, fov: 58, sunAz: 292, sunEl: 11 }, note: '' },
  'salt-air': { world: 'earth', ground: salt, cam: { x: 200, y: 1100, up: 420, az: 25, el: -10, fov: 52, sunAz: 292, sunEl: 20 }, note: '' },
  'ice-chaos': { world: 'ice', ground: chaos, cam: { x: 5200, y: 2500, up: 5200, az: 28, el: -27, fov: 50, sunAz: 300, sunEl: 19 }, note: '' },
  'ice-chaos-low': { world: 'ice', ground: chaos, cam: { x: 9000, y: 8500, up: 380, az: 35, el: -7, fov: 55, sunAz: 310, sunEl: 14 }, note: '' },
  'slide-earth': { world: 'earth', ground: slideE, cam: { x: 1050, y: 350, up: 430, az: 14, el: -13, fov: 55, sunAz: 245, sunEl: 34 }, note: '' },
  'slide-mars': { world: 'mars', ground: slideM, cam: { x: 14000, y: 2500, up: 12500, az: 16, el: -24, fov: 55, sunAz: 262, sunEl: 27 }, note: '' },
  'cliffs-canyon': { world: 'earth', ground: canyon, cam: g => { const r = (g as Cliffs).rim(3400, 3000); return { x: r.x, y: r.y, up: 14, az: r.az + 48, el: -11, fov: 62, sunAz: r.az - 50, sunEl: 30 }; }, note: '' },
  'cliffs-mesas': { world: 'earth', ground: mesas, cam: g => facing(g, { x: 3000, y: 3000, r: 1500 }, 150, 2300, 330, { fov: 48, sunAz: 95, sunEl: 26, el: -7 }), note: '' },
  'cliffs-buttes': { world: 'earth', ground: buttes, cam: g => facing(g, { x: 3000, y: 3000, r: 2500 }, 215, 1300, 25, { fov: 50, sunAz: 130, sunEl: 22, el: 4 }), note: '' },
  'dunes-transverse-air': { world: 'earth', ground: trans, cam: { x: 1500, y: 300, up: 120, az: 318, el: -11, fov: 50, sunAz: 238, sunEl: 17 }, note: '' },
  'dunes-barchan-one': { world: 'earth', ground: barchan, cam: g => facing(g, { x: 600, y: 600, r: 400 }, 65, 230, 38, { fov: 50, sunAz: 140, sunEl: 24 }), note: '' },
  'dunes-star-ground': { world: 'earth', ground: star, cam: g => facing(g, { x: 2500, y: 2500, r: 1500 }, 215, 620, 1.8, { fov: 58, sunAz: 120, sunEl: 17, el: 6 }), note: '' },
  'dunes-parabolic-air': { world: 'earth', ground: para, cam: g => facing(g, { x: 1000, y: 1000, r: 600 }, 235, 560, 210, { fov: 52, sunAz: 330, sunEl: 26 }), note: '' },
  'dunes-mars': { world: 'mars', ground: mars, cam: g => facing(g, { x: 900, y: 900, r: 600 }, 60, 300, 30, { fov: 55, sunAz: 330, sunEl: 22 }), note: '' },
  'dunes-transverse-ground': { world: 'earth', ground: trans, cam: { x: 420, y: 300, up: 1.7, az: 20, el: -3, fov: 55, sunAz: 285, sunEl: 17 }, note: '' },
  'dunes-barchan-air': { world: 'earth', ground: barchan, cam: g => facing(g, { x: 600, y: 600, r: 400 }, 110, 520, 230, { fov: 50, sunAz: 330, sunEl: 22 }), note: '' },
  'dunes-linear-air': { world: 'earth', ground: linear, cam: { x: 300, y: 200, up: 500, az: 70, el: -14, fov: 50, sunAz: 170, sunEl: 20 }, note: '' },
  'dunes-star-air': { world: 'earth', ground: star, cam: { x: 300, y: 200, up: 500, az: 30, el: -10, fov: 45, sunAz: 110, sunEl: 17 }, note: '' },
};
