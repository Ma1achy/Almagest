import { noteFault } from '../../core/workers/spawn';
import { succeeded } from '../../core/result';
import { type Loading } from '../../core/loading/held-file';
import { ALIEN_SYSTEMS, type AlienSystem, REEF_SYSTEMS, UNLISTED_SYSTEMS } from '../../session/worlds/design/alien-systems';
import { alienCamera, alienWorld } from '../../session/worlds/design/alien-worlds';
import { ATLAS } from '../../guide/atlas';
import { auroraWorlds } from '../../kinds/cosmos/aurora/planet-views';
import { cameraQuaternionFromRows, facingRows } from '../../engine/render/camera/flight/orientation';
import { unit } from '../../core/math/vec';
import { localPose, placeWorld } from '../../kinds/land/planet/land/local-view';
import { type CameraState } from '../../engine/render/camera/flight/state';
import { convert, convertVector } from '../../core/physics/frames/coordinates';
import { inFrame, standing } from '../../core/physics/frames/stand';
import { AGE_CASTS, AGE_NAMES, ELSE_CASTS, ageCamera, ageWorld } from './cast-worlds';
import { FUNGI_IDS } from '../../makers/life/flora/fungi';
import { townSoon } from '../../makers/life/flora/forest/town';
import { LIVING_ALONE } from '../../makers/life/flora/sites/all';
import { SMALL_IDS } from '../../makers/life/fauna/small/pictures';
import { MAKERS as STONY, groundSoon, type Maker as StonyId } from '../../makers/land/local-ground/core';
import { EFFECTS, type Effect } from '../../makers/land/local-ground/effects/index';
import { recordedPlace, type Kept } from '../../makers/land/local-ground/kept';
import { isLiving, type Maker } from '../../makers/land/local-ground/makers';
import { direction } from '../../core/math/geometry/cube';
import type { Vector3 } from '../../core/physics/light/sunlight';
import { WORLDS } from '../../makers/land/planet-sites/living/record';
import { systemFrames, type BodyScene } from '../../engine/simulate/worlds/scene';
import { moonBefore } from '../../engine/simulate/worlds/light/eclipse';
import { flightFrames } from '../../universe/time/scene-frames';
import type { Moment } from '../../universe/time/clock';

export interface Named<T = BodyScene> { id: string; name: string;   soon(): Loading; make(time: Moment): T;   up(scene: BodyScene): Vector3; camera(scene: BodyScene, kpcPerUnit: number): Partial<CameraState> }
const big = (s: string) => s[0]!.toUpperCase() + s.slice(1).replaceAll('-', ' '), called = (s: string) => s.replaceAll(' ', '-');
const RAD = Math.PI / 180;
export { oldLight, STONY_SUNS } from '../../kinds/land/planet/land/local-view';

function placeCamera(scene: BodyScene, maker: Maker, kpcPerUnit: number, effect?: string, seen?: Kept): Partial<CameraState> {
  const known = systemFrames(scene), frames = flightFrames(kpcPerUnit, known), { ground } = known.solid[0]!;
  const radiusM = scene.spheres.find(s => s.id === 'world')!.radiusM;
  const kept = seen ?? (effect ? lookOf(EFFECTS[effect]!, recordedPlace(maker)) : recordedPlace(maker));
  const { eyeM, look } = localPose(scene, ground, radiusM, kept);
  const at = { frame: ground, cell: [0, 0, 0] as Vector3, offset: eyeM };
  const flyPos = convert(at, frames.scene).offset;
  const rows = facingRows(convertVector(look.fwd, scene.frame, frames.scene), convertVector(look.up, scene.frame, frames.scene));
  return { mode: 'fly', flyPos, place: { at, flyPos: [...flyPos] }, flyQuat: cameraQuaternionFromRows(rows.flat()), fovYDeg: look.fov, flyBankRad: 0, flyVel: [0, 0, 0], aim: undefined };
}
// source: cloud/planet-effects shots.rs set
const lookOf = (e: Effect, place: Kept, k: Kept = { ...place, ...e.from }): Kept => e.tall !== undefined ? { ...k, eye: [k.eye[0], k.eye[1], e.curtains?.highM ?? k.eye[2]], look: [k.look[0], k.look[1], (e.curtains?.highM ?? k.eye[2]) + Math.tan(e.tall * RAD) * Math.hypot(k.look[0] - k.eye[0], k.look[1] - k.eye[1])], fov: e.fov ?? k.fov } : ({ ...k, look: [k.look[0], k.look[1], k.look[2] + (e.up ?? 0) * Math.hypot(k.look[0] - k.eye[0], k.look[1] - k.eye[1], k.look[2] - k.eye[2])], fov: e.fov ?? k.fov });
// source: cloud/many-suns wood.rs floor
const UNDER_CRESCENT = { id: 'eclipse-wood', name: 'Crescents of light under trees', on: 'p-oakwood', moon: [1.045, 0.36, 0.24], ahead: 1, down: 0.55 } as const;
function crescentWood(time: Moment): BodyScene {
  const scene = placeWorld(UNDER_CRESCENT.id, UNDER_CRESCENT.on, time), eye = eyeOfM(scene, UNDER_CRESCENT.on);
  return { ...scene, seenIn: 'eye', spheres: [...scene.spheres, moonBefore(eye, scene.spheres[0]!, upOver(scene), UNDER_CRESCENT.moon)] };
}
const floorOf = (k: Kept): Kept => { const d = [k.look[0] - k.eye[0], k.look[1] - k.eye[1]], l = Math.hypot(d[0]!, d[1]!), { ahead, down } = UNDER_CRESCENT; return { ...k, look: [k.eye[0] + d[0]! / l * ahead, k.eye[1] + d[1]! / l * ahead, k.eye[2] - down] }; };
const eyeOfM = (scene: BodyScene, maker: Maker): Vector3 => { const { ground } = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!, k = recordedPlace(maker), up = direction(...k.at), at = inFrame(standing(up, 0), k.eye as Vector3).map((x, i) => x + up[i]! * (scene.spheres.find(s => s.id === 'world')!.radiusM + k.level)) as Vector3; return [...convert({ frame: ground, cell: [0, 0, 0], offset: at }, scene.frame).offset] as Vector3; };
const effect = (n: string, e: Effect): Named => { const id = `effect-${n}`; return { id, name: e.name, soon: () => isLiving(e.on) ? Promise.resolve(succeeded(undefined)) : groundSoon(e.on as StonyId), make: t => placeWorld(id, e.on, t, n), up: upOver, camera: (s, k) => placeCamera(s, e.on, k, n) }; };
const place = (kind: 'place' | 'ground' | 'fungi' | 'green' | 'small', m: Maker, soon: () => Loading, plain: string = m): Named => { const id = `${kind}-${called(plain)}`; return { id, name: big(plain), soon, make: t => placeWorld(id, m, t), up: upOver, camera: (s, k) => placeCamera(s, m, k) }; };

const upOver = (scene: BodyScene): Vector3 => { const { ground } = systemFrames(scene).solid.find(s => s.ground.id.endsWith('/world/ground'))!, p = scene.spheres.find(s => s.id === 'world')!.land?.place; return unit(convertVector([...direction(...p?.at ?? [0, 0.31, 0.27] as const)] as Vector3, ground, scene.frame)); };
const imagined = (a: AlienSystem): Named => ({ id: a.id, name: a.name, soon: a.soon, make: t => { const s = alienWorld(a.view, t); return { ...s, ...a.sensed && { sensed: a.sensed }, frame: { ...s.frame, id: a.id } }; }, up: upOver, camera: (s, k) => alienCamera(s, a.view, k) });
export const NAMED: readonly Named<BodyScene | null>[] = [
  ...([
    ...[...ALIEN_SYSTEMS, ...REEF_SYSTEMS].map(imagined),
    ...[...AGE_CASTS, ...ELSE_CASTS].map((c): Named<BodyScene | null> => ({ id: `age-${c}`, name: AGE_NAMES[c], soon: c.startsWith('ossar') ? townSoon : async () => succeeded(undefined), make: () => {
      const scene = ageWorld(c);
      if (scene.ok) return scene.value;
      noteFault(`No land for '${scene.error.cast}'. Leaving it out.`);
      return null;
    }, up: upOver, camera: (s, k) => ageCamera(s, c, k) })),
    ...LIVING_ALONE.map(m => place('place', m, async () => succeeded(undefined))),
    ...STONY.map(m => place('ground', m, () => groundSoon(m as StonyId))),
    ...FUNGI_IDS.map(m => place(m.startsWith('m-') ? 'green' : 'fungi', m, async () => succeeded(undefined), m.slice(2))),
    ...SMALL_IDS.map((m): Named => { const p = place('small', m, async () => succeeded(undefined), m.slice(2)); return { ...p, name: `Small animals: ${m.slice(2).replaceAll('-', ' ')}`, make: t => ({ ...p.make(t), seenIn: 'eye' }) }; }),
    ...Object.entries(EFFECTS).map(([n, e]) => effect(n, e)),
    ...auroraWorlds(WORLDS),
    { id: UNDER_CRESCENT.id, name: UNDER_CRESCENT.name, soon: async () => succeeded(undefined), make: crescentWood, up: upOver, camera: (s, k) => placeCamera(s, UNDER_CRESCENT.on, k, undefined, floorOf(recordedPlace(UNDER_CRESCENT.on))) },
  ] satisfies Named<BodyScene | null>[]).map((n): Named<BodyScene | null> => ({ ...n, make: t => {
    const scene = n.make(t);
    return scene && { seenIn: 'eye', ...scene };
  } })),
  ...ATLAS.map((a): Named => ({ ...a, soon: async () => succeeded(undefined), up: () => [0, 0, 1] })),
];
export const UNLISTED: readonly Named[] = UNLISTED_SYSTEMS.map(imagined).map((n): Named => ({ ...n, make: t => ({ seenIn: 'eye', ...n.make(t) }) }));
const byId = new Map([...NAMED, ...UNLISTED].map(n => [n.id, n]));
export const namedPlace = (id: unknown): Named<BodyScene | null> | undefined => typeof id === 'string' ? byId.get(id) : undefined;
export const stands = (s: BodyScene): boolean => systemFrames(s).solid.every(x => !x.waits);
