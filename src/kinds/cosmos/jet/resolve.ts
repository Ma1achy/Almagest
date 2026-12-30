import { BoundedMap } from '../../../core/memory/cache';
import { G as GRAVITY_KPC_KMS2_MSUN } from '../../../core/physics/dynamics/units';
import { solarMassKg } from '../../../core/physics/constants';
import { len, scale, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { draw } from '../../../core/random/chain';
import { failed, succeeded, type Result } from '../../../core/result';
import { exposureOf, feedingAt, type Feeding } from '../../../makers/cosmos/holes/feeding';
import { lobesOf } from '../../../makers/cosmos/holes/lobes';
import { buildGalacticHeartJet } from '../../../makers/cosmos/jets/nucleus';
import { buildYoungStarJet } from '../../../makers/cosmos/jets/pulses';
import type { JetSystemRecord } from '../../../makers/cosmos/jets/record';
import { drawnSeed } from '../../../universe/address';
import type { Answer, AnswerFault, Face, PlaceAsked, Take, UniverseAsked } from '../../../universe/address/faces';
import { placeKey, placeParts, touches } from '../../../universe/address/place-key';
import { momentAtCosmicGyr } from '../../../universe/ages/cosmic-time';
import type { AgeState } from '../../../universe/ages/face';
import type { GalaxyRecord } from '../../../universe/interface';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import { FIRST_STARS_GYR } from '../../../universe/time/limit';

// source: universe/census/galaxy.ts, nuclear flicker sampling interval in Gyr.
const HISTORY_STEP_GYR = 0.02;
// source: address/index.ts, galactic centre address convention matching kinds/cosmos/black-hole/heart.ts.
const NUCLEUS_STAR_CELL: readonly [number, number, number, number, number] = [0, 3, 1, 0, 0];

interface CachedHistory {
  readonly steps: ({ readonly feeding: Feeding; readonly fluence: number } | null)[];
  stop?: () => void;
}

export function createJetHistoryCache() {
  const saved = new BoundedMap<string, CachedHistory>(24, { onEvict: row => row.stop?.() });
  return (ages: Face<AgeState>, address: string) => saved.getOrMake(address, () => {
    const row: CachedHistory = { steps: [] };
    row.stop = ages.moved?.(moved => {
      if (touches(moved, address)) {
        saved.delete(address);
        row.stop?.();
      }
    });
    return row;
  });
}

function isNucleusStar(star: readonly number[]): boolean {
  return star.length === 5 && NUCLEUS_STAR_CELL.every((v, i) => star[i] === v);
}

export function nucleusPlaceKey(galaxyAddress: string): string {
  return placeKey({ galaxy: galaxyAddress, star: NUCLEUS_STAR_CELL });
}

function seededAxis(seed: number): Vec3 {
  const z = 2 * draw(seed, 'jet.axis.z') - 1;
  const phi = 2 * Math.PI * draw(seed, 'jet.axis.phi');
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return unit([r * Math.cos(phi), r * Math.sin(phi), z]);
}

async function sampleHeartHistory(
  ages: Face<AgeState>,
  galaxyAddress: string,
  asked: PlaceAsked,
  universe: UniverseAsked,
  historyOf: ReturnType<typeof createJetHistoryCache>,
): Promise<Answer<{ readonly host: NonNullable<AgeState['galaxy']>; readonly record: GalaxyRecord; readonly history: readonly Feeding[] }>> {
  const { steps } = historyOf(ages, galaxyAddress);
  const present = await ages.of({ address: galaxyAddress, moment: asked.moment });
  if (!present.ok) return present;
  const host = present.value.galaxy;
  if (!host?.record || host.cosmicGyr < FIRST_STARS_GYR) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a galactic heart at this date' });
  }
  if (host.bornGyr === null) {
    return failed({ kind: 'part-not-in-yet', what: 'the birth epoch of the galaxy' });
  }
  const history: Feeding[] = [];
  let fluence = 0;
  function appendSample(cosmicGyr: number, rec: GalaxyRecord): Answer<void> {
    const g = rec.galaxy;
    if (!(g.blackHole > 0 && g.eddington >= 0 && g.av >= 0 && Number.isFinite(g.blackHole + g.eddington + g.av))) {
      return failed({ kind: 'outside-law', law: 'galaxy-evolution', says: 'Invalid nuclear mass, feeding or extinction at ' + cosmicGyr + ' Gyr.' });
    }
    const prev = history[history.length - 1];
    if (prev) fluence += exposureOf(prev, cosmicGyr, g.eddington);
    history.push(feedingAt(cosmicGyr, g.blackHole, g.eddington, g.av, fluence));
    return succeeded(undefined);
  }
  const start = Math.max(host.bornGyr, FIRST_STARS_GYR);
  for (let i = 0; start + i * HISTORY_STEP_GYR < host.cosmicGyr; i++) {
    const cosmicGyr = start + i * HISTORY_STEP_GYR;
    const cached = steps[i];
    if (cached === null) continue;
    if (cached && cached.feeding.cosmicGyr === cosmicGyr) {
      history.push(cached.feeding);
      fluence = cached.fluence;
      continue;
    }
    const pastMoment = momentAtCosmicGyr(cosmicGyr, universe.how);
    const past = await ages.of({ address: galaxyAddress, moment: pastMoment });
    if (!past.ok) return past;
    const pastRecord = past.value.galaxy?.record;
    if (pastRecord) {
      const added = appendSample(cosmicGyr, pastRecord);
      if (!added.ok) return added;
      steps[i] = { feeding: Object.freeze(history[history.length - 1]!), fluence };
    } else if (past.value.phase === 'not yet') {
      steps[i] = null;
    } else {
      return failed({ kind: 'part-not-in-yet', what: 'galaxy feeding history at ' + cosmicGyr + ' Gyr' });
    }
  }
  const finalStep = appendSample(host.cosmicGyr, host.record);
  if (!finalStep.ok) return finalStep;
  return succeeded({ host, record: host.record, history });
}

export async function resolveJet(
  take: Take,
  universe: UniverseAsked,
  asked: PlaceAsked,
  historyOf: ReturnType<typeof createJetHistoryCache> = createJetHistoryCache(),
): Promise<Result<JetSystemRecord, AnswerFault>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || parts.value.ground || parts.value.thing) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a galaxy or star system with a jet' });
  }
  const { galaxy: galaxyAddress, star, body } = parts.value;
  const agesFace = await take('ages');
  if (!agesFace.ok) return agesFace;

  if (star && !isNucleusStar(star)) {
    const ageAnswer = await agesFace.value.of(asked);
    if (!ageAnswer.ok) return ageAnswer;
    const age = ageAnswer.value;
    const formation = age.system?.formation;
    const disc = formation?.discs.find(d => (!body || d.hostId === body) && d.jet.active);
    if (disc) {
      let redshiftZ = 0;
      const galFace = await take('galaxy');
      if (galFace.ok) {
        const gal = await galFace.value.of({ address: galaxyAddress, moment: asked.moment });
        if (gal.ok) redshiftZ = gal.value.record.causes.redshiftZ;
      }
      const jetSeed = (universe.seed ^ (star[0] * 73856093) ^ (star[1] * 19349663) ^ (star[2] * 83492791) ^ (star[3] * 2654435761) ^ (star[4] * 1274126177)) >>> 0;
      return succeeded(buildYoungStarJet({
        address: asked.address,
        seed: jetSeed,
        moment: asked.moment,
        axis: seededAxis(jetSeed),
        ageMyr: Math.max(disc.ageMyr, 0.005),
        launchSpeedKmS: disc.jet.launchSpeedKmPerS,
        lengthAu: Math.max(disc.jet.lengthAu, 1200),
        halfAngleRad: disc.jet.halfAngleRad,
        lineLuminositySuns: disc.jet.lineLuminositySuns,
        starLuminosityW: disc.totalLuminosityWatts,
        starTemperatureK: disc.effectiveTemperatureK,
        discScaleAu: disc.scaleAu,
        envelopeActive: disc.infall.active,
        cavityHalfAngleRad: disc.infall.cavityHalfAngleRad,
        molecularDominated: disc.jet.emissionLines === 'molecular-H2-CO-SiO',
        redshiftZ,
      }));
    }
    if (age.phase === 'being born') {
      return failed({ kind: 'part-not-in-yet', what: 'protostellar jet state for this young star' });
    }
    return failed({ kind: 'nothing-there', address: asked.address, what: 'an active young-star jet at this date' });
  }

  const holesFace = await take('holes');
  if (!holesFace.ok) return holesFace;
  const holeAnswer = await holesFace.value.of({ address: galaxyAddress, moment: asked.moment });
  if (!holeAnswer.ok) return holeAnswer;
  const hole = holeAnswer.value;

  const sampled = await sampleHeartHistory(agesFace.value, galaxyAddress, asked, universe, historyOf);
  if (!sampled.ok) return sampled;
  const { record: galRecord, history } = sampled.value;
  const now = history[history.length - 1]!;
  const g = galRecord.galaxy;
  const gravityRadiusM = gravityRadius(hole.massSun * solarMassKg);
  const lobes = lobesOf(history, hole.axis, gravityRadiusM, g.hi + g.h2, Math.max(g.gasScale, 0.1));

  if (!(hole.jetPowerW > 0) && !(lobes.energyJ > 0) && !(hole.torusCover > 0.01 && now.luminosityW > 1e34)) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'an active nuclear jet or dusty ring at this date' });
  }

  let haloMassMsun = Math.max(g.halo, 1e11);
  let redshiftZ = Math.max(0, g.z);
  let ambientHydrogenCm3 = 3e-3;
  let ambientTemperatureK = 2e7;
  let ambientMagneticMicroG = 5;
  let ambientVelocityKmS: Vec3 = [0, 0, 0];
  const galaxyFace = await take('galaxy');
  if (galaxyFace.ok) {
    const galLaws = await galaxyFace.value.of({ address: galaxyAddress, moment: asked.moment });
    if (galLaws.ok) {
      const causes = galLaws.value.record.causes;
      haloMassMsun = Math.max(causes.haloMassMsun, 1e10);
      redshiftZ = Math.max(0, causes.redshiftZ);
      const envMass = g.satellite && g.host > haloMassMsun ? g.host : haloMassMsun;
      const r200Kpc = Math.max(galLaws.value.contractedHalo.r200 * Math.pow(envMass / haloMassMsun, 1 / 3), 30);
      // source: Miller & Bregman 2015 CGM hot halo scaling with halo mass and virial velocity.
      const v200KmS = Math.sqrt((GRAVITY_KPC_KMS2_MSUN * envMass) / r200Kpc);
      ambientTemperatureK = Math.max(5e5, 3.58e5 * (v200KmS / 100) ** 2);
      ambientHydrogenCm3 = Math.max(2e-4, 4e-3 * Math.pow(envMass / 1e13, 0.35));
      ambientMagneticMicroG = Math.max(2, 4.5 * Math.pow(envMass / 1e12, 0.22));
      const bulkDir = len(galRecord.velocity) > 1e-3 ? unit(galRecord.velocity) : seededAxis(drawnSeed(universe.seed, galRecord.address) ^ 0x51a7);
      if (g.satellite && g.host > haloMassMsun) {
        const orbScale = 0.75 + 0.65 * draw(drawnSeed(universe.seed, galRecord.address), 'jet.sat.vel');
        ambientVelocityKmS = scale(bulkDir, v200KmS * orbScale);
      } else if (g.disturbed > 0.05) {
        ambientVelocityKmS = scale(bulkDir, Math.min(85, 65 * g.disturbed));
      }
    }
  }

  const seed = drawnSeed(universe.seed, galRecord.address);
  return succeeded(buildGalacticHeartJet({
    address: asked.address,
    seed,
    moment: asked.moment,
    massSun: hole.massSun,
    spin: hole.spin,
    eddington: hole.eddington,
    luminosityW: now.luminosityW,
    jetPowerW: Math.max(hole.jetPowerW, now.jetPowerW),
    torusCover: hole.torusCover,
    dustRadiusM: now.dustRadiusM,
    axis: hole.axis,
    lobes,
    history,
    redshiftZ,
    haloMassMsun,
    ambientHydrogenCm3,
    ambientTemperatureK,
    ambientMagneticMicroG,
    galaxyVelocityKmS: ambientVelocityKmS,
  }));
}

export async function compareHeartEpochs(
  take: Take,
  universe: UniverseAsked,
  galaxyAddress: string,
  youngGyr: number,
  oldGyr: number,
  historyOf: ReturnType<typeof createJetHistoryCache> = createJetHistoryCache(),
): Promise<Result<{
  readonly youngGyr: number;
  readonly oldGyr: number;
  readonly young: JetSystemRecord;
  readonly old: JetSystemRecord;
}, AnswerFault>> {
  const youngRes = await resolveJet(take, universe, { address: galaxyAddress, moment: momentAtCosmicGyr(youngGyr, universe.how) }, historyOf);
  if (!youngRes.ok) return youngRes;
  const oldRes = await resolveJet(take, universe, { address: galaxyAddress, moment: momentAtCosmicGyr(oldGyr, universe.how) }, historyOf);
  if (!oldRes.ok) return oldRes;
  return succeeded({ youngGyr, oldGyr, young: youngRes.value, old: oldRes.value });
}
