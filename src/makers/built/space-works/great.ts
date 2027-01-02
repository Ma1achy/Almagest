import { farthestRadiusM } from '../../cosmos/strange/of-body';
import { workAddress } from './address';
import { irradianceWm2, temperatureKFromFlux } from '../../../core/physics/light/stellar';
import { byName, draw } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import { phase, rate, type Moment } from '../../../universe/time/clock';
import { places, turnOf } from '../../../universe/systems/orbits/orbit';
import { bodyOf, gravity, luminosity, stars, type Body, type StarSystem, type Vector3 } from '../../../universe/systems/record';
import { kepler3 } from '../../../core/physics/orbits/period';
import { COLLECTOR_KG_M2, MOVES_STAR_SHARE, POWER_PER_YEAR, type DevelopmentStepId } from '../settlements/development';
import { swarmKelvin } from '../settlements/orbit-nets';
import type { WorldPeopleRecord } from '../settlements/people';
import { evaluateCivilisationAt } from '../settlements/people/evaluate';
import { unavailableWorkMaterial, type SpaceWorkFault } from './faults';
import { bestMaterialForTension, elementsProvideAtoms, findMaterialById, type StructuralMaterial } from './design/materials';
import { atmosphericScaleHeightM, distanceFromPrimaryStarM, hillRadiusM, rocheLimitRigidM, synchronousOrbitRadiusM, systemTotalStarLuminosityW } from './orbits';
import { makersAt, type PeopleSmallFace } from './design/people-face';
import {
  ASTRONOMICAL_UNIT_M, FULL_TURN_RAD, GRAVITATIONAL_CONSTANT, LIGHT_SPEED_MS, RADIATOR_EMISSIVITY, SOLAR_LUMINOSITY_W, clampRatio, elapsedYearsBetweenMoments, momentAfterYears, yearsToSeconds,
  type Kelvin, type Kilograms, type Metres, type Newtons, type Pascals, type Ratio, type SquareMetres, type Watts, type Years,
} from './units';

export type GreatWorkKind =
  | 'orbital-lift'
  | 'world-ring'
  | 'sun-shade'
  | 'orbital-mirror'
  | 'stellar-swarm'
  | 'ring-world'
  | 'moved-moon'
  | 'star-engine';

export interface SwarmShellPlan {
  readonly shellIndex: number;
  readonly addressPrefix: string;
  readonly radiusM: Metres;
  readonly inclinationRad: number;
  readonly nodeRad: number;
  readonly capacityCollectors: number;
  readonly bandM: Metres;
  readonly ringCount: number;
  readonly ringCapacity: number;
  readonly targetCollectors: number;
  readonly singleCollectorAreaM2: SquareMetres;
  readonly singleCollectorMassKg: Kilograms;
  readonly singleCollectorPowerW: Watts;
  readonly equilibriumTempK: Kelvin;
}

export interface SwarmCollectorAtMoment {
  readonly address: string;
  readonly swarmId: string;
  readonly shellIndex: number;
  readonly collectorIndex: number;
  readonly built: boolean;
  readonly positionM: Vector3;
  readonly velocityMs: Vector3;
  readonly areaM2: SquareMetres;
  readonly massKg: Kilograms;
  readonly powerW: Watts;
  readonly heatOutW: Watts;
  readonly temperatureK: Kelvin;
}

export interface StandingVerdict {
  readonly stands: boolean;
  readonly materialId: string;
  readonly materialLimitPa: Pascals;
  readonly workingStressPa?: Pascals;
  readonly note: string;
}

export interface GreatWorkRecord {
  readonly id: string;
  readonly address: string;
  readonly name: string;
  readonly kind: GreatWorkKind;
  readonly hostBodyId: string;
  readonly peopleId: string;
  readonly seed: number;
  readonly foundedMoment: Moment;
  readonly buildDurationYears: Years;
  readonly abandonedAfterYears?: Years;
  readonly massNeededKg: Kilograms;
  readonly systemAvailableMassKg: Kilograms;
  readonly constructionPowerW: Watts;
  readonly radiusM: Metres;
  readonly topRadiusM: Metres;
  readonly spanM: Metres;
  readonly fullDimmedStarlightW: Watts;
  readonly fullDimmedShare: Ratio;
  readonly fullHeatOutW: Watts;
  readonly wasteHeatTempK: Kelvin;
  readonly anchorLongitudeRad?: number;
  readonly targetSemiMajorAxisM?: Metres;
  readonly initialSemiMajorAxisM?: Metres;
  readonly starThrustN?: Newtons;
  readonly lightChange?: number;
  readonly builtShareAt?: (moment: Moment) => Ratio;
  readonly swarmShells?: readonly SwarmShellPlan[];
  readonly standing: StandingVerdict;
  readonly cable?: { readonly footSectionM2: SquareMetres; readonly footWorkingTensionN: Newtons; readonly footPretensionN: Newtons };
  readonly interior?: { readonly floorRadiusM: Metres; readonly floorWidthM: Metres; readonly floorAreaM2: SquareMetres };
  readonly imagined: boolean;
  readonly brokenRule?: string;
  readonly why: string;
}

export interface GreatWorkStateAtMoment {
  readonly workId: string;
  readonly kind: GreatWorkKind;
  readonly builtShare: Ratio;
  readonly intactShare: Ratio;
  readonly activeMassKg: Kilograms;
  readonly activeDimmedStarlightW: Watts;
  readonly activeDimmedShare: Ratio;
  readonly activeHeatOutW: Watts;
  readonly currentRadiusM: Metres;
  readonly builtCollectorsByShell: readonly number[];
  readonly status: 'not-yet-begun' | 'half-built' | 'standing' | 'drifting-ruin';
  readonly why: string;
}

// source: OURS, a lift whose cable is over forty times thicker at its height than at its foot is not built
export const MAX_PRACTICAL_TETHER_TAPER = 40;
// source: McInnes 1999, Solar Sailing: the thinnest metal film, 0.8 g/m2
const MIN_METALLIC_FILM_KGM2 = 8.0e-4;
// source: OURS, to dig, smelt and place a kilogram: aluminium takes 5e7 J (Smil 2016), 8 km/s another 3.2e7
const BUILD_J_KG = 8.2e7;
// source: OURS, a twentieth of the power they have when they begin; what takes longer than ten thousand years is not begun
const POWER_SHARE = 0.05, LONGEST_BUILD: Years = 10000;
// source: OURS, the yards for it grow no faster than all their power does (Smil 2017, 2.2 % a year)
const LEAST_BUILD: Years = 1 / POWER_PER_YEAR;

type Wants = Pick<GreatWorkRecord, 'kind' | 'hostBodyId' | 'massNeededKg' | 'radiusM' | 'topRadiusM' | 'spanM' | 'fullDimmedStarlightW' | 'fullHeatOutW' | 'wasteHeatTempK' | 'standing' | 'why' | 'name'> & Partial<GreatWorkRecord>;
interface Site { readonly people: PeopleSmallFace; readonly address: string; readonly availableMassKg: Kilograms; readonly foundedMoment: Moment; readonly allowImagined: boolean }

function built(system: StarSystem, { people, address, availableMassKg, foundedMoment, allowImagined }: Site, material: StructuralMaterial, energyJ: number, wants: Wants): Result<GreatWorkRecord, SpaceWorkFault> {
  const { kind, massNeededKg } = wants, constructionPowerW = POWER_SHARE * people.totalPowerW, buildDurationYears = LEAST_BUILD + energyJ / Math.max(1e-9, constructionPowerW) / yearsToSeconds(1);
  if (material.imagined && !allowImagined) return failed({ kind: 'imagined-disabled', id: material.id, brokenRule: material.brokenRule ?? 'no known stuff' });
  if (massNeededKg > availableMassKg) return failed({ kind: 'insufficient-system-mass', workKind: kind, neededKg: massNeededKg, availableKg: availableMassKg });
  if (wants.builtShareAt === undefined && buildDurationYears > LONGEST_BUILD) return failed({ kind: 'insufficient-power', workKind: kind, neededW: energyJ / yearsToSeconds(LONGEST_BUILD), availableW: constructionPowerW });
  return succeeded({
    id: `${wants.hostBodyId}-${kind}`, address, peopleId: people.id, seed: byName(people.seed, 'individual', `${kind}:${wants.hostBodyId}`), foundedMoment, buildDurationYears, systemAvailableMassKg: availableMassKg, constructionPowerW,
    abandonedAfterYears: people.collapseMoment === undefined ? undefined : elapsedYearsBetweenMoments(foundedMoment, people.collapseMoment),
    fullDimmedShare: clampRatio(wants.fullDimmedStarlightW / Math.max(1, systemTotalStarLuminosityW(system))), imagined: material.imagined || people.imagined, brokenRule: material.brokenRule, ...wants,
  });
}

// source: solid spherical shell around a star has zero net internal restoring force and buckles under its own weight, G M rho / (2 r)
export function checkRigidDysonShellLaw(
  starMassKg: Kilograms,
  radiusM: Metres,
  material: StructuralMaterial,
): Result<never, SpaceWorkFault> {
  const gravAccelMs2 = (GRAVITATIONAL_CONSTANT * starMassKg) / Math.max(1e7, radiusM * radiusM);
  const compressiveStressPa = 0.5 * material.densityKgM3 * gravAccelMs2 * radiusM;
  return failed({
    kind: 'rigid-shell-buckles',
    radiusM,
    compressiveStressPa,
    reason: 'a rigid shell has neutral gravitational equilibrium against its star and buckles under polar compression; build a swarm of Keplerian rings instead',
  });
}

// source: Pearson 1975, Acta Astronautica 2, 785: a cable that bears the same stress everywhere is A(r) = A0 exp(rho / sigma (G M (1/R - 1/r) - w^2 (r^2 - R^2) / 2)); a weight at its end holds it up
export function solveOrbitalLift(system: StarSystem, body: Body, site: Site): Result<GreatWorkRecord, SpaceWorkFault> {
  const syncM = synchronousOrbitRadiusM(body), hillM = hillRadiusM(system, body), footM = farthestRadiusM(system, body), least = footM + Math.max(50 * atmosphericScaleHeightM(body), 0.12 * footM);
  if (!(syncM > least && syncM < 0.45 * hillM)) return failed({ kind: 'no-synchronous-orbit', bodyId: body.id, syncRadiusM: syncM, hillRadiusM: hillM, bodyRadiusM: body.radius });
  const mu = GRAVITATIONAL_CONSTANT * body.mass, turn = FULL_TURN_RAD / Math.abs(body.day), { people, allowImagined } = site;
  const climb = (r: Metres) => mu * (1 / footM - 1 / r) - 0.5 * turn * turn * (r * r - footM * footM);
  const material = bestMaterialForTension(people.techLevel, people.elements, allowImagined, 'spun');
  if (!material) return unavailableWorkMaterial('orbital lift', people.techLevel);
  const { workingStressPa, densityKgM3 } = material, taperTo = (r: Metres) => Math.exp(densityKgM3 * climb(r) / workingStressPa), taper = taperTo(syncM);
  if (!(taper <= MAX_PRACTICAL_TETHER_TAPER)) {
    return failed({ kind: 'tether-tears', bodyId: body.id, taperRatio: Math.min(taper, Number.MAX_VALUE), maxTaperRatio: MAX_PRACTICAL_TETHER_TAPER, materialId: material.id, neededStrengthPa: densityKgM3 * climb(syncM) / Math.log(MAX_PRACTICAL_TETHER_TAPER) });
  }
  // source: OURS, cars of 25 t, one at a time
  const topM = Math.min(0.48 * hillM, 1.44 * syncM), footM2 = 25000 * gravity(body) / workingStressPa, STEPS = 400, step = (topM - footM) / STEPS;
  let cableKg = 0;
  for (let i = 0; i < STEPS; i++) cableKg += footM2 * taperTo(footM + (i + 0.5) * step) * step * densityKgM3;
  const endKg = footM2 * taperTo(topM) * workingStressPa / (turn * turn * topM - mu / (topM * topM)), massNeededKg = cableKg + endKg;
  return built(system, site, material, massNeededKg * BUILD_J_KG, {
    kind: 'orbital-lift', name: `${body.name} lift`, hostBodyId: body.id, massNeededKg, radiusM: footM, topRadiusM: topM, spanM: topM - footM, fullDimmedStarlightW: 0, fullHeatOutW: 1.6e7, wasteHeatTempK: 315,
    anchorLongitudeRad: FULL_TURN_RAD * draw(byName(people.seed, 'individual', body.id), 'lift.lon'),
    cable: { footSectionM2: footM2, footWorkingTensionN: footM2 * workingStressPa, footPretensionN: footM2 * workingStressPa },
    standing: { stands: true, materialId: material.id, workingStressPa, materialLimitPa: workingStressPa, note: `the same stress all the way, ${taper.toFixed(2)} times thicker over the turning height of ${Math.round((syncM - footM) / 1000)} km` },
    why: `${material.name} bears its own weight here`,
  });
}

// source: Birch 1982, JBIS 35, 475: a stream faster than its orbit carries a casing that stands still: m_s g = m_r (v^2 / r - g)
export function solveWorldRing(system: StarSystem, body: Body, site: Site): Result<GreatWorkRecord, SpaceWorkFault> {
  const { people, allowImagined } = site, farthestM = farthestRadiusM(system, body), radiusM = farthestM + Math.max(55 * atmosphericScaleHeightM(body), 0.03 * farthestM), longM = FULL_TURN_RAD * radiusM, pull = GRAVITATIONAL_CONSTANT * body.mass / (radiusM * radiusM);
  // source: OURS, half a tonne of casing to a metre and as much of stream; 320 W/m lost in its magnets
  const casingKgM = 500, streamKgM = 500, lostWM = 320, streamMs = Math.sqrt(pull * radiusM * (1 + casingKgM / streamKgM)), massNeededKg = longM * (casingKgM + streamKgM), material = bestMaterialForTension(people.techLevel, people.elements, allowImagined, 'weld');
  if (!material) return unavailableWorkMaterial('world ring', people.techLevel);
  return built(system, site, material, massNeededKg * BUILD_J_KG + 0.5 * longM * streamKgM * streamMs * streamMs, {
    kind: 'world-ring', name: `${body.name} ring`, hostBodyId: body.id, massNeededKg, radiusM, topRadiusM: radiusM, spanM: 2 * radiusM, fullDimmedStarlightW: 0, fullHeatOutW: longM * lostWM, wasteHeatTempK: 305,
    standing: { stands: true, materialId: material.id, materialLimitPa: material.workingStressPa, note: `a stream of ${Math.round(streamMs)} m/s holds a casing of ${casingKgM} kg/m that stands still` }, why: `rides on a stream ${Math.round((radiusM - farthestM) / 1000)} km up`,
  });
}

// source: Stefan-Boltzmann: a world warms as the fourth root of its light
export function solveShadeOrMirror(system: StarSystem, body: Body, site: Site): Result<GreatWorkRecord, SpaceWorkFault> | null {
  const { people: { comfortTempRangeK: [coldK, warmK], techLevel, elements }, allowImagined } = site;
  const star = stars(system)[0];
  if (!star) return null;
  if (body.warmth >= coldK && body.warmth <= warmK || !(body.warmth > 0)) return null;
  const shade = body.warmth > warmK, change = Math.abs(1 - ((shade ? warmK : coldK) / body.warmth) ** 4), areaM2 = Math.PI * body.radius * body.radius * change, awayM = distanceFromPrimaryStarM(system, body);
  // source: OURS, a film of 10 g/m2 with its frame, a tenth of the light stays in it
  const filmKgM2 = 0.01, keeps = 0.1, massNeededKg = areaM2 * filmKgM2, takenW = areaM2 * irradianceWm2(luminosity(star), awayM), material = bestMaterialForTension(techLevel, elements, allowImagined, 'spun');
  if (!material) return unavailableWorkMaterial('shade or mirror', techLevel);
  const placeM = shade ? Math.min(hillRadiusM(system, body), awayM) : synchronousOrbitRadiusM(body), wideM = Math.sqrt(areaM2 / Math.PI);
  return built(system, site, material, massNeededKg * BUILD_J_KG, {
    kind: shade ? 'sun-shade' : 'orbital-mirror', name: `${body.name} ${shade ? 'shade' : 'mirror'}`, hostBodyId: body.id, massNeededKg, radiusM: placeM, topRadiusM: placeM + wideM, spanM: 2 * wideM, fullDimmedStarlightW: takenW, fullHeatOutW: keeps * takenW,
    wasteHeatTempK: temperatureKFromFlux(keeps * takenW / (2 * areaM2), RADIATOR_EMISSIVITY), lightChange: shade ? -change : change,
    standing: { stands: true, materialId: material.id, materialLimitPa: material.workingStressPa, note: 'spun flat and steered by light' }, why: `${Math.round(body.warmth)} K is ${shade ? 'too warm' : 'too cold'} for them: ${(100 * change).toFixed(1)} % ${shade ? 'less' : 'more'} light`,
  });
}

// source: a hoop that turns by itself bears rho g R (Niven 1970 and Bishop 1997 are both held to it); 4500 kg/m2 of ground and shield, NASA SP-413
export function solveRingWorld(system: StarSystem, site: Site, radiusM: Metres, gravityMs2: number): Result<GreatWorkRecord, SpaceWorkFault> {
  const { people, allowImagined } = site, best = bestMaterialForTension(people.techLevel, people.elements, allowImagined), bears = (m: StructuralMaterial) => m.workingStressPa / (m.densityKgM3 * gravityMs2);
  if (!best) return unavailableWorkMaterial('ring world', people.techLevel);
  const hoop = allowImagined && bears(best) < radiusM ? findMaterialById('hoopstuff') : undefined;
  const material = hoop && elementsProvideAtoms(people.elements, hoop.requiredAtoms) ? hoop : best;
  const stressPa = material.densityKgM3 * gravityMs2 * radiusM;
  if (stressPa > 0.9 * material.workingStressPa) return failed({ kind: 'material-tears-under-spin', radiusM, limitRadiusM: 0.9 * bears(material), materialId: material.id, neededStrengthPa: stressPa / 0.9 });
  const star = stars(system)[0] ?? system.bodies[0]!, lightW = systemTotalStarLuminosityW(system), wideM = 0.06 * radiusM, areaM2 = FULL_TURN_RAD * radiusM * wideM, loadKgM2 = 4500, hoopM = loadKgM2 * gravityMs2 * radiusM / (material.workingStressPa - stressPa);
  const massNeededKg = areaM2 * (loadKgM2 + hoopM * material.densityKgM3), fluxWm2 = irradianceWm2(SOLAR_LUMINOSITY_W, ASTRONOMICAL_UNIT_M), takenW = 2 * radiusM * wideM * fluxWm2;
  return built(system, site, material, massNeededKg * BUILD_J_KG, {
    kind: 'ring-world', name: `${star.name} ring`, hostBodyId: star.id, massNeededKg, radiusM, topRadiusM: radiusM, spanM: 2 * radiusM, fullDimmedStarlightW: Math.min(lightW, takenW), fullHeatOutW: Math.min(lightW, takenW), wasteHeatTempK: temperatureKFromFlux(takenW / (2 * areaM2)),
    interior: { floorRadiusM: radiusM, floorWidthM: wideM, floorAreaM2: areaM2 },
    standing: { stands: true, materialId: material.id, workingStressPa: stressPa, materialLimitPa: material.workingStressPa, note: `${(stressPa / 1e9).toFixed(1)} GPa from its own turning, ${hoopM.toFixed(1)} m of hoop for its ground` }, why: `ground for them inside a turning hoop of ${Math.round(radiusM / 1000)} km`,
  });
}

// source: Dyson 1960, Science 131, 1667. Every ring has a radius of its own, so none crosses another
export function solveStellarSwarm(system: StarSystem, home: Body, record: WorldPeopleRecord, site: Site): Result<GreatWorkRecord, SpaceWorkFault> | null {
  const { mostW = 0, startW = 0 } = record.plan.sources.find(s => s.id === 'swarmW') ?? {}, star = stars(system)[0];
  if (!mostW || !star) return null;
  const lightW = luminosity(star);
  if (!(lightW > 0)) return null;
  const share = Math.min(1, mostW / lightW), awayM = distanceFromPrimaryStarM(system, home), shellCount = Math.round(2 + 14 * Math.sqrt(share)), sideM = 10000, areaM2 = sideM * sideM, { people, address, allowImagined } = site;
  // source: OURS, between 0.7 and 0.95 of the way to their world, clear of it
  const innerM = 0.7 * awayM, bandM = 0.25 * awayM / shellCount, own = byName(people.seed, 'community', `swarm:${star.id}`);
  const shells = Array.from({ length: shellCount }, (_, s): SwarmShellPlan => {
    const radiusM = innerM + (s + 0.5) * bandM, ballM2 = 4 * Math.PI * radiusM * radiusM, targetCollectors = Math.floor(share / shellCount * ballM2 / areaM2), ringCapacity = Math.floor(FULL_TURN_RAD * radiusM / (1.6 * sideM)), ringCount = Math.ceil(targetCollectors / ringCapacity);
    return { shellIndex: s, addressPrefix: `${address}/shell/${s}`, radiusM, bandM, ringCount, ringCapacity, targetCollectors, capacityCollectors: ringCount * ringCapacity, inclinationRad: (s + 0.5) / shellCount * 1.35 + 0.08 * draw(own, 'shell.inc', s), nodeRad: s * GOLDEN_RAD % FULL_TURN_RAD,
      singleCollectorAreaM2: areaM2, singleCollectorMassKg: areaM2 * COLLECTOR_KG_M2, singleCollectorPowerW: areaM2 * lightW / ballM2, equilibriumTempK: swarmKelvin(lightW * share / shellCount, share / shellCount, radiusM) };
  });
  const massNeededKg = shells.reduce((sum, s) => sum + s.targetCollectors * s.singleCollectorMassKg, 0), takenW = shells.reduce((sum, s) => sum + s.targetCollectors * s.singleCollectorPowerW, 0), material = bestMaterialForTension(people.techLevel, people.elements, allowImagined, 'spun');
  if (!material) return unavailableWorkMaterial('stellar swarm', people.techLevel);
  return built(system, site, material, massNeededKg * BUILD_J_KG, {
    kind: 'stellar-swarm', name: `${star.name} swarm`, hostBodyId: star.id, massNeededKg, radiusM: shells[0]!.radiusM, topRadiusM: shells.at(-1)!.radiusM, spanM: 2 * shells.at(-1)!.radiusM, fullDimmedStarlightW: takenW, fullHeatOutW: takenW, wasteHeatTempK: shells.reduce((sum, s) => sum + s.equilibriumTempK, 0) / shellCount, swarmShells: shells,
    // source: the logistic of its people's power, till 0.999 of it stands
    buildDurationYears: (Math.log(999) + Math.log(mostW / startW - 1)) / POWER_PER_YEAR,
    builtShareAt: moment => clampRatio(evaluateCivilisationAt(record, moment).development.energy.swarmW / mostW),
    standing: { stands: true, materialId: material.id, materialLimitPa: material.workingStressPa, note: 'each mirror falls round the star by itself' }, why: record.plan.steps.swarm.reason,
  });
}
// source: Vogel 1979, the golden angle spreads without a pattern
const GOLDEN_RAD = 2.399963229728653;

// source: a slow spiral costs the difference of the two round speeds; Tsiolkovsky 1903 for what is thrown, half m v^2 for its power; O'Neill & Kolm 1979: a mass driver throws at some 8 km/s, OURS: it wastes 0.6
export function solveMovedMoon(system: StarSystem, moon: Body, targetM: Metres, site: Site): Result<GreatWorkRecord, SpaceWorkFault> {
  const { people, allowImagined } = site, parent = bodyOf(system, moon.about ?? '') ?? system.bodies[0]!, startM = moon.orbit?.a ?? targetM, rocheM = rocheLimitRigidM(parent, 2500);
  if (targetM <= 1.08 * rocheM) return failed({ kind: 'inside-roche-limit', bodyId: parent.id, orbitRadiusM: targetM, rocheRadiusM: rocheM });
  const mu = GRAVITATIONAL_CONSTANT * parent.mass, deltaVMs = Math.abs(Math.sqrt(mu / targetM) - Math.sqrt(mu / startM)), throwMs = 8000, share = 0.4, thrownKg = moon.mass * (1 - Math.exp(-deltaVMs / throwMs)), energyJ = 0.5 * thrownKg * throwMs * throwMs / share, material = bestMaterialForTension(people.techLevel, people.elements, allowImagined, 'weld');
  if (!material) return unavailableWorkMaterial('mass driver', people.techLevel);
  return built(system, site, material, energyJ, {
    kind: 'moved-moon', name: `${moon.name}, moved`, hostBodyId: moon.id, massNeededKg: thrownKg, radiusM: Math.min(startM, targetM), topRadiusM: Math.max(startM, targetM), spanM: 2 * Math.max(startM, targetM), fullDimmedStarlightW: 0, fullHeatOutW: (1 - share) * POWER_SHARE * people.totalPowerW, wasteHeatTempK: 520, initialSemiMajorAxisM: startM, targetSemiMajorAxisM: targetM,
    standing: { stands: true, materialId: material.id, materialLimitPa: material.workingStressPa, note: `outside ${Math.round(rocheM / 1000)} km, where it would be pulled apart` }, why: `${deltaVMs.toFixed(0)} m/s bring its ore nearer, and ${(100 * thrownKg / moon.mass).toFixed(2)} % of it is thrown for that`,
  });
}

// source: Shkadov 1987, IAA-87-613: a mirror hangs on light where L / (2 pi G M c) kg/m2 balance; what a cap over the share s of the sky sends back pushes the star with L s (1 - s) / c (the light of a round star through the cap's cone, L sin^2 / 4c)
export function solveStarEngine(system: StarSystem, site: Site, share: Ratio): Result<GreatWorkRecord, SpaceWorkFault> {
  const star = stars(system)[0] ?? system.bodies[0]!, lightW = systemTotalStarLuminosityW(system), hangsKgM2 = lightW / (2 * Math.PI * GRAVITATIONAL_CONSTANT * star.mass * LIGHT_SPEED_MS), { people, allowImagined } = site;
  if (hangsKgM2 < MIN_METALLIC_FILM_KGM2) return failed({ kind: 'statite-too-heavy', neededArealKgM2: hangsKgM2, minFilmKgM2: MIN_METALLIC_FILM_KGM2 });
  const awayM = Math.max(18 * star.radius, 0.18 * ASTRONOMICAL_UNIT_M * Math.sqrt(lightW / SOLAR_LUMINOSITY_W)), areaM2 = 4 * Math.PI * awayM * awayM * share, keeps = 0.015, massNeededKg = areaM2 * hangsKgM2, starThrustN = lightW * share * (1 - share) / LIGHT_SPEED_MS, material = bestMaterialForTension(people.techLevel, people.elements, allowImagined, 'spun');
  if (!material) return unavailableWorkMaterial('star engine', people.techLevel);
  return built(system, site, material, massNeededKg * BUILD_J_KG, {
    kind: 'star-engine', name: `${star.name} engine`, hostBodyId: star.id, massNeededKg, radiusM: awayM, topRadiusM: awayM, spanM: 2 * Math.sqrt(areaM2 / Math.PI), fullDimmedStarlightW: keeps * lightW * share, fullHeatOutW: keeps * lightW * share, wasteHeatTempK: temperatureKFromFlux(keeps * lightW * share / (2 * areaM2), RADIATOR_EMISSIVITY), starThrustN,
    standing: { stands: true, materialId: material.id, materialLimitPa: material.workingStressPa, note: `hangs on light at ${(1000 * hangsKgM2).toFixed(2)} g/m2` }, why: `pushes ${star.name} with ${(starThrustN / star.mass).toExponential(1)} m/s2`,
  });
}

export function evaluateGreatWorkAtMoment(work: GreatWorkRecord, atMoment: Moment): GreatWorkStateAtMoment {
  const years = elapsedYearsBetweenMoments(work.foundedMoment, atMoment), { id: workId, kind, abandonedAfterYears: ends = Infinity } = work, left = years > ends, began = years >= 0, alive = Math.min(years, ends);
  const share = (at: Years) => work.builtShareAt ? work.builtShareAt(momentAfterYears(work.foundedMoment, at)) : clampRatio(at / Math.max(0.01, work.buildDurationYears));
  // source: OURS, a thirtieth of it is gone in a thousand years when nobody keeps it
  const builtShare = !began ? 0 : share(left ? ends * (1 - 1e-9) : alive), intactShare = !began ? 0 : left ? Math.exp(-(years - ends) / 30000) : 1, whole = builtShare * intactShare;
  const counts = (work.swarmShells ?? []).map(s => Math.round(s.targetCollectors * whole)), swarm = work.swarmShells, sum = (of: (s: SwarmShellPlan) => number) => swarm!.reduce((n, s, i) => n + counts[i]! * of(s), 0);
  const activeDimmedStarlightW = swarm ? sum(s => s.singleCollectorPowerW) : work.fullDimmedStarlightW * whole, { initialSemiMajorAxisM: from, targetSemiMajorAxisM: to } = work;
  const status = !began ? 'not-yet-begun' : left ? 'drifting-ruin' : builtShare < 0.999 ? 'half-built' : 'standing';
  return {
    workId, kind, builtShare, intactShare, activeMassKg: swarm ? sum(s => s.singleCollectorMassKg) : work.massNeededKg * whole, activeDimmedStarlightW, activeDimmedShare: work.fullDimmedStarlightW > 0 ? work.fullDimmedShare * activeDimmedStarlightW / work.fullDimmedStarlightW : 0,
    activeHeatOutW: swarm ? activeDimmedStarlightW : kind === 'moved-moon' ? (status === 'half-built' ? work.fullHeatOutW : 0) : left ? 0 : work.fullHeatOutW * whole,
    currentRadiusM: from !== undefined && to !== undefined ? from + (to - from) * builtShare : work.radiusM, builtCollectorsByShell: counts, status,
    why: status === 'not-yet-begun' ? `begins in ${Math.round(-years)} years` : status === 'half-built' ? `${(100 * builtShare).toFixed(1)} % after ${Math.round(years)} years` : status === 'standing' ? work.standing.note : `${Math.round(years - ends)} years without its makers, ${(100 * intactShare).toFixed(0)} % left`,
  };
}

export function collectorAtSwarmAddress(system: StarSystem, swarm: GreatWorkRecord, shellIndex: number, collectorIndex: number, atMoment: Moment): Result<SwarmCollectorAtMoment, SpaceWorkFault> {
  const shell = swarm.swarmShells?.[shellIndex], address = `${swarm.address}/shell/${shellIndex}/collector/${collectorIndex}`;
  if (!shell) return failed({ kind: 'unknown-address', address, reason: 'no such shell' });
  if (!Number.isInteger(collectorIndex) || collectorIndex < 0 || collectorIndex >= shell.capacityCollectors) return failed({ kind: 'unknown-address', address, reason: `a shell of ${shell.capacityCollectors}` });
  const built = collectorIndex < (evaluateGreatWorkAtMoment(swarm, atMoment).builtCollectorsByShell[shellIndex] ?? 0), slot = collectorIndex % shell.ringCapacity, ring = Math.round((collectorIndex - slot) / shell.ringCapacity);
  const radiusM = shell.radiusM + shell.bandM * ((ring + 0.5) / shell.ringCount - 0.5), node = shell.nodeRad + ring * GOLDEN_RAD, star = bodyOf(system, swarm.hostBodyId) ?? system.bodies[0]!, periodS = kepler3(radiusM, star.mass);
  const angle = FULL_TURN_RAD * ((phase(atMoment, rate(periodS)) + slot / shell.ringCapacity) % 1), cosA = Math.cos(angle), sinA = Math.sin(angle), cosI = Math.cos(shell.inclinationRad), sinI = Math.sin(shell.inclinationRad), cosN = Math.cos(node), sinN = Math.sin(node), speed = FULL_TURN_RAD * radiusM / periodS;
  const [x, y, z] = places(system, atMoment).get(star.id) ?? [0, 0, 0], massKg = built ? shell.singleCollectorMassKg : 0, powerW = built ? shell.singleCollectorPowerW : 0;
  return succeeded({
    address, swarmId: swarm.id, shellIndex, collectorIndex, built, areaM2: shell.singleCollectorAreaM2, massKg, powerW, heatOutW: powerW, temperatureK: shell.equilibriumTempK,
    positionM: [x + radiusM * (cosN * cosA - sinN * sinA * cosI), y + radiusM * (sinN * cosA + cosN * sinA * cosI), z + radiusM * sinA * sinI],
    velocityMs: [speed * (-cosN * sinA - sinN * cosA * cosI), speed * (-sinN * sinA + cosN * cosA * cosI), speed * cosA * sinI],
  });
}

export function liftFootPositionAtMoment(
  system: StarSystem,
  body: Body,
  lift: GreatWorkRecord,
  atMoment: Moment,
): { readonly footPosM: Vector3; readonly topPosM: Vector3 } {
  const bodyPositions = places(system, atMoment);
  const centerM = bodyPositions.get(body.id) ?? [0, 0, 0];
  const axes = turnOf(system, body, atMoment);
  const lon = lift.anchorLongitudeRad ?? 0;
  const cosL = Math.cos(lon);
  const sinL = Math.sin(lon);
  const dir: Vector3 = [
    axes[0][0] * cosL + axes[1][0] * sinL,
    axes[0][1] * cosL + axes[1][1] * sinL,
    axes[0][2] * cosL + axes[1][2] * sinL,
  ];
  const snap = evaluateGreatWorkAtMoment(lift, atMoment);
  const currentTopM = body.radius + (lift.topRadiusM - body.radius) * Math.max(0.05, snap.builtShare);
  return {
    footPosM: [
      centerM[0] + dir[0] * body.radius,
      centerM[1] + dir[1] * body.radius,
      centerM[2] + dir[2] * body.radius,
    ],
    topPosM: [
      centerM[0] + dir[0] * currentTopM,
      centerM[1] + dir[1] * currentTopM,
      centerM[2] + dir[2] * currentTopM,
    ],
  };
}

type Refusal = { readonly kind: GreatWorkKind; readonly fault: SpaceWorkFault };
export function planSystemGreatWorks(system: StarSystem, home: Body, record: WorldPeopleRecord, systemAddress: string, massKg: Kilograms, allowImagined: boolean): { readonly works: readonly GreatWorkRecord[]; readonly refusals: readonly Refusal[]; readonly remainingMassKg: Kilograms } {
  let left = massKg;
  const works: GreatWorkRecord[] = [], refusals: Refusal[] = [], { plan, fall, originMoment } = record, nearMoon = system.bodies.find(b => b.kind === 'moon' && b.about === home.id && b.orbit !== null && b.mass < 1e19);
  // source: OURS, how long after a step each is begun
  const wishes: readonly (readonly [GreatWorkKind, DevelopmentStepId, Years, (site: Site) => Result<GreatWorkRecord, SpaceWorkFault> | null])[] = [
    ['stellar-swarm', 'system', 0, site => solveStellarSwarm(system, home, record, site)],
    ['orbital-lift', 'system', 30, site => solveOrbitalLift(system, home, site)],
    [home.warmth > 288 ? 'sun-shade' : 'orbital-mirror', 'system', 80, site => solveShadeOrMirror(system, home, site)],
    ['world-ring', 'swarm', 0, site => solveWorldRing(system, home, site)],
    ['moved-moon', 'swarm', 50, site => nearMoon?.orbit ? solveMovedMoon(system, nearMoon, 0.82 * nearMoon.orbit.a, site) : null],
    ['ring-world', 'stars', 100, site => solveRingWorld(system, site, 5e6, site.people.homeGravityMs2)],
    ['star-engine', 'beyond', 0, site => solveStarEngine(system, site, MOVES_STAR_SHARE)],
  ];
  for (const [kind, step, after, solve] of wishes) {
    const at = plan.steps[step].firstReachedYears;
    if (at === null || at + after >= fall.years) continue;
    const foundedMoment = momentAfterYears(originMoment, at + after), people = makersAt(record, foundedMoment, system.spec.elements), made = people && solve({ people, address: workAddress(systemAddress, home.id, `${home.id}-${kind}`), availableMassKg: left, foundedMoment, allowImagined });
    if (!made) continue;
    if (made.ok) { works.push({ ...made.value, id: `${home.id}-${kind}` }); left -= made.value.massNeededKg; } else refusals.push({ kind, fault: made.error });
  }
  return { works, refusals, remainingMassKg: left };
}
