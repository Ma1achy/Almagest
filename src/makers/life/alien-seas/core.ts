import { madeRecord } from '../../../core/loading/maker-request';
// source: cloud/alien-seas-2 planet-ocean/src/alien
import { asked, type Sea } from '../alien/genomes/sea.ts';
import type { LaidCopy, LaidMaker, LaidMaterial, LaidMesh, LaidScene, Vector3 } from '../../built/craft/laid/scene';
import type { Lamp } from '../../../core/physics/light/lamp';
import { wasmCore } from '../../../core/loading/wasm';
import { SEA_PLACES, type SeaPlace, type SeaView, lampStands, seaSeen } from './places';

interface Core {
  memory: WebAssembly.Memory;
  room(n: number): number;
  at(): number;
  conditions(n: number): number;
  life(n: number, maxErrorPx: number): number;
  isle_conditions(n: number, maxErrorPx: number): number;
  isle_life(n: number, maxErrorPx: number): number;
  all_sea_life(n: number, maxErrorPx: number): number;
  isle_land(n: number): number;
  isle_high(xM: number, yM: number): number;
  sea_facts(n: number): number;
  sea_land(n: number): number;
  sea_high(xM: number, yM: number): number;
  sea_tone(xM: number, yM: number, zM: number, slopeX: number, slopeY: number, footprintM: number): number;
  sea_rock(n: number): number;
  all_sea_facts(n: number): number;
}
export const seasCore = wasmCore<Core>('alien seas', () => new URL('./core.wasm', import.meta.url), '2e8f1a205b97');
export const SEAS = SEA_PLACES;
export type { SeaPlace };
// source: makers/life/alien-seas/rust/planet-ocean/src/alien/life.rs
export interface Skin {
  a: Vector3;
  b: Vector3;
  thru: Vector3;
  glow: Vector3;
  turf: Vector3;
  marks: number;
  more: readonly number[];
}
export interface SeaShape {
  nv: number;
  nt: number;
  p: Float32Array;
  n: Float32Array;
  q: Float32Array;
  rest: Float32Array;
  f: Uint32Array;
  h: Uint32Array;
}
export interface SeaCopy { mesh: number; luck: number; tone: number; glow: number; m: number[] }
export interface SeaLife {
  eye: Vector3;
  azimuthDeg: number;
  pitchDeg: number;
  fovDeg: number;
  light: number;
  hides: Skin[];
  meshes: SeaShape[];
  copies: SeaCopy[];
  embers: { p: Vector3; r: number; i: Vector3 }[];
}

export const put = (core: Core, text: string): number => {
  const bytes = new TextEncoder().encode(text);
  const to = core.room(bytes.length);
  new Uint8Array(core.memory.buffer, to, bytes.length).set(bytes);
  return bytes.length;
};

export function seaLife(name: SeaPlace, maxErrorPx = 0.35): SeaLife {
  seasCore.drop();
  const [json, tries] = seasCore.ask(c => {
    const n = madeRecord(c.conditions(put(c, name)), 'conditions');
    return new TextDecoder().decode(new Uint8Array(c.memory.buffer, c.at(), n).slice());
  }).split('\n') as [string, string];
  const lines = asked(JSON.parse(json) as Sea, Number(tries));
  const words = seasCore.ask(c => {
    const n = madeRecord(c.life(put(c, `${name}\n${lines}`), maxErrorPx), 'life');
    return new Uint32Array(c.memory.buffer, c.at(), n).slice();
  });
  const r = reader(words);
  const head = { eye: r.three(), azimuthDeg: r.one(), pitchDeg: r.one(), fovDeg: r.one(), light: r.one() };
  return { ...head, ...livesOf(r) };
}

export interface Reader {
  word(): number;
  one(): number;
  three(): Vector3;
  floats(n: number): Float32Array;
  ints(n: number): Uint32Array;
  list<T>(make: () => T): T[];
}

export function reader(words: Uint32Array<ArrayBuffer>): Reader {
  const floats = new Float32Array(words.buffer);
  let i = 0;
  const one = () => floats[i++]!;
  return {
    word: () => words[i++]!,
    one,
    three: () => [one(), one(), one()],
    floats: n => floats.slice(i, i += n),
    ints: n => words.slice(i, i += n),
    list: make => {
      const n = words[i++]!;
      const out: ReturnType<typeof make>[] = [];
      for (let k = 0; k < n; k++) out.push(make());
      return out;
    },
  };
}

export function livesOf(r: Reader): Pick<SeaLife, 'hides' | 'meshes' | 'copies' | 'embers'> {
  const hides = r.list((): Skin => ({
    a: r.three(),
    b: r.three(),
    thru: r.three(),
    glow: r.three(),
    turf: r.three(),
    marks: r.one(),
    more: Array.from({ length: 12 }, r.one),
  }));
  const meshes = r.list((): SeaShape => {
    const nv = r.word();
    const nt = r.word();
    return {
      nv,
      nt,
      p: r.floats(3 * nv),
      n: r.floats(3 * nv),
      q: r.floats(4 * nv),
      rest: r.floats(3 * nv),
      f: r.ints(3 * nt),
      h: r.ints(nt),
    };
  });
  const copies = r.list((): SeaCopy => ({
    mesh: r.word(),
    luck: r.word(),
    tone: r.one(),
    glow: r.one(),
    m: Array.from({ length: 12 }, r.one),
  }));
  return { hides, meshes, copies, embers: r.list(() => ({ p: r.three(), r: r.one(), i: r.three() })) };
}

export const SUN = 19.6;

const two = (a: number, most: number, b: number, most2: number): number => {
  const k = (v: number, m: number) => Math.round(4095 * Math.sqrt(Math.min(Math.max(v, 0), m) / m));
  return 4096 * k(a, most) + k(b, most2);
};

const skin = (h: Skin, light: number): LaidMaterial => {
  const [size, much, grain, deep, shine, width, clear, dust, cups, under, scar, soft] = h.more as [
    number, number, number, number, number, number, number, number, number, number, number, number,
  ];
  const built = h.marks >= 6;
  return {
    kind: 71,
    refl: h.a,
    raw: [
      h.marks,
      ...h.a,
      ...h.b,
      ...h.thru,
      ...(built ? h.turf : h.glow.map(v => v * SUN * light)),
      two(size, 2, much, 1),
      two(grain, 0.5, deep, 1),
      two(shine, 0.5, width, 1),
      two(clear, 1, dust, 1),
      two(cups, 0.1, under, 1),
      two(scar, 1, soft, 1),
    ],
  };
};

const made = new Map<string, LaidScene & { life: SeaLife }>();

export function seaScene(name: SeaPlace): LaidScene & { life: SeaLife } {
  const had = made.get(name);
  if (had) return had;
  const life = seaLife(name);
  const scene = { life, ...dressed(life) };
  if (made.size > 1) made.delete(made.keys().next().value!);
  made.set(name, scene);
  return scene;
}

export function dressed(life: SeaLife): LaidScene {
  const meshes: LaidMesh[] = [];
  const copies: LaidCopy[] = [];
  life.meshes.forEach((shape, k) => {
    const all = [...new Set(shape.h)];
    const stand = life.copies.filter(c => c.mesh === k);
    if (!stand.length) return;
    for (let g = 0; g < all.length; g += 6) {
      const mine = new Set(all.slice(g, g + 6));
      const whole = all.length <= 6;
      const tris = Array.from({ length: shape.nt }, (_, t) => t).filter(t => whole || mine.has(shape.h[t]!));
      if (!tris.length) continue;
      const t = new Float32Array(3 * shape.nv);
      const c = new Float32Array(3 * shape.nv);
      for (let v = 0; v < shape.nv; v++) {
        t[3 * v] = shape.q[4 * v]!;
        t[3 * v + 1] = shape.q[4 * v + 1]!;
        t[3 * v + 2] = shape.q[4 * v + 2]!;
        const shade = DARK + (1 - DARK) * Math.min(Math.max(shape.q[4 * v + 3]!, 0), 1);
        c.fill(shade, 3 * v, 3 * v + 3);
      }
      const f = whole
        ? shape.f
        : Uint32Array.from(tris.flatMap(q => [shape.f[3 * q]!, shape.f[3 * q + 1]!, shape.f[3 * q + 2]!]));
      const m = whole ? shape.h : Uint32Array.from(tris, q => shape.h[q]!);
      const mesh = meshes.push({ corners: shape.nv, triangles: tris.length, p: shape.p, n: shape.n, t, c, f, m }) - 1;
      for (const s of stand) {
        const glow = 0.5 * Math.min(Math.max(s.glow, 0.2), 1.9);
        const tone = Math.min(Math.max((s.tone - 0.4) / 1.2, 0), 1);
        copies.push({ mesh, m: s.m, tint: [glow * 2 * tone, glow, glow * 2 * ((s.luck % 61) / 63)] });
      }
    }
  });
  return { meshes, copies, materials: life.hides.map(h => skin(h, life.light)) };
}

const DARK = 0.03;

export const eyeLamps = (view: SeaView): Lamp[] => {
  const { lamps, world } = seaSeen(view);
  const light = world.flux / 1361;
  return lamps.map((l): Lamp => {
    const { at, to } = lampStands(view, l);
    const band = (nm: number) => l.power * SUN * light * Math.max(1 + (1 - l.warm) * (nm - 550) / 180, 0.1);
    return {
      p: at,
      r: l.edge ? 0.03 : 0.2,
      i: [band(610), band(550), band(465)],
      casts: true,
      ...(l.edge && { cone: { to, hot: l.hot, edge: l.edge } }),
    };
  });
};

export const seaLamps = ({ embers, light }: SeaLife): Lamp[] => embers.map(e => ({
  p: e.p,
  r: e.r,
  i: [e.i[0] * SUN * light, e.i[1] * SUN * light, e.i[2] * SUN * light],
}));

export const seaMaker: LaidMaker<{ sea: SeaPlace }> = {
  version: `seas-${seasCore.version}`,
  scene: a => seaScene(a.sea),
};
