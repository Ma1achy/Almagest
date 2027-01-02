// source: cloud/ground-close (core/), cloud/photo-real (valley/); coords in m
import { madeRecord } from '../../../core/loading/maker-request';
import { wasmCore } from '../../../core/loading/wasm';
import { OTHERS, RIVERS, withLand, type Core, type Other, type River } from './abi';

export const isRiver = (m: string): m is River => m in RIVERS;
export const LOADS = ['lava cinder'] as const;
type Load = (typeof LOADS)[number];
export const MAKERS = [
  'mars', 'moon', 'valley', 'beech wood',
  ...(Object.keys(OTHERS) as Other[]).filter((m): m is Exclude<Other, Load> => !(LOADS as readonly string[]).includes(m)),
  ...(Object.keys(RIVERS) as River[]),
] as const;
export const REACH: Readonly<Record<string, number>> = {
  mars: 5000, moon: 9000, valley: 9000, 'beech wood': 210,
  'wide mars': Infinity, 'wide moon': Infinity, ...OTHERS, ...RIVERS,
};
export const WIDE = ['wide mars', 'wide moon'] as const;
export type Wide = (typeof WIDE)[number];
export type Maker = (typeof MAKERS)[number] | Wide | Load;
type Named = (typeof MAKERS)[number];

export interface About {
  shapes: number;
  dust: number;
  dustSent: [number, number, number];
  eye: [number, number, number];
  look: [number, number, number];
  fov: number;
  water: number | null;
  hand: number;
  sun: [number, number, number] | null;
}

// source: makers/land/local-ground/rust/src/land.rs (G)
export const GROUND = 8;
export const PIECE = 22;
export const SKIN = 12;
export const classM = (l: number) => 8 * 0.5 ** l;
export const EACH = 48;
// source: makers/land/local-ground/rust/src/surface/lay.rs
export const VARIANTS = 12;
export const USED = [6, 8, 12, 12] as const;

const riversCore = () => wasmCore<Core>('rivers', () => new URL('./rivers.wasm', import.meta.url), '6c557ce618dc');
const CORES = {
  ground: wasmCore<Core>('ground', () => new URL('./ground.wasm', import.meta.url), 'c2d7b50560e6'),
  rivers: riversCore(),
  planet: withLand(riversCore()),
  valley: wasmCore<Core>('valley', () => new URL('./valley.wasm', import.meta.url), '173b8815cd96'),
};
export const GROUND_MAKER = `${CORES.ground.version}.${CORES.rivers.version}`;
export const VALLEY_MAKER = CORES.valley.version;

const coreOf = (m: Maker) =>
  m === 'valley' || m === 'beech wood'
    ? CORES.valley
    : m.startsWith('river planet')
      ? CORES.planet
      : isRiver(m)
        ? CORES.rivers
        : CORES.ground;

export const groundHere = (onHere: () => void = () => {}, m: Maker = 'mars'): boolean => coreOf(m).here(onHere);
export const groundSoon = (m: Maker = 'mars') => coreOf(m).soon();

const asked = (m: Maker, points: ArrayLike<number> | null, f: (c: Core) => number | void): ArrayBuffer =>
  coreOf(m).ask(c => {
    if (points) {
      const at = c.room(points.length);
      new Float32Array(c.memory.buffer, at, points.length).set(points);
    }
    const status = f(c);
    if (typeof status === 'number') madeRecord(status, m);
    const at = c.at();
    return c.memory.buffer.slice(at, at + 4 * c.size());
  });

const of = (m: Maker) =>
  m === 'valley'
    ? 0
    : m === 'beech wood'
      ? 1
      : m === 'wide mars' || m === 'wide moon'
        ? 2 + WIDE.indexOf(m)
        : isRiver(m)
          ? Object.keys(RIVERS).indexOf(m)
          : m in OTHERS
            ? 4 + Object.keys(OTHERS).indexOf(m)
            : MAKERS.indexOf(m as Named);

const known = new Map<Maker, About>();

export function aboutPlace(m: Maker): About {
  let a = known.get(m);
  if (!a) {
    const v = new Float32Array(asked(m, null, c => c.about(of(m))));
    a = {
      shapes: v[0]!,
      dust: v[1]!,
      dustSent: [v[2]!, v[3]!, v[4]!],
      eye: [v[5]!, v[6]!, v[7]!],
      look: [v[8]!, v[9]!, v[10]!],
      fov: v[11]!,
      water: v.length > 12 && Number.isFinite(v[12]) ? v[12]! : null,
      hand: v[13] ?? 0,
      sun: v.length > 17 ? [v[15]!, v[16]!, v[17]!] : null,
    };
    known.set(m, a);
  }
  return a;
}

export const baseAt = (m: Maker, points: ArrayLike<number>): Float32Array =>
  new Float32Array(asked(m, points, c => c.base(of(m), points.length / 2)));

export function dryOrLevel(m: Maker, points: ArrayLike<number>): Float32Array {
  const { water } = aboutPlace(m), z = baseAt(m, points);
  return water === null ? z : z.map(x => Math.max(x, water));
}

export const groundAt = (m: Maker, points: ArrayLike<number>, sample: number): Float32Array =>
  new Float32Array(asked(m, points, c => c.ground(of(m), points.length / 2, sample)));

export const levelAt = (m: Maker, points: ArrayLike<number>): Float32Array =>
  new Float32Array(asked(m, points, c => c.level!(of(m), points.length / 2)));

export const BED = 6;
export const bedAt = (m: Maker, points: ArrayLike<number>, sample: number): Float32Array =>
  new Float32Array(asked(m, points, c => c.bed!(of(m), points.length / 2, sample)));

// source: makers/land/local-ground/rivers/src/door.rs (water)
export interface Stream {
  index: number;
  takes: V3;
  deep: V3;
  gravity: number;
  tension: number;
  rough: number;
  wind: number;
  paws: number;
  foam: number;
  depth: number;
  speed: number;
  way: number;
  at: [number, number];
  wide: number;
}
type V3 = [number, number, number];
const streams = new Map<Maker, Stream>();

export function streamOf(m: Maker): Stream {
  let s = streams.get(m);
  if (!s) {
    const v = [...new Float32Array(asked(m, null, c => c.water!(of(m))))];
    const at = (i: number): V3 => [v[i]!, v[i + 1]!, v[i + 2]!];
    s = {
      index: v[0]!,
      takes: at(1),
      deep: at(4),
      gravity: v[7]!,
      tension: v[8]!,
      rough: v[9]!,
      wind: v[10]!,
      paws: v[11]!,
      foam: v[12]!,
      depth: v[13]!,
      speed: v[14]!,
      way: v[15]!,
      at: [v[16]!, v[17]!],
      wide: v[18]!,
    };
    streams.set(m, s);
  }
  return s;
}

export const bankAt = (m: Maker, points: ArrayLike<number>): Float32Array =>
  new Float32Array(asked(m, points, c => c.bank!(of(m), points.length / 2)));

// source: makers/land/local-ground/rivers/src/door.rs
export interface RiverMaps {
  flow: Float32Array<ArrayBuffer>;
  wide: Float32Array<ArrayBuffer>;
  lace: Float32Array<ArrayBuffer>;
  beaten: Float32Array<ArrayBuffer>;
  open: Float32Array<ArrayBuffer>;
}

export const riverMaps = (m: Maker, n: number, sideM: number): RiverMaps => {
  const all = (f: (c: Core) => number | void) => new Float32Array(asked(m, null, f));
  const flow = all(c => c.flow!(of(m)));
  const side = flow[0]!;
  const dx = flow[1]!;
  const points = Float32Array.from(
    { length: 2 * side * side },
    (_, i) => i & 1 ? flow[3]! + Math.floor((i >> 1) / side) * dx : flow[2]! + (i >> 1) % side * dx,
  );
  return {
    flow,
    open: bankAt(m, points).filter((_, i) => i % 3 === 2).map(z => -z),
    wide: all(c => c.wide!(of(m), n, sideM)),
    lace: all(c => c.lace!()),
    beaten: all(c => c.beaten!(of(m))),
  };
};

export interface Waves {
  sides: number[];
  lives: number[];
  seeds: [number, number];
  list: Float32Array;
}

export function wavesOf(m: Maker): Waves {
  const v = new Float32Array(asked(m, null, c => c.waves!(of(m))));
  return {
    sides: [...v.slice(0, 4)],
    lives: [...v.slice(4, 8)],
    seeds: [v[8]!, v[9]!],
    list: v.slice(10),
  };
}

// source: makers/land/local-ground/rivers/src/water/waters.rs
export interface Drop {
  lip: V3;
  half: number;
  high: number;
  flow: number;
  speed: number;
  pull: number;
}

export function dropsOf(m: Maker): Drop[] {
  const v = new Float32Array(asked(m, null, c => c.beaten!(of(m)))).slice(48);
  return Array.from({ length: v.length / 8 }, (_, i) => {
    const o = 8 * i;
    const top = v[o + 3]!;
    return {
      lip: [v[o]!, v[o + 1]!, top],
      half: v[o + 2]!,
      high: top - v[o + 4]!,
      speed: v[o + 5]!,
      flow: v[o + 6]!,
      pull: v[o + 7]!,
    };
  });
}

export const fallOf = (m: Maker, places: ArrayLike<number>, seconds: number): Float32Array =>
  new Float32Array(asked(m, places, c => c.fall!(of(m), places.length / 3, seconds)));

export const lookOf = (m: Maker, points: ArrayLike<number>, sample: number, seconds: number, care: 0 | 1): Float32Array =>
  new Float32Array(asked(m, points, c => c.look!(of(m), points.length / 2, sample, seconds, care)));

export const netOf = (m: Maker, n: number, at: readonly [number, number], step: number, seconds: number): Float32Array =>
  new Float32Array(asked(m, null, c => c.net!(of(m), n, at[0], at[1], step, seconds)));

export const piecesIn = (m: Maker, l: number, box: readonly [number, number, number, number]): Uint32Array =>
  m === 'beech wood' ? new Uint32Array(0) : new Uint32Array(asked(m, null, c => c.pieces(of(m), l, ...box)));

export const handLaid = (m: Maker): Uint32Array =>
  aboutPlace(m).hand ? new Uint32Array(asked(m, null, c => c.hand!(of(m)))) : new Uint32Array(0);

export const skinOf = (m: Maker, shape: number, ways: ArrayLike<number>, across: number): Float32Array =>
  new Float32Array(asked(m, ways, c => c.skin(of(m), shape, ways.length / 3, across)));

export function castOf(m: Maker, shape: number, cells: number): { corners: Float32Array; index: Uint32Array } | null {
  if (coreOf(m) === CORES.valley) return null;
  const b = asked(m, null, c => c.cast!(of(m), shape, cells));
  const counts = new Uint32Array(b, 0, 2);
  const nv = counts[0]!;
  const nt = counts[1]!;
  return {
    corners: new Float32Array(b, 8, SKIN * nv),
    index: new Uint32Array(b, 8 + 4 * SKIN * nv, 3 * nt),
  };
}

export interface Wall {
  long: number;
  top: number;
  foot: number;
  course: Float32Array;
}
const wallsKnown = new Map<Maker, readonly Wall[]>();
const WALL = 69;

export function wallsOf(m: Maker): readonly Wall[] {
  if (m !== 'valley' && !(isRiver(m) && m.startsWith('falls'))) return [];
  let w = wallsKnown.get(m);
  if (!w) {
    const v = new Float32Array(asked(m, null, c => c.walls!(of(m))));
    w = Array.from({ length: v.length / WALL }, (_, k) => ({
      long: v[k * WALL]!,
      top: v[k * WALL + 1]!,
      foot: v[k * WALL + 2]!,
      course: v.slice(k * WALL + 3, (k + 1) * WALL),
    }));
    wallsKnown.set(m, w);
  }
  return w;
}

export const WALL_POINT = 7;
export const wallAt = (
  m: Maker, k: number, s0: number, z0: number, ds: number, dz: number, ns: number, nz: number, sample: number,
): Float32Array =>
  new Float32Array(asked(m, null, c => c.wall!(...(isRiver(m) ? [of(m)] : []), k, s0, z0, ds, dz, ns, nz, sample)));

// source: makers/land/local-ground/valley/src/things.rs
export const ROW = 16;
export const woodThings = (): Float32Array => new Float32Array(asked('beech wood', null, c => c.things!()));
export const woodBunches = (what: number, shape: number, size: number): Float32Array =>
  new Float32Array(asked('beech wood', null, c => c.bunches!(what, shape, size)));

export function woodMesh(what: number, number: number, level: number): {
  index: Uint32Array<ArrayBuffer>;
  words: Uint32Array<ArrayBuffer>;
} {
  const w = new Uint32Array(asked('beech wood', null, c => c.made!(what, number, level)));
  const n = w[0]!;
  return { index: w.slice(1, 1 + n), words: w.slice(1 + n) };
}

export interface Tuft {
  x: number;
  y: number;
  z: number;
  turn: number;
  high: number;
  green: number;
  tone: number;
  own: number;
}

export function tuftsIn(m: Maker, box: readonly [number, number, number, number], thin: number): Tuft[] {
  if (m !== 'valley') return [];
  const v = new Float32Array(asked(m, null, c => c.tufts!(...box, thin)));
  return Array.from({ length: v.length / 8 }, (_, i) => {
    const o = 8 * i;
    return {
      x: v[o]!,
      y: v[o + 1]!,
      z: v[o + 2]!,
      turn: v[o + 3]!,
      high: v[o + 4]!,
      green: v[o + 5]!,
      tone: v[o + 6]!,
      own: v[o + 7]!,
    };
  });
}
