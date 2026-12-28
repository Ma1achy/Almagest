import { madeRecord } from '../../../core/loading/maker-request';
// source: cloud/sea-islands planet-ocean/src/isle
import { asked, type Sea } from '../alien/genomes/sea.ts';
import type { LaidMaker, LaidMaterial, LaidScene, Vector3 } from '../../shared/laid/scene';
import type { Lamp } from '../../../core/physics/light/emission/lamp';
import { type Reader, SUN, dressed, livesOf, put, reader, seasCore, type SeaLife } from './core';

export const ISLES = [
  'air', 'shore', 'below', 'group', 'storm', 'cave', 'night', 'close-quill', 'close-root', 'sinking',
  'raft', 'bog', 'old', 'leaning', 'old-below', 'line', 'side', 'split', 'cross', 'swell',
] as const;
export type IsleView = typeof ISLES[number];
export type IsleId = `isle-${IsleView}`;
export const ISLE_IDS = ISLES.map((v): IsleId => `isle-${v}`);
export const isIsle = (id: string): id is IsleId => (ISLE_IDS as readonly string[]).includes(id);
export const isleOf = (id: IsleId): IsleView => id.slice(5) as IsleView;
// source: makers/life/alien-seas/rust/planet-ocean/src/alien/world.rs (anadyne), makers/life/alien-seas/rust/planet-ocean/src/isle/views.rs
export const ISLE_WORLD = {
  seed: 4417,
  radiusM: 6.9e6,
  gravity: 9,
  star: 4900,
  flux: 1240,
  dayS: 1.35 * 86400,
  pressure: 1.4e5,
  warmth: 294,
} as const;
const SKY: Record<IsleView, readonly [elDeg: number, azDeg: number, gain?: number]> = {
  air: [33, 175],
  shore: [12, 288],
  below: [48, 270],
  group: [9, 128],
  storm: [13, 128],
  cave: [83, 60],
  night: [36, 70, 8e-8],
  'close-quill': [52, 235],
  'close-root': [52, 235],
  sinking: [8, 226],
  raft: [17, 100],
  bog: [14, 95],
  old: [19, 120],
  leaning: [15, 200],
  'old-below': [46, 200],
  line: [30, 230],
  side: [56, 235],
  split: [50, 225],
  cross: [32, 235],
  swell: [14, 150],
};
export const isleSky = (v: IsleView): { el: number; az: number; gain: number } => {
  const [el, az, gain = 1] = SKY[v];
  return { el, az, gain };
};

const paint = (c: Vector3): number => c.reduce((n, v) => 256 * n + Math.round(255 * Math.sqrt(Math.min(Math.max(v, 0), 1))), 0);
export interface IsleScene extends LaidScene { life: SeaLife }

export function afloat(r: Reader): IsleScene {
  const head = { eye: r.three(), azimuthDeg: r.one(), pitchDeg: r.one(), fovDeg: r.one(), light: r.one() };
  r.one();
  r.one();
  r.one();
  const life: SeaLife = { ...head, ...livesOf(r) };
  const laid = dressed(life);
  const materials: LaidMaterial[] = [...laid.materials];
  r.list(() => {
    const row = r.word();
    const body = r.word();
    const seed = r.word();
    const all = Array.from({ length: 11 }, () => r.three());
    materials[row] = { kind: 72, refl: all[0]!, raw: [body, seed, ...all.map(paint)] };
    materials[row + 1] = { kind: 4, refl: [0.02, 0.02, 0.02], rough: 0.03, f0: 0.02 };
  });
  return { ...laid, materials, life };
}

const made = new Map<string, IsleScene>();

export function isleScene(view: IsleView, maxErrorPx = 0.5): IsleScene {
  const key = `${view} ${maxErrorPx}`;
  const had = made.get(key);
  if (had) return had;
  seasCore.drop();
  const json = seasCore.ask(c => {
    const n = madeRecord(c.isle_conditions(put(c, view), maxErrorPx), 'isle conditions');
    return new TextDecoder().decode(new Uint8Array(c.memory.buffer, c.at(), n).slice());
  });
  const sea = json ? JSON.parse(json) as Sea : null;
  const swim = sea ? asked(sea, 0) : '';
  const fly = sea ? asked({ ...sea, depth: 2 }, 0) : '';
  const words = seasCore.ask(c => {
    const n = madeRecord(c.isle_life(put(c, `${view}\n.\n${swim}\n.\n${fly}`), maxErrorPx), 'isle life');
    return new Uint32Array(c.memory.buffer, c.at(), n).slice();
  });
  const scene = afloat(reader(words));
  made.clear();
  made.set(key, scene);
  return scene;
}

export const isleLamps = ({ embers, light }: SeaLife): Lamp[] => embers.map(e => ({
  p: e.p,
  r: e.r,
  i: [e.i[0] * SUN * light, e.i[1] * SUN * light, e.i[2] * SUN * light],
}));

export const isleMaker: LaidMaker<{ isle: IsleView }> = {
  version: `isles-${seasCore.version}`,
  scene: a => isleScene(a.isle),
};

const held = new WeakMap<object, IsleView>();
const onLand = <T>(
  view: IsleView,
  fn: (c: Parameters<Parameters<typeof seasCore.ask>[0]>[0]) => T,
): T => seasCore.ask(c => {
  if (held.get(c) !== view) {
     madeRecord(c.isle_land(put(c, view)), 'isle land');
    held.set(c, view);
  }
  return fn(c);
});

export const isleHigh = (view: IsleView, xM: number, yM: number): number => onLand(view, c => {
  const heightM = c.isle_high(xM, yM);
  if (Number.isNaN(heightM)) madeRecord(-2, 'isle high');
  return heightM;
});

export function isleCamera(view: IsleView): { eye: Vector3; look: Vector3; fov: number } {
  return seasCore.ask(c => {
     madeRecord(c.isle_land(put(c, view)), 'isle land');
    held.set(c, view);
    const raw = new Float32Array(c.memory.buffer, c.at(), 6);
    const x = raw[0]!;
    const y = raw[1]!;
    const z = raw[2]!;
    const azRad = raw[3]! * Math.PI / 180;
    const pitchRad = raw[4]! * Math.PI / 180;
    const fov = raw[5]!;
    return {
      eye: [x, y, z],
      look: [
        x + 10 * Math.cos(azRad) * Math.cos(pitchRad),
        y + 10 * Math.sin(azRad) * Math.cos(pitchRad),
        z + 10 * Math.sin(pitchRad),
      ],
      fov,
    };
  });
}
