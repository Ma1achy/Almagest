/**
 * Islands that float on a sea because something holds them up (cloud/sea-islands, planet-ocean/src/isle whole, in Rust: core/), as each of their pictures had them: rock, sand, trees, what hangs below, and what swims and flies
 * beside them, by the generator of animals that the alien seas use (seas.ts). Sea, waves, clouds and light are the engine's. Imagined.
 */
import { asked, type Sea } from '../alien/old/life-core/sea.ts';
import type { LaidMaker, LaidMaterial, LaidScene, V3 } from '../craft/laid/scene';
import type { Lamp } from '../../engine/surface/lamps';
import { type Reader, SUN, dressed, livesOf, put, reader, seasCore, type SeaLife } from './seas';

export const ISLES = ['air', 'shore', 'below', 'group', 'storm', 'cave', 'night', 'close-quill', 'close-root', 'sinking', 'raft', 'bog', 'old', 'leaning', 'old-below', 'line', 'side', 'split', 'cross', 'swell'] as const;
export type IsleView = typeof ISLES[number];
/** The same as places of the engine (makers/alien/places.ts). */
export type IsleId = `isle-${IsleView}`;
export const ISLE_IDS = ISLES.map((v): IsleId => `isle-${v}`);
export const isIsle = (id: string): id is IsleId => (ISLE_IDS as readonly string[]).includes(id);
export const isleOf = (id: IsleId): IsleView => id.slice(5) as IsleView;
/** The world they float on, `anadyne` of makers/alien-seas/core/planet-ocean/src/alien/world.rs, and what the views say of its sky (makers/alien-seas/core/planet-ocean/src/isle/views.rs): light over that of its star, height and bearing of the star, degrees; wind, m/s. */
export const ISLE_WORLD = { seed: 4417, radiusM: 6.9e6, gravity: 9, star: 4900, flux: 1240, dayS: 1.35 * 86400, pressure: 1.4e5, warmth: 294 } as const;
const SKY: Record<IsleView, readonly [el: number, az: number, gain?: number]> = {
  air: [33, 175], shore: [12, 288], below: [48, 270], group: [9, 128], storm: [13, 128], cave: [83, 60], night: [36, 70, 8e-8], 'close-quill': [52, 235], 'close-root': [52, 235], sinking: [8, 226], raft: [17, 100], bog: [14, 95], old: [19, 120],
  leaning: [15, 200], 'old-below': [46, 200], line: [30, 230], side: [56, 235], split: [50, 225], cross: [32, 235], swell: [14, 150],
};
export const isleSky = (v: IsleView): { el: number; az: number; gain: number } => { const [el, az, gain = 1] = SKY[v]; return { el, az, gain }; };

const paint = (c: V3): number => c.reduce((n, v) => 256 * n + Math.round(255 * Math.sqrt(Math.min(Math.max(v, 0), 1))), 0);
export interface IsleScene extends LaidScene { life: SeaLife }
/** An answer of the core about things on a sea: its view, all lives, then the rows of the islands. */
export function afloat(r: Reader): IsleScene {
  const head = { eye: r.three(), azimuthDeg: r.one(), pitchDeg: r.one(), fovDeg: r.one(), light: r.one() }; r.one(); r.one(); r.one();
  const life: SeaLife = { ...head, ...livesOf(r) }, laid = dressed(life), materials: LaidMaterial[] = [...laid.materials];
  // Two rows of each island are not skins: its ground, and the rain pond on it.
  r.list(() => { const row = r.word(), body = r.word(), seed = r.word(), all = Array.from({ length: 11 }, () => r.three()); materials[row] = { kind: 72, refl: all[0]!, raw: [body, seed, ...all.map(paint)] }; materials[row + 1] = { kind: 4, refl: [0.02, 0.02, 0.02], rough: 0.03, f0: 0.02 }; });
  return { ...laid, materials, life };
}
const made = new Map<string, IsleScene>();
/** `err`: pixels of a picture 1920 wide that a shape may be off by; the makers' own 0.5. */
export function isleScene(v: IsleView, err = 0.5): IsleScene {
  const key = `${v} ${err}`, had = made.get(key); if (had) return had;
  seasCore.drop(); // as `seaLife` does
  const json = seasCore.ask(c => { const n = c.isle_conditions(put(c, v), err); return new TextDecoder().decode(new Uint8Array(c.memory.buffer, c.at(), n).slice()); }), sea = json ? JSON.parse(json) as Sea : null;
  const swim = sea ? asked(sea, 0) : '', fly = sea ? asked({ ...sea, depth: 2 }, 0) : '';
  const w = seasCore.ask(c => { const n = c.isle_life(put(c, `${v}\n.\n${swim}\n.\n${fly}`), err); return new Uint32Array(c.memory.buffer, c.at(), n).slice(); }), r: Reader = reader(w);
  const s = afloat(r); made.clear(); made.set(key, s); return s;
}
export const isleLamps = ({ embers, light }: SeaLife): Lamp[] => embers.map(e => ({ p: e.p, r: e.r, i: e.i.map(x => x * SUN * light) as unknown as V3 }));
export const isleMaker: LaidMaker<{ isle: IsleView }> = { version: `isles-${seasCore.version}`, scene: a => isleScene(a.isle) };

/** The land of a view alone, asked point by point. A core that broke has forgotten which it held. */
const held = new WeakMap<object, IsleView>();
const onLand = <T>(v: IsleView, f: (c: Parameters<Parameters<typeof seasCore.ask>[0]>[0]) => T): T => seasCore.ask(c => { if (held.get(c) !== v) { c.isle_land(put(c, v)); held.set(c, v); } return f(c); });
/** Height of the islands' top over the sea, m; -260 off them. */
export const isleHigh = (v: IsleView, x: number, y: number): number => onLand(v, c => c.isle_high(x, y));
export function isleCamera(v: IsleView): { eye: V3; look: V3; fov: number } {
  return seasCore.ask(c => { c.isle_land(put(c, v)); held.set(c, v); const [x, y, z, az, pitch, fov] = new Float32Array(c.memory.buffer, c.at(), 6).slice() as unknown as [number, number, number, number, number, number], a = az * Math.PI / 180, p = pitch * Math.PI / 180; return { eye: [x, y, z], look: [x + 10 * Math.cos(a) * Math.cos(p), y + 10 * Math.sin(a) * Math.cos(p), z + 10 * Math.sin(p)], fov }; });
}
