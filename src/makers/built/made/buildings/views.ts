// source: cloud/buildings 18d744f11 buildings/views.ts
import { type Scene, type Vector3, Mesh, Rand, UNIT, mix, noise, smooth, along } from '../living-ground/kit.ts';
import { type Kind, makeKinds, raise, yard } from '../architecture/buildings/kinds.ts';
import { BUILDING } from '../architecture/buildings/practice';
import { Hands, wall } from '../architecture/buildings/solid.ts';
import { type Scenery, type Site, paved } from './scene.ts';
import { fate } from '../architecture/buildings/house/age.ts';
import { overgrow } from './growth.ts';
import { type Placed as Afloat, launch, water, type World } from './boat/afloat.ts';
import { sea } from './boat/float.ts';
import '../../../life/flora/forest/more-places';
import '../../../life/flora/forest/more';
import { leaf, SPECIES } from './green.ts';
export const track = (f: (y: number) => number, w: number) => (x: number, y: number): number => smooth(w, w * 0.5, Math.abs(x - f(y)) + 0.25 * noise(x * 0.9, y * 0.9, 1, 7));
const SHIRE = { T: 10, swing: 14, wet: 0.55, soil: 0.95, age: 140, graze: 0.5, wind: 3, to: 60 };
const MEADOW = ['sward', 'fescue', 'meadow', 'lawn', 'daisy', 'buttercup', 'clover', 'plantain', 'yarrow', 'parsley', 'cranesbill'];
const TREES = {
  kinds: [{ name: 'oak', share: 0.5 }, { name: 'ash', share: 0.25 }, { name: 'linden', share: 0.25 }],
  bushes: [{ name: 'hawthorn', share: 0.5 }, { name: 'hazel', share: 0.3 }, { name: 'elder', share: 0.2 }],
  young: 160, brush: 320,
};
const KINDS = makeKinds(BUILDING);
const ruinOf = (K: Kind, years: number, wet = 0.8, robbed = 0.3) => ({
  fate: fate(years, { ...K.main, wet, robbed, seed: K.seed, ageing: BUILDING.ageing }),
});
export const afloat = (
  sc: Scene, eye: Vector3, px: (p: Vector3) => number, look: Vector3,
  o: {
    level?: number; wind: number; to: number; fetch: number; seed: number; swell?: [number, number, number][];
    tide?: [number, number]; t?: number; fleet: Afloat[]; r1?: number; half?: number; r0?: number;
    bed?: (x: number, y: number) => number; body?: Vector3; rings?: number;
  },
): void => {
  const a = o.to * Math.PI / 180;
  const W: World = {
    sea: sea({ wind: o.wind, fetch: o.fetch, to: o.to, seed: o.seed, swell: o.swell }),
    wind: [o.wind * Math.cos(a), o.wind * Math.sin(a)], tide: o.tide ?? [0.2, 0.1], t: o.t ?? 20,
    eye: [eye[0], eye[1], eye[2] - (o.level ?? 0)], pxAt: px([eye[0] + 100, eye[1], eye[2]]) / 100,
  };
  const n0 = sc.ni, F = o.fleet.map(f => launch(sc, W, f));
  water(sc, W, F, {
    dir: Math.atan2(look[1] - eye[1], look[0] - eye[0]), half: o.half ?? 0.7, r1: o.r1 ?? 14000, r0: o.r0,
    bed: o.bed ? (x, y) => o.bed!(x, y) - (o.level ?? 0) : undefined, body: o.body, rings: o.rings,
  });
  if (o.level) for (let i = n0; i < sc.ni; i++) sc.lift(i, o.level);
};
const flatland = { cause: SHIRE, seed: 23, swell: 0.3, rough: 0.01, hummock: 0 };
const graves = (x0: number, y0: number, x1: number, y1: number, n: number, z: (x: number, y: number) => number, px: (p: Vector3) => number, sc: Scene, seed: number) => {
  const H = new Hands(sc, seed, px, BUILDING), r = new Rand(seed);
  for (let i = 0; i < n; i++) {
    const x = mix(x0, x1, ((i * 0.381966) % 1) + 0.05 * r.u()), y = mix(y0, y1, (Math.floor(i / 5) + 0.4 * r.u()) / Math.ceil(n / 5));
    const h = 0.45 + 0.35 * r.u(), t = 0.18 * (r.u() - 0.5), s = 0.10 * (r.u() - 0.5), zz = z(x, y);
    H.block([x, y, zz + h * 0.8 - 0.1], [0.045 + 0.02 * r.u(), 0.25 + 0.06 * r.u(), h], r.u() < 0.6 ? 'ashlar' : 'slate',
      { x: [Math.cos(s), Math.sin(s), t], z: [-t, s, 1], bevel: 0.03, rough: 0.05 });
  }
  sc.put(sc.single(H.M), UNIT);
};
export const VIEWS: Record<string, () => Scenery> = {
  cottage: () => ({
    ground: { cause: SHIRE, seed: 23, swell: 1.2, wide: 80, far: ['temperate', 0, 0], cover: (x, y) => smooth(12, 40, Math.hypot(x - 5, y - 3) + 10 * noise(x / 14, y / 14, 1, 5)) },
    wood: TREES, herbs: [...MEADOW, 'poppy', 'cornflower', 'knapweed'], much: { sward: 1.2, meadow: 0.35, parsley: 1.2, poppy: 1.6 }, turf: 0.8,
    sites: [{
      K: KINDS.cottage!(3), at: [0, 0], turn: 0.06, years: 60,
      more: H => { overgrow(H, KINDS.cottage!(3), undefined, 0.35); yard(H, { bench: [[3.2, -0.55, 0]], butt: [[0.4, -0.4, 0]], wood: [[8.4, -0.15, 0]] }); },
    }],
    eye: [-6.5, -13.5], high: 1.55, look: [5.6, 2.5, 2.5], fov: 50, trees: 150, end: 9000, view: { sun: [242, 24], haze: 0.10, cloud: 0.35 }, film: ['zone=0.1', 'lens=36'],
  }),
  slate: () => ({
    ground: {
      cause: { T: 8, swing: 9, wet: 0.72, soil: 0.6, age: 60, graze: 0.7, wind: 7, to: 40 }, seed: 91, swell: 3, wide: 70, far: ['bank', 0, 0],
      shape: (_x, y) => 0.10 * y + 5 * smooth(30, 120, y),
    },
    wood: { kinds: [{ name: 'hawthorn' in SPECIES ? 'hawthorn' : 'birch', share: 1 }], where: () => 0.05, bushes: [{ name: 'hawthorn', share: 1 }], young: 5, brush: 26 },
    herbs: ['sward', 'fescue', 'heather', 'sedge', 'haircap', 'thrift', 'cottongrass'], much: { sward: 3, fescue: 2, heather: 0.7 },
    size: { sward: 0.6, fescue: 0.6 }, turf: 0.9, crop: 0.6, stones: { much: 1.4, max: 1.1 },
    sites: [{ K: KINDS.slate!(2), at: [0, 0], turn: -0.12, years: 90, more: H => yard(H, { butt: [[-0.5, 1.2, 0]], wood: [[9.6, 1.6, 0]], line: [[[-9, 1, 0], [-2.5, 2.2, 0]]] }) }],
    eye: [-8, -13], high: 1.5, look: [4.5, 2, 2.0], fov: 48, trees: 120, end: 20000, view: { sun: [232, 17], haze: 0.22, cloud: 0.55, wet: 0.8, puddle: 0.3 }, film: ['zone=0.2', 'lens=40'],
  }),
  farm: () => ({
    ground: { cause: SHIRE, seed: 31, swell: 1.0, wide: 90, far: ['temperate', 900, 300], cover: (x, y) => smooth(30, 60, Math.hypot(x - 18, y - 2)) },
    wood: TREES, herbs: MEADOW, much: { sward: 1.6, meadow: 0.2 }, crop: 0.5, turf: 0.8, sites: [{ K: KINDS.farm!(5), at: [0, 0], turn: 0.0, years: 80, apron: 3 }],
    way: (x, y) => smooth(16, 11, Math.hypot(x - 24, y + 4)) * 0.9, eye: [3, -27], high: 2.3, look: [24, 1, 3.0], fov: 56, trees: 170, end: 9000,
    view: { sun: [238, 15], haze: 0.16, cloud: 0.35, puddle: 0.25, wet: 0.25 }, film: ['zone=0.10'],
  }),
  framehouse: () => ({
    ground: { cause: SHIRE, seed: 47, swell: 0.8, wide: 80, far: ['temperate', -700, 500], cover: (x, y) => smooth(14, 40, Math.hypot(x - 5, y - 3)) },
    wood: TREES, herbs: MEADOW, turf: 0.8, much: { sward: 1.4, meadow: 0.3 }, crop: 0.7,
    sites: [{ K: KINDS.framehouse!(7), at: [0, 0], turn: 0.1, years: 120, more: H => yard(H, { wood: [[-2.2, 1.5, 0]], barrel: [[1.0, -0.6, 0]] }) }],
    eye: [15.5, -11.5], high: 1.6, look: [6.2, 2, 3.0], fov: 54, trees: 140, end: 7000, view: { sun: [300, 17], haze: 0.10, cloud: 0.25 }, film: ['zone=0.10'],
  }),
  church: () => ({
    ground: {
      cause: SHIRE, seed: 53, swell: 1.4, wide: 90, far: ['temperate', 400, -900],
      shape: (x, y) => 1.4 * smooth(42, 18, Math.hypot(x - 15, y - 4)), cover: (x, y) => smooth(26, 46, Math.hypot(x - 15, y - 4)),
    },
    wood: { ...TREES, bushes: [{ name: 'yew' in SPECIES ? 'yew' : 'hawthorn', share: 1 }] }, herbs: MEADOW, turf: 0.85, crop: 0.6,
    sites: [{ K: KINDS.church!(4), at: [0, 0], turn: 0.05, years: 200 }], eye: [-15, -21], high: 1.6, look: [12, 3, 5.4], fov: 52, trees: 170, end: 9000,
    view: { sun: [236, 12], haze: 0.2, cloud: 0.4, fog: [0.004, 0.4, 2.0] }, film: ['zone=0.00'],
    extra: (sc, z, e, px) => { graves(2, -19, 26, -5, 34, z, px, sc, 7); graves(-13, -9, -3, 1, 9, z, px, sc, 9); void e; },
  }),
  castle: () => ({
    ground: {
      cause: { ...SHIRE, T: 8, wet: 0.65 }, seed: 61, swell: 2.2, wide: 140, far: ['temperate', -900, 1400], level: 150,
      shape: (x, y) => 17 * smooth(110, 44, Math.hypot(x - 34, (y - 30) * 1.1)) + 1.5 * noise(x / 17, y / 17, 1, 8) * smooth(40, 60, Math.hypot(x - 34, y - 30)),
      cover: (x, y) => smooth(90, 130, Math.hypot(x - 34, y - 30)),
    },
    wood: TREES, herbs: ['sward', 'fescue', 'meadow', 'heather', 'sedge'], turf: 0.85, crop: 0.7, stones: { much: 1, max: 1.6 },
    sites: [{ K: KINDS.castle!(4), at: [0, 0], years: 260, blend: 12, apron: 1 }],
    way: (x, y) => smooth(2.4, 1.2, Math.abs(x - 30 - 10 * Math.sin((y + 5) / 26))) * (y < 6 ? 1 : 0),
    eye: [-22, -92], high: 1.7, look: [33, 18, 21], fov: 50, trees: 260, end: 26000, clearing: 0.45,
    view: { sun: [222, 10], haze: 0.22, cloud: 0.5, fog: [0.0022, 2, 6] }, film: ['zone=0.75'],
  }),
  mill: () => ({
    ground: { cause: { ...SHIRE, wet: 0.72 }, seed: 71, swell: 0.4, wide: 120, cover: (x, y) => smooth(60, 160, Math.hypot(x, y)) * 0.5 },
    wood: { ...TREES, kinds: [{ name: 'willow' in SPECIES ? 'willow' : 'ash', share: 1 }] }, herbs: ['reed', 'sedge', 'meadow', 'sward', 'buttercup'], turf: 0.8,
    sites: [{ K: KINDS.mill!(3), at: [0, 0], years: 60, ctx: { wind: 6, from: 3.95, t: 7 } }], eye: [-19, -15], high: 1.5, look: [4.5, 5, 9.2],
    fov: 56, trees: 260, end: 9000, view: { sun: [62, 6], haze: 0.22, cloud: 0.45, fog: [0.010, 0.4, 1.4] }, film: ['zone=0.00'],
  }),
  snow: () => {
    const K = KINDS.snow!(5); for (const W of K.wings) W.roof.snow = 0.55;
    return {
      ground: {
        cause: { T: 6, swing: 27, wet: 0.7, soil: 0.9, age: 110, to: 30 }, seed: 81, swell: 2.2, wide: 60, hummock: 0.12,
        far: ['alpine', 500, 0], level: 60, shape: (_x, y) => 0.12 * y + 6 * smooth(25, 90, y), cover: (x, y) => smooth(16, 30, Math.hypot(x - 7, y - 3)),
      },
      wood: { kinds: [{ name: 'tall-spruce', share: 0.6 }, { name: 'birch', share: 0.4 }], bushes: [{ name: 'hazel', share: 1 }], young: 260, brush: 60 },
      look0: 0, herbs: [], sites: [{ K, at: [0, 0], turn: 0.08, years: 70, more: (H: Hands) => yard(H, { wood: [[1.0, -0.2, 0], [K.w - 3.2, -0.2, 0]] }) }],
      eye: [-8, -15], high: 1.7, look: [7.2, 2, 4.0], fov: 54, trees: 170, end: 16000, snow: 1,
      view: { snow: 1, sun: [238, 10], haze: 0.08, cloud: 0.3 }, looks: () => ({ bare: 1 }), film: ['zone=0.25'],
    } as Scenery;
  },
  court: () => {
    const K = KINDS.court!(3), c = K.court!;
    return {
      ground: { cause: { T: 23, swing: 21, wet: 0.10, soil: 0.4, age: 200, to: 20 }, seed: 77, swell: 0.5, wide: 70, hummock: 0.01, far: ['desert', -400, -320] },
      wood: {
        kinds: [{ name: 'date', share: 1 }], where: (x: number, y: number) => smooth(30, 60, Math.hypot(x, y)) * 0.25,
        bushes: [{ name: 'tamarisk' in SPECIES ? 'tamarisk' : 'creosote', share: 1 }], young: 10, brush: 40,
      },
      herbs: ['feathergrass'], much: { feathergrass: 0.1 }, sites: [{ K, at: [0, 0], turn: 0, years: 40, apron: 30 }],
      eye: [c[0] + 0.7, c[1] + 0.75], high: 1.55, look: [c[2] - 0.6, c[3] + 1, 2.7], fov: 82, trees: 260, end: 20000,
      view: { sun: [118, 44], haze: 0.14, cloud: 0.05 }, film: ['zone=0.0'],
      extra: (sc: Scene, z: (x: number, y: number) => number, e: Vector3, px: (p: Vector3) => number) => {
        const H = new Hands(sc, 4, px, BUILDING), zz = z(c[0] + 1, c[1] + 1); void e;
        for (const [x, y] of [[c[0] + 0.7, c[3] - 0.8], [c[2] - 0.7, c[3] - 0.7], [c[2] - 0.8, c[1] + 1.1]] as const) {
          H.turned([x, y, zz], [[0.2, 0], [0.3, 0.25], [0.26, 0.55], [0.3, 0.6], [0.27, 0.6], [0.2, 0.5], [0, 0.5]], 'tile', { sides: 24 });
          leaf(sc, [x, y, zz + 0.2], 1.0, 2600, x);
        }
        sc.put(sc.single(H.M), UNIT);
      },
    } as Scenery;
  },
  mudtower: () => {
    const S: Site[] = [[0, 0, 5, 0.1], [17, 9, 6, -0.2], [-15, 16, 9, 0.35], [6, 27, 11, 0], [30, 24, 13, 0.4]]
      .map(([x, y, s, t]) => ({ K: KINDS.mudtower!(s!), at: [x!, y!], turn: t!, years: 45, apron: 4 }));
    return {
      ground: { cause: { T: 23, swing: 15, wet: 0.14, soil: 0.45, age: 200, to: 20 }, seed: 78, swell: 1.2, wide: 60, hummock: 0.02, far: ['desert', 900, 300], shape: (_x, y) => 0.07 * y },
      wood: { kinds: [{ name: 'date', share: 1 }], where: (_x, y) => smooth(6, -14, y) * 0.8, bushes: [{ name: 'creosote', share: 1 }], young: 20, brush: 50 },
      herbs: ['feathergrass'], much: { feathergrass: 0.25 }, sites: S, way: () => 0.4, stones: { much: 1.2, max: 0.4, col: [0.3, 0.21, 0.14] },
      eye: [-13, -21], high: 1.7, look: [7, 9, 8.6], fov: 58, trees: 200, end: 24000, clearing: 0.5, view: { sun: [232, 15], haze: 0.35, cloud: 0.1 }, film: ['zone=0.05'],
    };
  },
  pyramid: () => ({
    ground: { cause: { T: 23, swing: 15, wet: 0.05, soil: 0.3, age: 200, to: 20 }, seed: 79, swell: 2.4, wide: 130, hummock: 0.015, rough: 0.03, far: ['desert', -900, 900], level: 200 },
    herbs: [], soil: [0.40, 0.30, 0.19], stones: { much: 2.2, max: 1.0, col: [0.36, 0.28, 0.19] }, sites: [{ K: KINDS.pyramid!(3), at: [0, 0], turn: 0, blend: 30 }],
    eye: [-84, -98], high: 1.8, look: [56, 40, 30], fov: 50, end: 30000, view: { sun: [214, 11], haze: 0.45, cloud: 0.12 }, film: ['zone=0.00'],
  }),
  temple: () => {
    const K = KINDS.temple!(3);
    return {
      ground: {
        cause: { T: 17, swing: 16, wet: 0.24, soil: 0.35, age: 160, graze: 0.5, to: 40 }, seed: 83, swell: 2, wide: 60, far: ['temperate', 1500, 1500],
        shape: (x, y) => 5 * smooth(70, 22, Math.hypot(x - 8, y - 15)), cover: (x, y) => smooth(24, 40, Math.hypot(x - 8, y - 15)),
      },
      wood: { kinds: [{ name: 'olive', share: 0.75 }, { name: 'pine', share: 0.25 }], bushes: [{ name: 'low-juniper', share: 1 }], young: 40, brush: 200 },
      herbs: ['fescue', 'feathergrass', 'poppy'], much: { fescue: 1.6, feathergrass: 0.7, poppy: 1.5 }, stones: { much: 2.4, max: 1.0, col: [0.38, 0.34, 0.27] },
      turf: 0.4, turfTone: [0.22, 0.17, 0.08], sites: [{ K, at: [0, 0], years: 1900, ctx: ruinOf(K, 1500, 0.2, 0.5) }],
      eye: [-15, -19], high: 1.6, look: [7.5, 8, 5.2], fov: 54, trees: 150, end: 16000, view: { sun: [232, 10], haze: 0.16, cloud: 0.25 }, film: ['zone=0.05'],
    } as Scenery;
  },
};
const wire = (o: Scenery, look: Vector3): Scenery => ({ ...o, look });
VIEWS.temple = (f => () => { const s = f(); return { ...wire(s, [7.5, 8, 5.2]), looks: () => ({ autumn: 0.2 }) }; })(VIEWS.temple!);
const street = (): Partial<Scenery> => ({ ground: flatland, herbs: [], end: 3000 });
VIEWS.row = () => ({
  ...street(),
  sites: [
    { K: KINDS.row!(3), at: [0, 0], years: 90 }, { K: KINDS.row!(8), at: [38, -9.5], turn: Math.PI, years: 90 },
    { K: KINDS.row!(12), at: [36.5, 0.6], turn: 0.10, years: 90 }, { K: KINDS.row!(21), at: [72, 12], turn: -Math.PI / 2, years: 90 },
  ],
  way: () => 1, eye: [2.0, -6.6], high: 1.6, look: [30, -3.2, 3.9], fov: 62,
  view: { sun: [226, 34], haze: 0.35, cloud: 0.4, wet: 0.7, puddle: 0.35 }, film: ['zone=0.4'],
  extra: (sc, z, _e, px) => {
    paved(sc, z, [-14, -4.75], [70, -4.75], 5.4, 'setts', px, { crown: 0.09, kerb: 'granite', lift: 0.04 });
    paved(sc, z, [-14, -1.05], [70, -1.05], 2.0, 'flags', px, { crown: 0, lift: 0.16 });
    paved(sc, z, [-14, -8.5], [70, -8.5], 2.1, 'flags', px, { crown: 0, lift: 0.16 });
  },
} as Scenery);
VIEWS.tower = () => {
  const S: Site[] = [[0, 0, 3, 0], [56, 4, 5, 0], [-2, 60, 6, 0], [58, 66, 4, 0], [112, 6, 9, 0], [0, -86, 7, 0], [54, -80, 10, 0], [110, -84, 12, 0]]
    .map(([x, y, s, t]) => ({ K: KINDS.tower!(s!), at: [x!, y!], turn: t! }));
  return {
    ...street(), sites: S, way: () => 1, eye: [20, -18], high: 1.65, look: [62, -4, 62], fov: 84, wide: 1600,
    view: { sun: [38, 38], haze: 0.25, cloud: 0.35 }, film: ['zone=0.15'],
    extra: (sc, z, _e, px) => {
      paved(sc, z, [-60, -20], [260, -20], 24, 'asphalt', px, { crown: 0.12, kerb: 'granite' });
      paved(sc, z, [-60, -4], [260, -4], 7, 'flags', px, { crown: 0, lift: 0.17 });
      paved(sc, z, [-60, -36], [260, -36], 7, 'flags', px, { crown: 0, lift: 0.17 });
    },
  } as Scenery;
};
VIEWS.flats = () => {
  const S: Site[] = [[0, 0, 3, 0], [56, -3, 5, 0], [14, 34, 6, 0], [70, 38, 9, 0], [-50, 6, 11, 0]]
    .map(([x, y, s, t]) => ({ K: KINDS.flats!(s!), at: [x!, y!], turn: t!, years: 45 }));
  return {
    ...street(), sites: S, way: () => 1, eye: [-2, -23], high: 9, look: [25, 2, 23], fov: 62,
    view: { sun: [235, 32], haze: 0.5, cloud: 0.6, overcast: 0.55 }, film: ['zone=0.0'],
    extra: (sc, z, _e, px) => paved(sc, z, [-90, -10], [180, -10], 12, 'asphalt', px, {}),
  } as Scenery;
};
VIEWS.warehouse = () => ({
  ground: { ...flatland, shape: (_x: number, y: number) => y < -7 ? -4 : 0 }, herbs: [], end: 3000,
  sites: [
    { K: KINDS.warehouse!(3), at: [0, 0], years: 110, blend: 0.1 },
    { K: KINDS.warehouse!(6), at: [31, 1.5], years: 110, blend: 0.1 },
    { K: KINDS.warehouse!(8), at: [-32, 0.6], years: 110, blend: 0.1 },
  ],
  way: () => 1, eye: [-13, -23], high: 5.7, look: [12, 0, 7.6], fov: 58, view: { sun: [232, 14], haze: 0.4, cloud: 0.5, deep: 1 }, film: ['zone=0.00'],
  extra: (sc, z, e, px) => {
    void z; paved(sc, () => 0, [-60, -3.6], [90, -3.6], 6.6, 'setts', px, { crown: 0.02, lift: 0.02 });
    const H = new Hands(sc, 9, px, BUILDING);
    const f = {
      at: (u: number, v: number, d: number): Vector3 => [-60 + u, -7 - d, v], v0: -4, v1: 0.05,
      span: (): [number, number][] => [[0, 150]], holes: [], corner: [false, false] as [boolean, boolean], long: 150,
    };
    H.lay(f, 'granite', {});
    for (let u = 0; u < 150; u += 1.1) H.block([-59.5 + u, -6.8, 0.06], [0.545, 0.32, 0.11], 'granite', { bevel: 0.03 });
    for (let i = 0; i < 9; i++) H.turned([-40 + i * 11, -6.4, 0.1], [[0.16, 0], [0.13, 0.3], [0.2, 0.42], [0.2, 0.5], [0, 0.55]], 'iron', { sides: 16 });
    yard(H, { barrel: [[4, -1.0, 0.03], [4.8, -1.2, 0.03], [4.4, -0.9, 0.03], [16, -1.3, 0.03]], crate: [[8.5, -1.2, 0.03], [9.4, -1.1, 0.03], [8.9, -1.3, 0.62], [19, -1.0, 0.03]] });
    sc.put(sc.single(H.M), UNIT);
    afloat(sc, e, px, [12, 0, 0], {
      level: -1.5, wind: 3, to: 20, fetch: 400, seed: 3,
      fleet: [{ kind: 'barge', seed: 1, x: 9, y: -10.2, yaw: 0.0, load: 0.8 }, { kind: 'rowing', seed: 2, x: -8, y: -12.5, yaw: 2.6 }],
      half: 0.95, r1: 400, r0: 1.5, body: [0.010, 0.014, 0.008],
    });
  },
} as Scenery);
VIEWS.stilt = () => {
  const bed = (x: number, y: number) => 0.055 * (y + 1.5) + 0.12 * noise(x / 6, y / 6, 1, 4) - (y < -9 ? 0.05 * (-9 - y) : 0);
  return {
    ground: {
      cause: { T: 27, swing: 3, wet: 0.8, soil: 0.6, age: 90, to: 30 }, seed: 87, swell: 0, hummock: 0.01, rough: 0.01, shape: bed,
      cover: (x: number, y: number) => smooth(6, 16, y + 3 * noise(x / 8, 1, 1, 6)),
    },
    wood: {
      kinds: [{ name: 'coconut' in SPECIES ? 'coconut' : 'palm', share: 0.8 }, { name: 'fig', share: 0.2 }],
      bushes: [{ name: 'fan-palm', share: 0.6 }, { name: 'laurel-understory', share: 0.4 }], young: 160, brush: 420,
    },
    herbs: ['philodendron', 'heliconia', 'fern', 'sand-verbena'], much: { 'sand-verbena': 0.4 }, soil: [0.46, 0.39, 0.28], litter: 0.4,
    sites: [{ K: KINDS.stilt!(3), at: [0, 0], z: 0.0, years: 12, blend: 0.1 }, { K: KINDS.stilt!(6), at: [21, 3], z: 0.25, turn: 0.2, years: 12, blend: 0.1 }],
    way: (_x: number, y: number) => smooth(8, 3, y), eye: [-9, -14], high: 1.7, look: [7, 1, 3.3], fov: 56, trees: 160, end: 4000, clearing: 0.5,
    view: { sun: [232, 12], haze: 0.22, cloud: 0.45, deep: 1 }, film: ['zone=0.05'],
    extra: (sc: Scene, z: (x: number, y: number) => number, e: Vector3, px: (p: Vector3) => number) => afloat(sc, e, px, [7, 1, 0], {
      level: -0.1, wind: 2.5, to: 60, fetch: 3000, seed: 4,
      fleet: [{ kind: 'raft', seed: 3, x: 3.5, y: -7.0, yaw: 0.35 }, { kind: 'rowing', seed: 5, x: 13.5, y: -4.6, yaw: 1.2, aground: { z: 0.0, heel: 0.12, trim: 0.04 } }],
      bed: z, half: 0.95, r1: 9000, r0: 1, body: [0.012, 0.06, 0.055],
    }),
  } as Scenery;
};
VIEWS.light = () => {
  const top = 5.5;
  const land = (x: number, y: number) => {
    const q = y + 34 + 9 * noise(x / 31, 1, 1, 3) + 4 * noise(x / 11, y / 13, 2, 3) + 16 * smooth(30, 80, Math.abs(x - 14));
    const k = smooth(-14, 34, q), z = -4 + (top + 4) * k, b = z + 0.35 * noise(x / 9, y / 9, 1, 8), step = 0.9;
    const f = b / step - Math.floor(b / step), ledge = (Math.floor(b / step) + smooth(0.25, 0.95, f)) * step;
    return z + (ledge - b) * 0.75 * smooth(1, 0.85, k) + (0.45 * noise(x / 3.1, y / 2.6, 5, 3) + 0.2 * noise(x / 1.1, y / 0.9, 7, 3)) * smooth(1, 0.8, k);
  };
  const K = KINDS.light!(3); K.drums[0]!.coat = 'limewash';
  return {
    ground: { cause: { T: 9, swing: 8, wet: 0.66, soil: 0.35, age: 60, graze: 0.7, wind: 9, to: 40 }, seed: 93, swell: 0, hummock: 0.05, shape: land },
    herbs: ['sward', 'fescue', 'thrift'], much: { thrift: 1.5, sward: 2 }, size: { sward: 0.6 }, turf: 0.8, stones: { much: 9, max: 2.6, col: [0.13, 0.12, 0.108] },
    sites: [{ K, at: [0, 0], z: top, years: 14, blend: 2, ctx: { night: 1 } }],
    tint: (x: number, y: number, z: number, s: number, c: Vector3): Vector3 => {
      const k = Math.max(smooth(0.35, 0.7, s), smooth(4.6, 3.4, z));
      const n = 1 + 0.35 * noise(x / 1.3, y / 1.3, z / 0.9, 4) + 0.35 * noise(x / 0.3, y / 0.3, z / 0.3, 5), w = smooth(2.2, 0.3, z) * 0.6;
      return [0, 1, 2].map(i => mix(c[i]!, [0.125, 0.113, 0.10][i]! * n, k) * (1 - w)) as Vector3;
    },
    eye: [-50, -98], high: 6.6, look: [11, 4, 22.5], fov: 39, end: 260, view: { sun: [224, 9], haze: 0.3, cloud: 0.6, deep: 1 }, film: ['zone=0.15'],
    extra: (sc: Scene, z: (x: number, y: number) => number, e: Vector3, px: (p: Vector3) => number) => afloat(sc, e, px, [9, 4, 0], {
      level: 0, wind: 15, to: 50, fetch: 3e5, seed: 6, swell: [[2.0, 130, 60]],
      fleet: [{ kind: 'sailing', seed: 2, x: -120, y: 60, yaw: 0.2, speed: 2.5 }], bed: z, half: 1.1, r1: 16000, r0: 1.2, t: 31,
    }),
  } as Scenery;
};
export const fieldwall = (H: Hands, pts: [number, number][], h: number, z: (x: number, y: number) => number): void => {
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i]!, b = pts[i + 1]!, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n: [number, number] = [(b[1] - a[1]) / L, -(b[0] - a[0]) / L], k = Math.max(1, Math.round(L / 3));
    for (let j = 0; j < k; j++) {
      const p: [number, number] = [mix(a[0], b[0], j / k), mix(a[1], b[1], j / k)];
      const q: [number, number] = [mix(a[0], b[0], (j + 1) / k), mix(a[1], b[1], (j + 1) / k)];
      const zz = z((p[0] + q[0]) / 2, (p[1] + q[1]) / 2), l = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (const s of [1, -1]) {
        const A = s > 0 ? p : [q[0] - n[0] * 0.42, q[1] - n[1] * 0.42] as [number, number];
        const B = s > 0 ? q : [p[0] - n[0] * 0.42, p[1] - n[1] * 0.42] as [number, number];
        const f = wall(A, B, zz - 0.4, zz + h); f.corner = [false, false]; H.lay(f, 'fieldstone', {});
      }
      for (let u = 0.08; u < l; u += 0.15 + 0.12 * H.r.u()) {
        const t = u / l, w = 0.05 + 0.05 * H.r.u();
        H.block([mix(p[0], q[0], t) - n[0] * 0.2, mix(p[1], q[1], t) - n[1] * 0.2, zz + h + 0.10],
          [w, 0.22 + 0.05 * H.r.u(), 0.12 + 0.05 * H.r.u()], 'fieldstone',
          { x: [(q[0] - p[0]) / l, (q[1] - p[1]) / l, 0.2 * (H.r.u() - 0.3)], rough: 0.14, bevel: 0.03 });
      }
    }
  }
};
VIEWS.lane = () => {
  const f = (y: number) => 3.2 * Math.sin(y / 19), S: Site[] = [];
  const put = (K: Kind, side: number, y: number, back: number, wob: number) => {
    const x = f(y + K.w / 2);
    S.push(side < 0 ? { K, at: [x - back, y], turn: Math.PI / 2 + wob, years: 70, apron: 0.7 }
      : { K, at: [x + back, y + K.w], turn: -Math.PI / 2 + wob, years: 70, apron: 0.7 });
  };
  put(KINDS.cottage!(3), -1, 3, 4.6, 0.05); put(KINDS.cottage!(9), 1, 9, 4.2, -0.06); put(KINDS.framehouse!(7), -1, 19, 4.0, -0.05);
  put(KINDS.cottage!(12), 1, 25, 5.0, 0.08); put(KINDS.cottage!(6), -1, 35, 5.4, 0.1); put(KINDS.cottage!(17), 1, 40, 4.4, 0.0);
  S.push({ K: KINDS.church!(4), at: [-16, 62], turn: 0.1, years: 200 });
  return {
    ground: {
      cause: SHIRE, seed: 29, swell: 0.7, wide: 70, far: ['temperate', 0, 0],
      cover: (x: number, y: number) => smooth(15, 26, Math.abs(x - f(y))) * smooth(-6, 4, y + 14) * (y > 44 && y < 84 && Math.abs(x) < 34 ? 0 : 1) + (y > 84 ? 1 : 0),
    },
    wood: TREES, herbs: [...MEADOW, 'poppy', 'foxglove', 'campion'], much: { sward: 1.2, meadow: 0.3, parsley: 1.8, poppy: 1.2, foxglove: 1.5, campion: 1.4 },
    turf: 0.8, bump: 0.010, sites: S, way: track(f, 2.5), eye: [f(-7) + 0.7, -7], high: 1.6, look: [f(16) - 0.3, 18, 2.5],
    fov: 58, trees: 170, end: 9000, clearing: 0.12, sunlit: false, view: { sun: [262, 21], haze: 0.14, cloud: 0.35, puddle: 0.25, wet: 0.2 }, film: ['zone=0.0', 'lens=32'],
    extra: (sc: Scene, z: (x: number, y: number) => number, _e: Vector3, px: (p: Vector3) => number) => {
      const H = new Hands(sc, 21, px, BUILDING);
      const side = (s: number, y0: number, y1: number): [number, number][] => Array.from({ length: 6 }, (_, i) => {
        const y = mix(y0, y1, i / 5); return [f(y) + s * 3.0, y] as [number, number];
      });
      const R = (q: [number, number][]) => q.reverse();
      fieldwall(H, side(1, -12, 7.5), 1.0, z); fieldwall(H, R(side(-1, -12, 1.8)), 1.1, z);
      fieldwall(H, R(side(-1, 13.6, 18)), 1.0, z); fieldwall(H, side(1, 20.5, 24), 1.0, z);
      fieldwall(H, R(side(-1, 27, 34)), 1.05, z); fieldwall(H, side(1, 35, 39), 1.0, z);
      sc.put(sc.single(H.M), UNIT);
    },
  } as Scenery;
};
VIEWS.bridge = () => {
  const c = (x: number, y: number) => y - 0 * x;
  const bed = (x: number, y: number) => { const q = Math.abs(x - 16 + 5 * Math.sin((y - 2) / 24) - 0); return -1.5 * smooth(13, 7, q) + 0.9 * smooth(10, 17, q); };
  void c;
  return {
    ground: {
      cause: { ...SHIRE, wet: 0.7 }, seed: 97, swell: 0, hummock: 0.04, shape: bed, water: -0.35,
      cover: (x: number, y: number) => smooth(18, 34, Math.abs(x - 16)) * smooth(4, 14, Math.abs(y - 2)),
    },
    wood: { ...TREES, kinds: [{ name: 'alder' in SPECIES ? 'alder' : 'ash', share: 0.6 }, { name: 'oak', share: 0.4 }] },
    herbs: ['meadow', 'sward', 'buttercup', 'fern'], turf: 0.7, body: [0.42, 0.30, 0.42], sites: [],
    way: (x: number, y: number) => smooth(2.4, 1.6, Math.abs(y - 2.3)) * (x < 1 || x > 31 ? 1 : 0),
    eye: [9.5, -13.5], high: 2.3, look: [17, 2, 2.0], fov: 56, trees: 150, end: 3000, view: { sun: [230, 16], haze: 0.14, cloud: 0.3 }, film: ['zone=-0.2'],
    extra: (sc: Scene, _z: unknown, _e: Vector3, px: (p: Vector3) => number) => {
      const H = new Hands(sc, 3, px, BUILDING);
      raise(H, KINDS.bridge!(3), { years: 220, ground: () => -0.35 });
      sc.put(sc.single(H.M), UNIT);
    },
  } as Scenery;
};
const open = (
  o: Partial<Scenery> & { fleet: Afloat[]; wind: number; to: number; fetch: number; seed: number; swell?: [number, number, number][]; t?: number; tide?: [number, number]; half?: number },
): Scenery => ({
  ground: { cause: SHIRE, seed: 1, swell: 0, hummock: 0, rough: 0, shape: () => -60 }, herbs: [], end: 60, sites: [], far: false,
  ...o, high: (o.high ?? 3) + 60, look: [o.look![0], o.look![1], o.look![2] + 60],
  extra: (sc, _z, e, px) => afloat(sc, e, px, o.look!, { ...o, level: 0 }),
} as Scenery);
VIEWS['boat-rowing'] = () => open({
  fleet: [{ kind: 'rowing', seed: 1, x: 0, y: 0, yaw: 0.5 }], wind: 3, to: 100, fetch: 4000, seed: 4,
  eye: [-3.4, -5.0], high: 1.5, look: [0.1, 0, 0.35], fov: 44,
  view: { sun: [200, 13], haze: 0.15, cloud: 0.4, deep: 1 }, film: ['zone=0.15'],
});
VIEWS['boat-fishing'] = () => open({
  fleet: [{ kind: 'fishing', seed: 1, x: 0, y: 0, yaw: 0.45, speed: 2.2 }, { kind: 'fishing', seed: 7, x: 130, y: 90, yaw: 0.9, speed: 2 }],
  wind: 10, to: 70, fetch: 4e4, seed: 8, swell: [[0.9, 80, 100]], eye: [9, -13], high: 2.3, look: [0, 0, 1.9], fov: 48,
  view: { sun: [228, 10], haze: 0.25, cloud: 0.55, deep: 1 }, film: ['zone=0.15'],
});
VIEWS['boat-sailing'] = () => open({
  fleet: [
    { kind: 'sailing', seed: 1, x: 0, y: 0, yaw: -0.35, speed: 2.9 },
    { kind: 'sailing', seed: 6, x: 60, y: 75, yaw: -0.3, speed: 2.7 },
    { kind: 'sailing', seed: 3, x: 190, y: 160, yaw: -0.3, speed: 2.7 },
  ],
  wind: 7.5, to: 78, fetch: 2.5e4, seed: 5, eye: [2, -15.5], high: 1.9, look: [0.3, 0, 2.9], fov: 50,
  view: { sun: [205, 11], haze: 0.2, cloud: 0.45, deep: 1 }, film: ['zone=0.15'],
});
VIEWS['boat-barge'] = () => open({
  fleet: [{ kind: 'barge', seed: 1, x: 0, y: 0, yaw: 0.25, load: 0.9, speed: 2 }], wind: 4, to: 30, fetch: 2500, seed: 5,
  eye: [16, -24], high: 5, look: [0, 0, 1], fov: 50,
  view: { sun: [238, 11], haze: 0.45, cloud: 0.4, deep: 1 }, film: ['zone=0.15'],
});
VIEWS['boat-ferry'] = () => open({
  fleet: [{ kind: 'ferry', seed: 1, x: 0, y: 0, yaw: 0.35, speed: 5.5 }, { kind: 'sailing', seed: 2, x: 90, y: 60, yaw: 2.4, speed: 2.2 }],
  wind: 7, to: 60, fetch: 2e4, seed: 9, eye: [34, -44], high: 5, look: [2, 0, 6], fov: 48,
  view: { sun: [238, 14], haze: 0.25, cloud: 0.5, deep: 1 }, film: ['zone=0.15'],
});
VIEWS['boat-freighter'] = () => open({
  fleet: [{ kind: 'freighter', seed: 4, x: 0, y: 0, yaw: 0.3, speed: 6, load: 0.3 }, { kind: 'fishing', seed: 2, x: 62, y: -40, yaw: 2.6, speed: 2 }],
  wind: 12, to: 50, fetch: 2e5, seed: 10, swell: [[1.6, 120, 80]], eye: [112, -92], high: 5, look: [6, 0, 11], fov: 50,
  view: { sun: [228, 9], haze: 0.35, cloud: 0.55, deep: 1 }, film: ['zone=0.15'],
});
const shore = (o: Partial<Scenery> & { fleet: Afloat[]; seed: number }): Scenery => {
  const bed = (x: number, y: number) =>
    0.045 * (y + 7) + 0.10 * noise(x / 7, y / 5, 1, o.seed)
    + 0.018 * Math.sin(y * 9 + 3 * noise(x / 2.5, y / 2, 1, 5)) * smooth(9, 2, y)
    + 2.2 * smooth(14, 34, y + 3 * noise(x / 11, 1, 1, 6)) - (y < -14 ? 0.05 * (-14 - y) : 0);
  return {
    ground: { cause: { T: 9, swing: 9, wet: 0.5, soil: 0.4, age: 60, wind: 8, to: 40 }, seed: o.seed, swell: 0, hummock: 0.02, rough: 0.012, shape: bed, cover: () => 0 },
    herbs: ['tussock', 'feathergrass', 'fescue'], much: { tussock: 1.5 }, soil: [0.33, 0.27, 0.185], litter: 0, stones: { much: 0.5, max: 0.35 },
    sites: [], way: (_x: number, y: number) => smooth(15, 9, y), end: 3000, ...o,
    extra: (sc: Scene, z: (x: number, y: number) => number, e: Vector3, px: (p: Vector3) => number) => afloat(sc, e, px, o.look!, {
      level: 0, wind: 5, to: 60, fetch: 2e4, seed: 4,
      fleet: o.fleet.map(f => ({ ...f, aground: f.aground ? { ...f.aground, z: f.aground.z + z(f.x, f.y) } : undefined })),
      bed: z, half: 1.0, r1: 14000, r0: 1,
    }),
  } as Scenery;
};
VIEWS['boat-wreck'] = () => shore({
  seed: 12,
  fleet: [
    { kind: 'fishing', seed: 9, x: 0, y: 3.2, yaw: 0.55, lost: 0.45, ribsLost: 0.24, set: 0, aground: { z: -0.62, heel: -0.30, trim: -0.05 } },
    { kind: 'rowing', seed: 4, x: 11, y: 7, yaw: 2.2, lost: 0.35, ribsLost: 0.1, aground: { z: -0.12, heel: -0.3, trim: 0.02 } },
  ],
  eye: [4.6, -5.2], high: 1.7, look: [-0.2, 3.2, 1.05], fov: 54, view: { sun: [238, 13], haze: 0.2, cloud: 0.5, deep: 1 }, film: ['zone=-0.1'],
});
VIEWS['boat-moored'] = () => open({
  fleet: [
    { kind: 'fishing', seed: 1, x: -4, y: 0, set: 0 }, { kind: 'fishing', seed: 7, x: 17, y: 10 },
    { kind: 'sailing', seed: 1, x: 8, y: -4, set: 0 }, { kind: 'rowing', seed: 2, x: 0.5, y: -8 },
    { kind: 'fishing', seed: 8, x: 3, y: 26 }, { kind: 'sailing', seed: 2, x: -17, y: 17, set: 0 },
    { kind: 'rowing', seed: 5, x: -9, y: -4.5 }, { kind: 'barge', seed: 2, x: 34, y: 42, load: 0.1 },
  ],
  wind: 7, to: 20, fetch: 1200, seed: 3, tide: [-0.35, 0.42], eye: [-6, -19], high: 3.4, look: [2.5, 2, 1.2], fov: 56,
  view: { sun: [222, 8], haze: 0.35, cloud: 0.5, deep: 1 }, film: ['zone=0.15'],
});
void along; void Mesh;
export const abbeyAt = (years: number): Scenery => {
  const K = KINDS.abbey!(4), old = smooth(60, 700, years), f = fate(years, { ...K.main, wet: 0.85, robbed: 0.35, seed: 5, ageing: BUILDING.ageing });
  return {
    ground: {
      cause: { ...SHIRE, wet: 0.62, graze: 0.6 }, seed: 67, swell: 1.2, wide: 90, far: ['temperate', -1400, 200],
      cover: (x, y) => { const d = Math.hypot((x - 32) / 1.5, y - 10); return smooth(mix(46, 30, old), mix(62, 44, old), d); },
    },
    wood: { ...TREES, first: [{ name: 'birch', share: 0.5 }, { name: 'ash', share: 0.5 }] },
    herbs: [...MEADOW, 'fern', 'nettle'], turf: 0.85, crop: mix(0.45, 0.8, old), much: { sward: 1.5, meadow: 0.3 + 0.6 * old, fern: 0.4 * old },
    sites: [{
      K, at: [0, 0], turn: 0.04, years: 120 + years, ctx: { fate: years ? f : undefined },
      apron: 1.2, grown: smooth(60, 500, years), more: (H, c) => { rubble(H, K, f, c.z); overgrow(H, K, f); },
    }],
    eye: [-24, -33], high: 1.7, look: [27, 6, 8.5], fov: 54, trees: 170, end: 9000, clearing: 0.6,
    view: { sun: [236, 19], haze: 0.16, cloud: 0.4 }, film: ['zone=0.55'], green: old,
  } as Scenery;
};
function rubble(H: Hands, K: Kind, f: ReturnType<typeof fate>, _z: number): void {
  if (f.years < 90) return; const r = new Rand(K.seed + 5);
  for (const W of K.wings) {
    const c = Math.cos(W.turn ?? 0), s = Math.sin(W.turn ?? 0), top = W.storeys.reduce((a, b) => a + b, 0);
    const P = (u: number, v: number): [number, number] => [W.at[0] + c * u - s * v, W.at[1] + s * u + c * v];
    for (let side = 0; side < 4; side++) {
      if (W.skip?.includes(side)) continue; const L = side % 2 ? W.d : W.w;
      for (let i = 0; i < L * 5; i++) {
        const t = r.u(), u = side === 0 ? t * L : side === 1 ? W.w : side === 2 ? t * L : 0, v = side === 0 ? 0 : side === 2 ? W.d : t * L;
        const q = P(u, v), lost = top - Math.min(top, f.head(q[0], q[1], top, W.wall.t, 0));
        if (r.u() > lost / 9 * (1 - 0.5 * f.robbed)) continue;
        const out = (r.u() - 0.35) * 2.8 + (r.u() < 0.2 ? 2 * r.u() : 0);
        const sx = side === 0 ? 0 : side === 1 ? 1 : side === 2 ? 0 : -1, sy = side === 0 ? -1 : side === 2 ? 1 : 0;
        const p = P(u + sx * out, v + sy * out), b = 0.10 + 0.22 * r.u() ** 2;
        const z = b * (0.35 - 0.7 * smooth(150, 900, f.years) * r.u()) + 0.12 * Math.max(0, 1 - Math.abs(out) / 1.5) * Math.min(1, lost / 4);
        H.block([p[0], p[1], z], [b * (0.8 + 0.7 * r.u()), b * (0.7 + 0.5 * r.u()), b * 0.7], r.u() < 0.35 ? 'ashlar' : 'rubble',
          { x: [Math.cos(i), Math.sin(i), 0.3 * (r.u() - 0.5)], rough: 0.22, bevel: b * 0.25 });
      }
    }
  }
}
for (const y of [0, 20, 100, 300, 1000]) VIEWS['abbey-' + y] = () => abbeyAt(y);
