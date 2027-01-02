import type { Frame, Vec3 } from '../../../core/physics/frames/coordinates';
import { attemptAsync, failed, succeeded, type Result } from '../../../core/result';
import type { Answer, AnswerFault, PlaceAsked, Take } from '../../../universe/address/faces';
import type { AgeState } from '../../../universe/ages/face';
import type { SystemAgeState } from '../../../universe/ages/system';
import type { RingOriginRecord, SystemAtMoment } from '../../../universe/births/gives';
import { AU, type StarSystem } from '../../../universe/systems/record';
import { systemWithAge } from '../../../universe/systems/dated';
import { systemReachM } from '../../../engine/simulate/worlds/system/reach';
import type { BodyScene } from '../../../engine/simulate/worlds/scene';
import { orbitAxesInScene, sceneOrbits, systemFrame, type Axes } from '../placement';
import { evolvedBeltsAt } from '../../../universe/births/history';
import { outward } from '../../../universe/systems/orbits/outward';
import { placed } from '../scene';
import { beltDust, bornDiscs } from '../disc';
import type { BodyLand } from '../lands';
import type { BodyOval } from '../ovals';
import type { SmallBodies } from '../../../makers/cosmos/small-bodies/gives';
import { piecesShown } from '../pieces';
import { ringsAt, withDatedRings } from './rings';

interface SystemPlace extends PlaceAsked {
  readonly parent: Frame;
  readonly atGalaxyUnits: Readonly<Vec3>;
}

interface SystemFrame {
  readonly system: StarSystem;
  readonly frame: Frame;
  readonly reachM: number;
}

export type SystemDate = Pick<AgeState, 'phase' | 'stage' | 'born'> & SystemAgeState & { readonly rings?: Answer<readonly RingOriginRecord[]>; readonly debris?: Answer<SmallBodies> };
export interface FormationScene extends BodyScene { readonly formation?: SystemAtMoment; readonly orbitAxes?: Axes }

export function datedReachM(date: SystemDate, system = date.system) {
  const formation = date.formation;
  if (formation?.stage === 'cloud') return formation.cloud.coreRadiusAu * AU;
  const discReachAu = Math.max(0, ...formation?.discs.map(disc => Math.max(
    disc.alive ? disc.gasOuterAu : 0, disc.infall.active ? disc.infall.envelopeRadiusAu : 0, disc.jet.active ? disc.jet.lengthAu : 0,
  )) ?? []);
  return systemReachM(system) + discReachAu * AU;
}

export async function systemDate(take: Take, asked: PlaceAsked): Promise<Result<SystemDate, AnswerFault>> {
  const ages = await take('ages');
  if (!ages.ok) return ages;
  const reply = await attemptAsync(() => ages.value.of(asked), why => ({ kind: 'not-loaded', face: 'ages', why: String(why) } as const));
  if (!reply.ok) return reply;
  const dated = reply.value;
  if (!dated.ok) return dated;
  const { phase, stage, born, system } = dated.value;
  if (phase === 'not yet' && !system?.formation) return failed({ kind: 'nothing-there', address: asked.address, what: 'a star system at this date' });
  if (!system) return failed({ kind: 'part-not-in-yet', what: 'the star system at ' + asked.address });
  const rings = await ringsAt(take, asked, system);
  return succeeded({ ...system, phase, stage, born, rings });
}

export async function systemDateWithPieces(take: Take, asked: PlaceAsked): Promise<Result<SystemDate, AnswerFault>> {
  const date = await systemDate(take, asked);
  return date.ok ? succeeded({ ...date.value, debris: await debrisAt(take, asked, date.value.system) }) : date;
}

async function debrisAt(take: Take, asked: PlaceAsked, system: StarSystem): Promise<Answer<SmallBodies> | undefined> {
  if (!system.belts.length && !system.bodies.some(body => body.ring)) return undefined;
  const face = await take('small-bodies');
  if (!face.ok) return face;
  const read = await attemptAsync(() => face.value.of(asked), why => ({ kind: 'not-loaded', face: 'small-bodies', why: String(why) } as const));
  return read.ok ? read.value : read;
}

export function datedScene(date: SystemDate, frame: Frame, eyeM: Vec3 | null, focalPx = 1, system = date.system, oval?: BodyOval, lands?: BodyLand, wanted?: string): FormationScene {
  const atDate = systemWithAge(system, date.ageGyr);
  const dressed = date.rings ? withDatedRings(atDate, date.rings) : atDate;
  const scene: FormationScene = { ...placed(dressed, frame, date.moment, eyeM, undefined, undefined, { focalPx, before: [], all: true, dated: true, oval, lands, wanted }),
    orbitAxes: orbitAxesInScene(outward(dressed)) };
  if (eyeM && date.debris?.ok) {
    const rings = dressed.bodies.flatMap(({ id, ring }) => ring ? [{ body: id, inner: ring.inner, outer: ring.outer }] : []);
    const pieces = piecesShown(date.debris.value, dressed, rings, sceneOrbits(dressed, date.moment), [...eyeM], focalPx, lands);
    scene.spheres.push(...pieces.spheres);
    if (pieces.owed) scene.piecesOwed = true;
  }
  if (date.formation) bornDiscs(scene.spheres, date.formation, system);
  beltDust(scene.spheres, system, date.formation?.debrisBelts ?? evolvedBeltsAt(system, [], 1e3 * date.ageGyr));
  if (!date.formation) return scene;
  return { ...scene, formation: date.formation };
}

export class SystemScenes {
  private readonly branches = new WeakMap<Frame, Map<string | number, SystemFrame>>();

  frame(system: StarSystem, parent: Frame, atGalaxyUnits: Readonly<Vec3>, id?: string, reachM = 0): Frame {
    let branch = this.branches.get(parent);
    if (!branch) this.branches.set(parent, branch = new Map());

    const key = id ?? system.spec.seed;
    const held = branch.get(key);
    if (held?.system === system && held.reachM === reachM && held.frame.offset.every((value, axis) => value === atGalaxyUnits[axis])) return held.frame;

    const frame = systemFrame(system, parent, [...atGalaxyUnits], id, reachM);
    branch.set(key, { system, frame, reachM });
    return frame;
  }

  async at(take: Take, { address, moment, parent, atGalaxyUnits }: SystemPlace, eyeM: Vec3 | null = null): Promise<Result<BodyScene, AnswerFault>> {
    const date = await (eyeM ? systemDateWithPieces : systemDate)(take, { address, moment });
    if (!date.ok) return date;
    const frame = this.frame(date.value.system, parent, atGalaxyUnits, address, datedReachM(date.value));
    let scene = datedScene(date.value, frame, eyeM);
    while (scene.piecesOwed) scene = datedScene(date.value, frame, eyeM);
    return succeeded(scene);
  }
}
