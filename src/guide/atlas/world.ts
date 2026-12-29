/**
 * A world of the atlas as a scene: its suns, itself, what it circles and what circles it, from the numbers of its record. Its ground, air, sea and weather are the engine's own for such
 * numbers. What a record says in words, its bold idea, its life and its builders, is not shown: nothing makes that yet.
 */
import type { CameraState } from '../../core/camera';
import { mat3ToQuat } from '../../core/camera';
import { PC_PER_KM, childFrame, convert, convertVector } from '../../core/frames';
import type { V3 } from '../../core/sunlight';
import type { Gases, Planet } from '../../kinds/planet/living/record';
import { livingSphere } from '../../kinds/planet/living/scenes';
import { AU_M, SUN_RADIUS_M, systemFrames, type BodyScene, type Sphere } from '../../engine/body/scene';
import { MILKY_WAY_KPC_PER_UNIT, SUN_POSITION, galacticDirection } from '../../makers/galaxy/milky-way';
import { flightFrames, sceneFrame } from '../../universe/scene-frames';
import type { Moment } from '../../universe/clock';
import { GROUND } from './colours';
import { RE, gravity } from './laws';
import type { World } from './record';

/** What a scene needs of a record: bodies.json holds it for every world, so that a list, a link or a picture opens one without the whole atlas. */
export type Bodies = Pick<World, 'id' | 'name' | 'title' | 'seed' | 'body' | 'stars' | 'host' | 'moons' | 'rings' | 'air' | 'T' | 'liquid'> & { look: { sky: string[]; /** Its ground by name; the colour is in colours.ts. */ ground: string } };
export const bodiesOf = ({ id, name, title, seed, body, stars, host, moons, rings, air, T, liquid, look }: World): Bodies => ({ id, name, title, seed, body, stars, ...host ? { host } : {}, moons, rings, air, T, liquid, look: { sky: look.sky, ground: look.ground } });

const GASES: Readonly<Record<string, keyof Gases>> = { CO2: 'co2', O2: 'o2', CH4: 'ch4', H2: 'h2', He: 'he', SO2: 'so2' };
/** Why a world of the atlas is no scene yet, or null: a cloud, a ring or a built thing has no ball to go to, some have no star, and a black hole in place of a star is made another way. */
export const missing = (w: Bodies): string | null => !['planet', 'moon', 'giant', 'small'].includes(w.body.kind) ? 'no ball' : !w.stars.length ? 'no star' : w.stars.some(s => /hole/.test(s.kind)) ? 'a black hole' : null;

/** The engine's record of the same planet. */
export function planetOf(w: Bodies): Planet {
  const { body: b, air } = w, has = (t: string) => w.look.sky.includes(t), sea = ['water', 'brine', 'ammonia-water'].includes(w.liquid.what), giant = b.kind === 'giant';
  const gases: Gases = {}; for (const [k, v] of Object.entries(air.mix)) if (GASES[k]) gases[GASES[k]] = v;
  const pressure = giant ? 1e5 : air.p * 1e5, tar = (air.mix.CH4 ?? 0) > .002, dust = has('dust') || !sea || w.liquid.cover < .15;
  // From sRGB to light sent back, as Planet.ground has it.
  const named = GROUND[w.look.ground], ground = named && named.map(c => { const v = c / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }) as [number, number, number] | undefined;
  return { ...!giant && ground ? { ground } : {}, seed: w.seed, gravity: gravity(b.mass, b.radius), age: b.age, water: giant || !sea ? 0 : w.liquid.cover, warmth: w.T + 273.15, pressure, gases,
    haze: giant || pressure < 50 ? 0 : tar || has('haze') ? .4 : has('dust') ? .5 : has('mist') ? .25 : .1, hazeKind: tar ? 'tar' : dust ? 'dust' : 'salt', day: b.day * 3600, tilt: b.tilt * Math.PI / 180, ...giant ? { giant: true } : {}, ...b.locked ? { still: true } : {} };
}
export function atlasScene(w: Bodies, time: Moment, id = `atlas-${w.id}`): BodyScene {
  const why = missing(w); if (why) throw new RangeError(`${w.name}: ${why}`);
  const pc = 5.2, dir = galacticDirection(140, 24), k = pc / (1e3 * MILKY_WAY_KPC_PER_UNIT), far = w.stars[0]!.far * AU_M, at: V3 = [far, 0, 0], radiusM = w.body.radius * RE;
  const beside = (d: number, turn: number): V3 => [at[0] - Math.cos(turn) * d, Math.sin(turn) * d, .05 * d];
  const suns = w.stars.map((s, i): Sphere => ({ id: `sun ${'abc'[i] ?? i}`, position: i ? [0, s.far * AU_M, 0] : [0, 0, 0], radiusM: SUN_RADIUS_M * Math.sqrt(s.lum) / (s.teff / 5772) ** 2, temperatureK: s.teff }));
  const world = livingSphere(planetOf(w), 'world', at, radiusM); world.albedo = w.body.albedo;
  const rings = (r: number): Sphere['ring'] => ({ inner: 1.25 * r, outer: 2.27 * r, depth: 1.1, ice: .93, seed: w.seed % 1000, kelvin: 95 });
  if (w.rings) world.ring = rings(radiusM);
  const spheres: Sphere[] = [...suns, world, ...w.moons.map((m, i): Sphere => ({ id: i ? `moon ${i + 1}` : 'moon', position: beside(m.far * 1e6, .93 + 1.7 * i), radiusM: m.radius * RE, temperatureK: 0, albedo: .12, spin: { pole: [0, 0, 1], periodS: 2.36e6 } }))];
  // What it circles; one that glows by itself is a star to the engine.
  if (w.host) { const r = w.host.radius * RE; spheres.push({ id: 'host', position: beside(w.host.far * 1e6, 2.2), radiusM: r, ...(w.host.glow ?? 0) > 600 ? { temperatureK: w.host.glow! } : { temperatureK: 0, albedo: .4, spin: { pole: [0, 0, 1] as V3, periodS: 38000 } }, ...w.host.rings ? { ring: rings(r)! } : {} }); }
  const frame = childFrame(sceneFrame(MILKY_WAY_KPC_PER_UNIT), { id, kind: 'system', unitPc: PC_PER_KM / 1e3, offset: SUN_POSITION.map((x, i) => x + dir[i]! * k) as V3, radius: Math.max(40 * AU_M, 3 * far) });
  return { frame, detailed: 1, time, spheres };
}
const unit = (v: readonly number[]): V3 => { const l = Math.hypot(...v); return v.map(x => x / l) as V3; }, cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** From the sunlit side, three of its radii away. */
export function atlasCamera(scene: BodyScene, kpcPerUnit: number): Partial<CameraState> {
  const frames = flightFrames(kpcPerUnit, systemFrames(scene)), w = scene.spheres.find(s => s.id === 'world')!, t = 40 * Math.PI / 180, out = unit([-Math.cos(t), -Math.sin(t), .25]), wide = 3.2 * (w.ring ? w.ring.outer : w.radiusM);
  const eye = w.position.map((x, i) => x + out[i]! * wide) as V3, turned = (v: V3) => unit(convertVector(v, scene.frame, frames.scene)), back = turned(out), right = unit(cross(turned([0, 0, 1]), back));
  const at = { frame: scene.frame, cell: [0, 0, 0] as V3, offset: eye }, flyPos = [...convert(at, frames.scene).offset] as V3;
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: mat3ToQuat([...right, ...cross(back, right), ...back]), flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
