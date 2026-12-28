import * as det from '../../core/math/det';
import { byName } from '../../core/random/chain';
import { failed, succeeded, type Result } from '../../core/result';
import { isPlace, type StarPlace } from '../address';
import type { Moment } from '../time/clock';
import { NONE, specIn, withLife, type Common } from '../common';
import { enrich } from '../elements';
import type { Address } from '../interface';
import { solar } from '../time/solar';
import { formSystem } from '../systems/make';
import { AU, SUN_KG, luminosity, massOf, starsUnder, type Spec, type StarSystem } from '../systems/record';
import { room } from '../systems/orbits/stable';
import { deadSunWorldsOf, trojansAt } from './satellites/company';
import { clusterFuvFluxG0, evaluateHostDiscAt } from './disc';
import { worldPairsAt } from './doubles';
import { drifterAtCell } from './drifters';
import {
  ageMyrAtMoment,
  birthMomentOf,
  evolvedBeltsAt,
  formationEventsOf,
  growingWorldsAt,
  systemBodiesAtEarlyAge,
  systemSettledAgeMyr,
  thrownOutWorldsAt,
} from './history';
import { CORE_TO_STAR_EFFICIENCY, cloudCoreAt } from './infall';
import { beltLevelBundleAt, discLevelBundleAt } from './levels';
import { livingMoonsAt } from './satellites/moons';
import { causalRingsOf } from './satellites/rings';
import type {
  BirthEnvironment,
  BirthStage,
  DiscBeltLevelBundle,
  GrowingWorld,
  HostDiscState,
  MassLedger,
  SystemAtMoment,
  SystemBirthAddress,
  SystemBirthFault,
} from './types';

export * from './types';
export { evaluateDoublePlanet, nestedWorldPairFrames, worldPairsAt, type DoublePlanetQuery } from './doubles';
export { drifterAtCell, drifterCellOf, driftersInCellNeighborhood, DRIFTER_RANK_OFFSET } from './drifters';
export { bareHistoryEpochs, birthMomentOf, momentAtAgeMyr, ageMyrAtMoment } from './history';
export { birthDiscGrainMix, grainProfileAt, iceLinesAt, midplaneTemperatureK } from './grains';
export { causalRingsOf } from './satellites/rings';
export { livingMoonsAt } from './satellites/moons';
export { deadSunWorldsOf, trojansAt } from './satellites/company';
export { beltLevelBundleAt, discLevelBundleAt } from './levels';

interface ResolvedSpecTarget {
  readonly kind: 'spec';
  readonly address: string;
  readonly spec: Spec;
  readonly how: Common;
  readonly environment: BirthEnvironment;
}

interface ResolvedDrifterTarget {
  readonly kind: 'drifter';
  readonly universeSeed: number;
  readonly galaxy: Address;
  readonly cell: StarPlace;
  readonly how: Common;
}

function parseInts(csv: string): number[] | null {
  const parts = csv.split(',').map(s => Number(s.trim()));
  return parts.length > 0 && parts.every(Number.isSafeInteger) ? parts : null;
}

function parseStringAddress(raw: string): Result<ResolvedSpecTarget | ResolvedDrifterTarget, SystemBirthFault> {
  const trimmed = raw.trim();
  if (trimmed.startsWith('drifter:')) {
    const body = trimmed.slice('drifter:'.length);
    const slash = body.indexOf('/');
    if (slash < 1) {
      return failed({ kind: 'invalid-address', address: raw, say: 'Use drifter:LEVEL,X,Y,Z,SLOT/SLEVEL,SX,SY,SZ,RANK' });
    }
    const gNums = parseInts(body.slice(0, slash));
    const cNums = parseInts(body.slice(slash + 1));
    if (!gNums || gNums.length < 5 || !cNums || cNums.length !== 5) {
      return failed({ kind: 'invalid-address', address: raw, say: 'Give integer coordinates for galaxy and cell' });
    }
    const galaxy: Address = {
      level: gNums[0]!,
      cell: [gNums[1]!, gNums[2]!, gNums[3]!],
      path: gNums.slice(4),
    };
    const cell: StarPlace = [cNums[0]!, cNums[1]!, cNums[2]!, cNums[3]!, cNums[4]!];
    if (!isPlace(cell)) {
      return failed({ kind: 'invalid-address', address: raw, say: 'Star cell coordinates are out of range' });
    }
    return succeeded({ kind: 'drifter', universeSeed: 1, galaxy, cell, how: NONE });
  }

  const qIdx = trimmed.indexOf('?');
  const head = qIdx >= 0 ? trimmed.slice(0, qIdx) : trimmed;
  const query = qIdx >= 0 ? trimmed.slice(qIdx + 1) : '';
  const prefixMatch = /^system:(-?\d+)$/.exec(head);
  if (!prefixMatch) {
    return failed({ kind: 'invalid-address', address: raw, say: 'Use system:SEED[?age=GYR&mass=SUNS&metals=DEX] or drifter:...' });
  }
  const seed = Number(prefixMatch[1]);
  if (!Number.isSafeInteger(seed) || seed < 0) {
    return failed({ kind: 'invalid-address', address: raw, say: 'Give a non-negative safe integer seed' });
  }
  let mass = 1;
  let age = 4.6;
  let metals = 0;
  let crowd: number | undefined;
  let stars: number | undefined;
  let light: number | undefined;
  let dead: number | undefined;
  if (query) {
    for (const pair of query.split('&').filter(Boolean)) {
      const eq = pair.indexOf('=');
      if (eq < 1) return failed({ kind: 'invalid-address', address: raw, say: `Malformed parameter ${pair}` });
      const k = pair.slice(0, eq), v = Number(pair.slice(eq + 1));
      if (!Number.isFinite(v)) return failed({ kind: 'invalid-address', address: raw, say: `Non-numeric value in ${pair}` });
      if (k === 'mass' && v > 0) mass = v;
      else if (k === 'age' && v > 0) age = v;
      else if (k === 'metals') metals = v;
      else if (k === 'crowd') crowd = Math.round(v);
      else if (k === 'stars') stars = Math.round(v);
      else if (k === 'light' && v > 0) light = v;
      else if (k === 'dead' && v > 0) dead = v;
      else return failed({ kind: 'invalid-address', address: raw, say: `Unknown or out-of-range query key ${k}` });
    }
  }
  const spec: Spec = {
    seed,
    mass,
    age,
    metals,
    ...(crowd !== undefined ? { crowd } : {}),
    ...(stars !== undefined ? { stars } : {}),
    ...(light !== undefined ? { light } : {}),
    ...(dead !== undefined ? { dead } : {}),
  };
  return succeeded({ kind: 'spec', address: trimmed, spec, how: NONE, environment: {} });
}

function resolveAddress(address: SystemBirthAddress): Result<ResolvedSpecTarget | ResolvedDrifterTarget, SystemBirthFault> {
  if (typeof address === 'string') return parseStringAddress(address);
  if ('kind' in address) {
    if (address.kind === 'drifter') {
      return succeeded({
        kind: 'drifter',
        universeSeed: address.universeSeed ?? 1,
        galaxy: address.galaxy,
        cell: address.cell,
        how: address.how ?? NONE,
      });
    }
    return succeeded({
      kind: 'spec',
      address: address.address ?? `system:${address.spec.seed}`,
      spec: address.spec,
      how: address.how ?? NONE,
      environment: address.environment ?? {},
    });
  }
  return succeeded({ kind: 'spec', address: `system:${address.seed}`, spec: address, how: NONE, environment: {} });
}

function refusal(address: string, spec: Spec): SystemBirthFault | null {
  if (!Number.isFinite(spec.seed) || !(spec.age > 0) || !(spec.mass > 0)) return { kind: 'invalid-address', address, say: 'Spec needs positive mass and age and a finite seed.' };
  if (spec.birth || spec.fed || spec.compact) return { kind: 'kept-record', address, say: 'This system is a record made by hand; how it came to be is not in yet.' };
  return null;
}

function hostsOfSystem(s: StarSystem): readonly string[] {
  const close = s.pairs.filter(p => p.orbit.a < AU && p.members.every(m => s.bodies.some(b => b.id === m)));
  const taken = new Set(close.flatMap(p => p.members));
  return [...close.map(p => p.id), ...s.bodies.filter(b => b.kind === 'star' && !taken.has(b.id)).map(b => b.id)]
    .sort((a, b) => massOf(s, b) - massOf(s, a));
}

function drifterSnapshotAt(target: ResolvedDrifterTarget, moment: Moment): Result<SystemAtMoment, SystemBirthFault> {
  const found = drifterAtCell(target.universeSeed, target.galaxy, target.cell);
  if (!found.ok) return found;
  const drifter = found.value;
  const spec: Spec = { seed: drifter.seed, mass: 0.08, age: drifter.ageGyr, metals: 0 };
  const system: StarSystem = withLife({
    spec,
    bodies: [drifter.primary, ...drifter.moons],
    pairs: [],
    belts: [],
  }, target.how);
  const birthMoment = birthMomentOf(drifter.ageGyr);
  const ageMyr = ageMyrAtMoment(birthMoment, moment);
  const cloud = cloudCoreAt(drifter.massKg * 2.5, 0.01, ageMyr);
  const boundKg = drifter.primary.mass + drifter.moons.reduce((s, m) => s + m.mass, 0);
  const ledger: MassLedger = {
    initialCloudKg: boundKg,
    starsKg: 0,
    envelopeKg: 0,
    discGasKg: 0,
    discDustKg: 0,
    boundWorldsKg: boundKg,
    beltsAndRingsKg: 0,
    ejectedWorldsKg: 0,
    windAndEvaporationLostKg: 0,
    totalAccountedKg: boundKg,
  };
  return succeeded({
    address: drifter.address,
    moment,
    birthMoment,
    ageMyr,
    settledAgeMyr: 10,
    stage: 'drifter',
    system,
    matureSystem: system,
    cloud,
    discs: [],
    embryos: [],
    thrownOut: [],
    debrisBelts: [],
    events: [],
    rings: [],
    company: {
      worldPairs: [],
      moons: [],
      trojans: [],
      deadSunWorlds: [],
      drifter,
    },
    ledger,
    levels: [],
  });
}

export function systemAt(
  address: SystemBirthAddress,
  moment: Moment,
  options: { readonly radiusPx?: number; readonly how?: Common } = {},
): Result<SystemAtMoment, SystemBirthFault> {
  const resolved = resolveAddress(address);
  if (!resolved.ok) return resolved;
  const target = resolved.value;
  if (target.kind === 'drifter') return drifterSnapshotAt(target, moment);

  const refused = refusal(target.address, target.spec);
  if (refused) return failed(refused);

  const specWithLaws = specIn(target.spec, options.how ?? target.how);
  const matureBase = formSystem(specWithLaws);
  const matureSystem = withLife(matureBase, options.how ?? target.how);
  const elements = matureSystem.spec.elements ?? enrich(solar, matureSystem.spec.metals);

  const birthMoment = birthMomentOf(specWithLaws.age);
  const ageMyr = ageMyrAtMoment(birthMoment, moment);
  const { fuvFluxG0, hotStar } = clusterFuvFluxG0(specWithLaws, target.environment);
  const hosts = hostsOfSystem(matureSystem);

  const targetTotalStarsKg = matureSystem.bodies
    .filter(b => b.kind === 'star')
    .reduce((sum, b) => sum + (b.gone ? b.gone.born * SUN_KG : b.mass), 0);
  const zDustRatio = 0.01 * det.pow10(Math.max(-1.5, Math.min(0.5, specWithLaws.metals)));
  const cloud = cloudCoreAt(Math.max(targetTotalStarsKg, 0.08 * SUN_KG), zDustRatio, ageMyr);

  const preliminaryDiscs: HostDiscState[] = [];
  const allEmbryos: GrowingWorld[] = [];

  for (const [idx, hostId] of hosts.entries()) {
    const under = starsUnder(matureSystem, hostId);
    const targetHostKg = under.reduce((s, b) => s + (b.gone ? b.gone.born * SUN_KG : b.mass), 0);
    const hasSupernova = under.some(b => b.gone && b.gone.kind !== 'white dwarf');
    const [, widestM] = room(matureSystem, hostId);
    const widestAu = widestM / AU;
    const hostSeed = byName(specWithLaws.seed, 'system', `disc:${hostId}`);

    const host = {
      hostId,
      hostSeed,
      targetHostMassKg: targetHostKg,
      hasSupernovaRemnant: hasSupernova,
      widestStableOrbitAu: widestAu,
      isSecondaryHost: idx > 0,
      ageMyr,
      metalsDex: specWithLaws.metals,
      elements,
      fuvFluxG0,
      hotStar,
      moment,
    };
    const bare = evaluateHostDiscAt({ ...host, embryos: [], boundSolidsAlreadyInWorldsKg: 0, boundGasAlreadyInWorldsKg: 0 });
    const hostEmbryos = growingWorldsAt(matureSystem, hostId, bare, ageMyr);
    const finalHostDisc = evaluateHostDiscAt({
      ...host,
      embryos: hostEmbryos,
      boundSolidsAlreadyInWorldsKg: hostEmbryos.reduce((s, w) => s + w.coreMassKg, 0),
      boundGasAlreadyInWorldsKg: hostEmbryos.reduce((s, w) => s + w.envelopeMassKg, 0),
    });

    preliminaryDiscs.push(finalHostDisc);
    allEmbryos.push(...hostEmbryos);
  }

  const maxDiscLifetimeMyr = Math.max(...preliminaryDiscs.map(d => d.lifetimeMyr), 0);
  const settledAgeMyr = systemSettledAgeMyr(matureSystem, maxDiscLifetimeMyr);
  const thrownOut = thrownOutWorldsAt(matureSystem, preliminaryDiscs, ageMyr, moment);
  const events = formationEventsOf(matureSystem, birthMoment, preliminaryDiscs, thrownOut);
  const debrisBelts = evolvedBeltsAt(matureSystem, preliminaryDiscs, ageMyr);

  let stage: BirthStage;
  if (ageMyr < 0) {
    stage = 'cloud';
  } else if (preliminaryDiscs.some(d => d.alive && d.infall.active)) {
    stage = 'falling-gas';
  } else if (preliminaryDiscs.some(d => d.alive)) {
    stage = 'disc';
  } else if (ageMyr < settledAgeMyr) {
    stage = 'belts';
  } else {
    stage = 'finished';
  }

  const system = stage === 'finished' && moment === 0n
    ? matureSystem
    : stage === 'finished' && ageMyr >= settledAgeMyr
      ? { ...matureSystem, belts: debrisBelts.map(eb => ({ ...eb.belt, mass: eb.currentMassKg })) }
      : systemBodiesAtEarlyAge(matureSystem, preliminaryDiscs, allEmbryos, thrownOut, events, ageMyr, settledAgeMyr, moment);

  const rings = ageMyr < 0 ? [] : causalRingsOf(system, moment, Math.max(ageMyr, 0), matureSystem);
  const worldPairs = ageMyr < 0 ? [] : worldPairsAt(system, moment);
  const moons = ageMyr < 0 ? [] : livingMoonsAt(system, moment);
  const trojans = stage === 'finished' || stage === 'belts' ? trojansAt(system, moment) : [];
  const deadSun = stage === 'finished' ? deadSunWorldsOf(system) : [];

  const initialCloudKg = Math.max(targetTotalStarsKg, 0.08 * SUN_KG) / CORE_TO_STAR_EFFICIENCY;
  const starsKg = ageMyr < 0 ? 0 : system.bodies.filter(b => b.kind === 'star').reduce((s, b) => s + b.mass, 0);
  const boundWorldsKg = ageMyr < 0 ? 0 : system.bodies.filter(b => b.kind !== 'star').reduce((s, b) => s + b.mass, 0);
  const beltsAndRingsKg = ageMyr < 0
    ? 0
    : debrisBelts.reduce((s, b) => s + b.currentMassKg, 0) + rings.reduce((s, r) => s + r.massKg, 0);
  const ejectedWorldsKg = ageMyr < 0
    ? 0
    : thrownOut.filter(t => t.stateAtMoment === 'ejected').reduce((s, t) => s + t.massKg, 0);
  const rawDiscGasKg = ageMyr < 0 ? 0 : preliminaryDiscs.reduce((s, d) => s + d.gasMassKg, 0);
  const rawDiscDustKg = ageMyr < 0 ? cloud.dustMassKg : preliminaryDiscs.reduce((s, d) => s + d.dustMassKg, 0);
  const rawEnvelopeKg = ageMyr < 0 ? cloud.gasMassKg : preliminaryDiscs.reduce((s, d) => s + d.infall.envelopeMassKg, 0);

  const fixedNonEnv = starsKg + boundWorldsKg + beltsAndRingsKg + ejectedWorldsKg + rawDiscGasKg + rawDiscDustKg;
  const envelopeKg = ageMyr < 0 ? cloud.gasMassKg : Math.min(rawEnvelopeKg, Math.max(0, initialCloudKg - fixedNonEnv));
  const activeSum = fixedNonEnv + envelopeKg;
  const windAndEvaporationLostKg = ageMyr < 0 ? 0 : Math.max(0, initialCloudKg - activeSum);
  const totalAccountedKg = activeSum + windAndEvaporationLostKg;

  const ledger: MassLedger = {
    initialCloudKg,
    starsKg,
    envelopeKg,
    discGasKg: rawDiscGasKg,
    discDustKg: rawDiscDustKg,
    boundWorldsKg,
    beltsAndRingsKg,
    ejectedWorldsKg,
    windAndEvaporationLostKg,
    totalAccountedKg,
  };

  const radiusPx = options.radiusPx ?? 24;
  const levels: DiscBeltLevelBundle[] = [
    ...preliminaryDiscs.filter(d => d.alive).map(d => discLevelBundleAt(d, specWithLaws.seed, moment, radiusPx)),
    ...debrisBelts.map(eb => {
      const hostKg = massOf(system, eb.belt.about) || SUN_KG;
      const hostLum = starsUnder(system, eb.belt.about).reduce((s, st) => s + luminosity(st), 0);
      return beltLevelBundleAt(eb, hostKg, hostLum, specWithLaws.seed, moment, radiusPx);
    }),
  ];

  return succeeded({
    address: target.address,
    moment,
    birthMoment,
    ageMyr,
    settledAgeMyr,
    stage,
    system,
    matureSystem,
    cloud,
    discs: preliminaryDiscs,
    embryos: ageMyr < 0 ? [] : allEmbryos,
    thrownOut,
    debrisBelts,
    events,
    rings,
    company: {
      worldPairs,
      moons,
      trojans,
      deadSunWorlds: deadSun,
      drifter: null,
    },
    ledger,
    levels,
  });
}
