import { radiusMFromPower } from '../../core/physics/light/stellar';
import { hillFraction } from '../../core/physics/orbits/roche';
import { gasSoundMS, pressurePerDensityM2S2 } from '../../core/physics/matter/gas-scale';
import { solarLuminosityW } from '../../core/physics/constants';
import { byName, childOf, draw } from '../../core/random/chain';
import { SECOND, YEAR_S, moment as checkMoment, type Moment } from '../time/clock';
import * as det from '../../core/math/det';
import { balance, solid } from '../systems/bodies';
import { clamp, smooth } from '../systems/chance';
import { AU, EARTH_KG, EARTH_M, SUN_KG, luminosity, periodOf, starsUnder, type Belt, type Body, type Orbit, type StarSystem } from '../systems/record';
import { gravityM3KgS2 as G, kepler3 } from '../../core/physics/orbits/period';
import { starTrackAtAge } from './disc';
import { midplaneTemperatureK } from './grains';
import { anchoredPhase, turnsAhead } from './rails';
import { ringFormedMyr } from './satellites/rings';
import type {
  BirthStage,
  EvolvedBelt,
  FormationEvent,
  GrowingWorld,
  HistoryEpoch,
  HostDiscState,
  ThrownOutWorld,
} from './types';

const SUN_W = solarLuminosityW;
const YEAR_STEPS = BigInt(YEAR_S) * SECOND;

export function ageStepsOfMyr(ageMyr: number): bigint {
  const wholeYears = Math.trunc(ageMyr * 1e6);
  const fracYears = ageMyr * 1e6 - wholeYears;
  const fracSteps = BigInt(Math.round(fracYears * YEAR_S * 4294967296));
  return BigInt(wholeYears) * YEAR_STEPS + fracSteps;
}

export function birthMomentOf(specAgeGyr: number): Moment {
  return checkMoment(-ageStepsOfMyr(specAgeGyr * 1000));
}

export function momentAtAgeMyr(birthMoment: Moment, ageMyr: number): Moment {
  return checkMoment(birthMoment + ageStepsOfMyr(ageMyr));
}

export function ageMyrAtMoment(birthMoment: Moment, atMoment: Moment): number {
  const elapsed = atMoment - birthMoment;
  const wholeYears = Number(elapsed / YEAR_STEPS);
  const remSteps = Number(elapsed % YEAR_STEPS);
  return (wholeYears + remSteps / Number(YEAR_STEPS)) * 1e-6;
}

export function systemSettledAgeMyr(matureSystem: StarSystem, maxDiscLifetimeMyr: number): number {
  const seed = byName(matureSystem.spec.seed, 'system', 'birth.settle');
  // source: Chambers 2001 & Izidoro et al. 2017, terrestrial giant-impact & late-accretion completion ~35-110 Myr
  const impactEndMyr = 35 + 75 * draw(seed, 'settle.end');
  return Math.max(maxDiscLifetimeMyr + 8, impactEndMyr);
}

function growthOf(matureSystem: StarSystem, p: Body, hostDisc: HostDiscState, ageMyr: number) {
  const discLife = Math.max(hostDisc.lifetimeMyr, 0.25);
  const finalAu = p.orbit!.a / AU;
  const isGiant = p.make === 'giant' || p.make === 'neptune';
  const formedAu = p.mix?.formedAu ?? (isGiant ? Math.max(finalAu * 1.35, hostDisc.iceLinesAu.water * 1.15) : Math.max(finalAu * 1.12, hostDisc.iceLinesAu.rock));
  const gasShare = p.mix?.gas ?? (p.make === 'giant' ? 0.78 : p.make === 'neptune' ? 0.14 : 0);
  const finalEnvKg = p.mass * gasShare;
  // source: Pollack et al. 1996, Icarus 124, 62, cores first, then gas runs in during the second half of the gas disc's life.
  const coreDoneMyr = Math.min(0.65 * discLife, clamp(0.25 * det.pow(formedAu, 0.42), 0.12, 3.5));
  const coreMassKg = (p.mass - finalEnvKg) * smooth(0, coreDoneMyr, ageMyr);
  const envelopeMassKg = finalEnvKg > 0 ? finalEnvKg * smooth(0.35 * discLife, 0.92 * discLife, ageMyr) : 0;
  const massKg = Math.max(1e19, coreMassKg + envelopeMassKg);
  // source: Type I and II migration while the gas lasts (model prior on its pace).
  const currentAu = ageMyr >= discLife ? finalAu : formedAu * det.pow(finalAu / Math.max(formedAu, 1e-3), smooth(0.05 * discLife, discLife, ageMyr));
  return { discLife, finalAu, formedAu, isGiant, coreMassKg, envelopeMassKg, massKg, currentAu, share: clamp(massKg / Math.max(p.mass, 1), 0, 1), matureSystem };
}

export function growingWorldsAt(
  matureSystem: StarSystem,
  hostId: string,
  hostDisc: HostDiscState,
  ageMyr: number,
): readonly GrowingWorld[] {
  if (ageMyr <= 0) return [];
  const hostPlanets = matureSystem.bodies.filter(b => b.kind === 'planet' && b.about === hostId && b.orbit);
  const hostMassKg = Math.max(hostDisc.hostMassKg, 0.08 * SUN_KG);
  return hostPlanets.map(p => {
    const g = growthOf(matureSystem, p, hostDisc, ageMyr);
    const sort: GrowingWorld['sort'] = g.isGiant && g.finalAu < 0.2 ? 'hot' : g.isGiant ? (p.make === 'giant' ? 'giant' : 'icy') : g.finalAu < 0.5 ? 'tight' : 'rocky';
    // source: Lambrechts, Johansen & Morbidelli 2014, A&A 572, A35, pebble isolation mass about 20 Earths * (H / 0.05 r)^3 * (M_star / M_sun).
    const soundMs = gasSoundMS(1, pressurePerDensityM2S2(midplaneTemperatureK(hostDisc.iceLinesAu.water, Math.max(g.formedAu, 0.05)), 0.00234));
    const omega = Math.sqrt(G * hostMassKg / det.whole(g.formedAu * AU, 3));
    const aspect = clamp((soundMs / omega) / (g.formedAu * AU), 0.02, 0.14);
    const twin = matureSystem.bodies.find(m => m.about === p.id && m.twin);
    const waterShare = p.mix?.water ?? (g.formedAu >= hostDisc.iceLinesAu.water ? 0.35 : 0.001);
    const coreRadiusM = solid(Math.max(g.coreMassKg / EARTH_KG, 1e-4), p.mix?.iron ?? 0.28, waterShare) * EARTH_M;
    const done = ageMyr >= g.discLife;
    const swollen = done ? 1 : 1 + 0.55 * (1 - ageMyr / g.discLife) * (g.envelopeMassKg > 0.05 * g.massKg ? 1.4 : 0.25);
    // source: Benisty et al. 2021 (arXiv:2108.07123, PDS 70c), a disc round a planet reaches about 0.33 Hill radii while gas feeds it.
    const hillAu = g.currentAu * hillFraction(g.massKg / hostMassKg);
    return {
      bodyId: p.id,
      hostId,
      sort,
      formedAu: g.formedAu,
      currentAu: g.currentAu,
      finalAu: g.finalAu,
      currentMassKg: g.massKg,
      finalMassKg: p.mass,
      coreMassKg: g.coreMassKg,
      envelopeMassKg: g.envelopeMassKg,
      radiusM: done && !twin ? p.radius : Math.max(coreRadiusM, p.radius * det.pow(g.share, 1 / 3) * swollen),
      circumplanetaryDiscAu: hostDisc.alive && (g.isGiant || g.massKg > 0.5 * EARTH_KG) ? 0.33 * hillAu : 0,
      pebbleIsolationMassKg: 20 * EARTH_KG * det.whole(aspect / 0.05, 3) * (hostMassKg / SUN_KG),
      growthShare: g.share,
    };
  });
}

export function thrownOutWorldsAt(
  matureSystem: StarSystem,
  discs: readonly HostDiscState[],
  ageMyr: number,
  moment: Moment,
): readonly ThrownOutWorld[] {
  const out: ThrownOutWorld[] = [];
  for (const disc of discs) {
    const hostPlanets = matureSystem.bodies.filter(b => b.kind === 'planet' && b.about === disc.hostId && b.orbit);
    const hasGiant = hostPlanets.some(b => b.make === 'giant' || b.make === 'neptune');
    if (!hasGiant && hostPlanets.length < 3) continue;
    const hostSeed = byName(matureSystem.spec.seed, 'place', `ejected:${disc.hostId}`);
    // source: Izidoro et al. 2017 & Sumi et al. 2023, AJ 166, 108: dynamical instabilities eject ~1-3 embryos/ice-giants per unstable system
    const count = (draw(hostSeed, 'ej.has') < (hasGiant ? 0.68 : 0.32))
      ? 1 + Number(draw(hostSeed, 'ej.more') < 0.42) + Number(draw(hostSeed, 'ej.third') < 0.15)
      : 0;
    for (let k = 0; k < count; k++) {
      const wSeed = childOf(hostSeed, 'body', k);
      const discLife = Math.max(disc.lifetimeMyr, 0.5);
      // source: Dai et al. 2024 (arXiv:2406.06885), resonant-chain breaking & scattering mostly within 5-80 Myr after disc dispersal
      const ejectedAtMyr = discLife + 1.5 + 52 * det.pow(draw(wSeed, 'ej.when'), 1.6);
      const formedAu = Math.max(disc.iceLinesAu.water * (0.9 + 2.8 * draw(wSeed, 'ej.a')), 1.8);
      const preEjectionAu = formedAu * (0.72 + 0.25 * draw(wSeed, 'ej.mig'));
      const massEarths = hasGiant && draw(wSeed, 'ej.big') < 0.28
        ? 4 + 24 * draw(wSeed, 'ej.m')
        : 0.12 + 2.4 * det.pow(draw(wSeed, 'ej.m'), 1.5);
      const massKg = massEarths * EARTH_KG;
      const make: Body['make'] = massEarths > 25 ? 'giant' : massEarths > 3.5 ? 'neptune' : 'ice';
      const radiusM = (massEarths > 3.5 ? 1.7 * det.pow(massEarths, 0.52) : solid(massEarths, 0.15, 0.42)) * EARTH_M;
      const keplerKmS = Math.sqrt(G * Math.max(disc.targetHostMassKg, 0.1 * SUN_KG) / (preEjectionAu * AU)) / 1000;
      const escapeSpeedKmPerS = clamp(keplerKmS * (0.25 + 0.65 * draw(wSeed, 'ej.v')), 1.2, 24);
      const scatterStart = Math.max(0.5 * discLife, ejectedAtMyr - 1.2);
      const stateAtMoment: ThrownOutWorld['stateAtMoment'] = ageMyr >= ejectedAtMyr
        ? 'ejected'
        : ageMyr >= scatterStart
          ? 'scattering'
          : 'growing';
      const kmYrToAu = (YEAR_S * 1000) / AU;
      const currentDistanceAu = stateAtMoment === 'ejected'
        ? preEjectionAu + escapeSpeedKmPerS * (ageMyr - ejectedAtMyr) * 1e6 * kmYrToAu
        : stateAtMoment === 'scattering'
          ? preEjectionAu * (1 + 1.8 * smooth(scatterStart, ejectedAtMyr, ageMyr))
          : formedAu + (preEjectionAu - formedAu) * smooth(0, discLife, Math.max(ageMyr, 0));
      const orbitBeforeEjection: Orbit = {
        a: (stateAtMoment === 'scattering' ? currentDistanceAu : preEjectionAu) * AU,
        e: stateAtMoment === 'scattering' ? 0.72 : 0.04,
        inc: stateAtMoment === 'scattering' ? 0.24 : 0.02,
        node: 2 * Math.PI * draw(wSeed, 'ej.node'),
        peri: 2 * Math.PI * draw(wSeed, 'ej.peri'),
        phase: draw(wSeed, 'ej.phase'),
      };
      if (ageMyr > 0) {
        if (stateAtMoment !== 'ejected') {
          const around = G * Math.max(disc.targetHostMassKg, 0.1 * SUN_KG);
          const radPerSAt = (auAt: number) => Math.sqrt(around / det.whole(auAt * AU, 3));
          const auAt = (age: number) => formedAu + (preEjectionAu - formedAu) * smooth(0, discLife, age);
          const ahead = turnsAhead(age => radPerSAt(auAt(age)), radPerSAt(preEjectionAu), ageMyr, discLife);
          const lane = (au: number) => kepler3(au * AU, around / G + massKg);
          orbitBeforeEjection.phase = anchoredPhase(orbitBeforeEjection.phase, lane(orbitBeforeEjection.a / AU), lane(preEjectionAu), ahead, moment);
        }
        out.push({
          id: `${disc.hostId}x${k + 1}`,
          bornAbout: disc.hostId,
          seed: wSeed,
          make,
          formedAu,
          preEjectionAu,
          massKg,
          radiusM,
          ejectedAtMyr,
          escapeSpeedKmPerS,
          stateAtMoment,
          currentDistanceAu,
          orbitBeforeEjection,
        });
      }
    }
  }
  return out;
}

export function evolvedBeltsAt(
  matureSystem: StarSystem,
  discs: readonly HostDiscState[],
  ageMyr: number,
): readonly EvolvedBelt[] {
  const todayMyr = matureSystem.spec.age * 1000;
  const out: EvolvedBelt[] = [];
  for (const belt of matureSystem.belts) {
    const disc = discs.find(d => d.hostId === belt.about);
    const dispersalMyr = disc?.lifetimeMyr ?? 3.0;
    if (ageMyr < dispersalMyr) continue;
    const midAu = 0.5 * (belt.inner + belt.outer) / AU;
    const icy = belt.ice > 0.3;
    // source: Wyatt 2008, ARA&A 46, 339 & Sibthorpe et al. 2018 (arXiv:1803.00072), collisional grinding t_c scales with r^3.5, M(t) = M_0 / (1 + dt / t_c)
    const grindingTimescaleMyr = clamp(12 * det.pow(Math.max(midAu / 10, 0.2), 1.8), 2.5, 450);
    const todayDt = Math.max(0, todayMyr - dispersalMyr);
    const initialMassKg = belt.mass * (1 + todayDt / grindingTimescaleMyr);
    const dt = Math.max(0, ageMyr - dispersalMyr);
    const currentMassKg = dt === todayDt ? belt.mass : initialMassKg / (1 + dt / grindingTimescaleMyr);
    const dustMassKg = currentMassKg * clamp(0.015 / Math.sqrt(1 + dt / grindingTimescaleMyr), 2e-5, 0.04);
    const areaM2 = Math.PI * Math.max(belt.outer * belt.outer - belt.inner * belt.inner, 1);
    // source: optically thin debris f < 8e-3 (Hughes et al. 2018, arXiv:1802.04313)
    const crossSectionPerKg = 0.18;
    const opticalDepth = clamp((dustMassKg * crossSectionPerKg) / areaM2, 1e-8, 8e-3);
    const suns = starsUnder(matureSystem, belt.about).reduce((s, st) => s + luminosity(st), 0) / SUN_W;
    const temperatureK = balance(Math.max(suns, 1e-4), Math.max(midAu, 0.05), icy ? 0.35 : 0.1, 0);
    const widthAu = (belt.outer - belt.inner) / AU;
    // source: src/universe/systems/discs/belts.ts 16-element Belt row
    const beltsRow: readonly number[] = [
      midAu, widthAu, belt.thick, belt.inc, belt.node, 0.015, 0,
      opticalDepth, icy ? 0.14 : 0, 0, 0, 0,
      matureSystem.spec.seed % 1024, belt.inner / AU, 0, 0.25,
    ];
    out.push({
      belt,
      ageSinceDispersalMyr: dt,
      grindingTimescaleMyr,
      initialMassKg,
      currentMassKg,
      dustMassKg,
      opticalDepth,
      temperatureK,
      beltsRow,
    });
  }
  return out;
}

export function formationEventsOf(
  matureSystem: StarSystem,
  birthMoment: Moment,
  discs: readonly HostDiscState[],
  thrownOut: readonly ThrownOutWorld[],
): readonly FormationEvent[] {
  const events: FormationEvent[] = [];
  const put = (
    id: string,
    kind: FormationEvent['kind'],
    label: string,
    targetId: string,
    ageMyr: number,
    durationMyr: number,
    strength: number,
    strengthUnit: string,
    significance: number,
    summary: string,
    inputs: Readonly<Record<string, number>>,
  ) => {
    const startMoment = momentAtAgeMyr(birthMoment, ageMyr - 0.3 * durationMyr);
    const peakMoment = momentAtAgeMyr(birthMoment, ageMyr);
    const endMoment = momentAtAgeMyr(birthMoment, ageMyr + 0.7 * durationMyr);
    events.push({ id, kind, label, targetId, ageMyr, startMoment, peakMoment, endMoment, strength, strengthUnit, significance, summary, inputs });
  };

  put('collapse', 'core-collapse', 'Molecular core collapse', matureSystem.bodies[0]?.id ?? 'A', 0, 0.12,
    matureSystem.bodies.filter(b => b.kind === 'star').reduce((s, b) => s + b.mass, 0) / SUN_KG / 0.4, 'M_sun', 1.0,
    'Dense filament core exceeded Jeans stability and began inside-out free-fall collapse.',
    { starCount: matureSystem.bodies.filter(b => b.kind === 'star').length });

  for (const disc of discs) {
    if (disc.lifetimeMyr > 0) {
      put(`disc-birth:${disc.hostId}`, 'disc-birth', `Centrifugal disc around ${disc.hostId}`, disc.hostId, 0.05, 0.15,
        0.08 * disc.targetHostMassKg / SUN_KG, 'M_sun', 0.9,
        'Angular momentum of the rotating envelope landed inside the centrifugal radius and spread into a viscous disc.',
        { scaleAu: disc.scaleAu, fuvFluxG0: disc.fuvFluxG0 });
      put(`disc-end:${disc.hostId}`, 'disc-dispersed', `Gas disc dispersed around ${disc.hostId}`, disc.hostId, disc.lifetimeMyr, 0.25,
        disc.fuvFluxG0, 'G0', 0.88,
        disc.lifetimeMyr < disc.unboiledLifetimeMyr
          ? 'External FUV radiation from nearby massive stars boiled the outer disc while internal winds cleared the cavity.'
          : 'Internal X-ray/EUV photoevaporation opened an inner hole and cleared the remaining gas.',
        { lifetimeMyr: disc.lifetimeMyr, unboiledLifetimeMyr: disc.unboiledLifetimeMyr });
    }
    const hostPlanets = matureSystem.bodies.filter(b => b.kind === 'planet' && b.about === disc.hostId && b.orbit);
    for (const p of hostPlanets) {
      const aAu = p.orbit!.a / AU;
      const formedAu = p.mix?.formedAu ?? aAu;
      if (p.make === 'giant' || p.make === 'neptune') {
        const isoAge = Math.min(0.45 * Math.max(disc.lifetimeMyr, 0.5), 1.4);
        put(`iso:${p.id}`, 'pebble-isolation', `${p.name} reached pebble isolation`, p.id, isoAge, 0.2,
          p.mass / EARTH_KG, 'M_earth', 0.75,
          'Growing core opened a pressure bump that halted drifting pebbles and let its envelope cool.',
          { formedAu, finalAu: aAu });
      }
      if (p.make === 'giant') {
        const runAge = Math.max(0.6, 0.62 * disc.lifetimeMyr);
        put(`runaway:${p.id}`, 'gas-runaway', `${p.name} runaway gas capture`, p.id, runAge, 0.3,
          p.mass / EARTH_KG, 'M_earth', 0.86,
          'Envelope self-gravity triggered rapid gas inflow and carved a deep gap in the protoplanetary disc.',
          { massEarths: p.mass / EARTH_KG, orbitAu: aAu });
      }
      if (formedAu > 1.18 * aAu) {
        put(`mig:${p.id}`, 'migration', `${p.name} inward disc migration`, p.id, 0.75 * Math.max(disc.lifetimeMyr, 0.5), 0.5 * Math.max(disc.lifetimeMyr, 0.5),
          formedAu - aAu, 'AU', 0.74,
          'Disc-planet Lindblad and corotation torques carried the world inward from its birth zone before gas dispersal.',
          { formedAu, finalAu: aAu });
      }
      const pSeed = p.seed ?? byName(matureSystem.spec.seed, 'body', p.id);
      const moons = matureSystem.bodies.filter(m => m.kind === 'moon' && m.about === p.id && !m.twin);
      const bigRockyMoon = p.make !== 'giant' && p.make !== 'neptune'
        ? moons.find(m => m.mass > 0.002 * p.mass && m.make !== 'soot')
        : undefined;
      if (bigRockyMoon) {
        const impAge = Math.max(disc.lifetimeMyr + 12, 24 + 62 * draw(pSeed, 'hist.imp.moon'));
        put(`impact-moon:${p.id}`, 'impact-moon', `Moon-forming giant impact on ${p.name}`, p.id, impAge, 0.05,
          bigRockyMoon.mass / p.mass, 'mass ratio', 0.92,
          `An oblique giant impact threw a silicate debris disc into orbit that accreted into ${bigRockyMoon.name} at 3.5 planet radii.`,
          { moonMassKg: bigRockyMoon.mass, planetMassKg: p.mass });
      }
      if (!p.locked && p.tilt > 0.45) {
        const tiltAge = Math.max(disc.lifetimeMyr + 8, 18 + 55 * draw(pSeed, 'hist.imp.tilt'));
        put(`impact-tilt:${p.id}`, 'impact-tilt', `Axis-tilting impact on ${p.name}`, p.id, tiltAge, 0.02,
          (p.tilt * 180) / Math.PI, 'deg', 0.80,
          'Off-centre collision with a protoplanet tipped the spin pole to its lasting obliquity.',
          { tiltDeg: (p.tilt * 180) / Math.PI });
      }
      if (p.mix && p.mix.iron > 0.38 && p.make !== 'giant' && p.make !== 'neptune') {
        const stripAge = Math.max(disc.lifetimeMyr + 6, 14 + 40 * draw(pSeed, 'hist.imp.mantle'));
        put(`impact-mantle:${p.id}`, 'impact-mantle', `Mantle-stripping impact on ${p.name}`, p.id, stripAge, 0.02,
          p.mix.iron, 'iron share', 0.83,
          'High-speed grazing collision stripped part of the outer silicate mantle, leaving an iron-rich interior.',
          { ironShare: p.mix.iron, lostShare: p.mix.lost });
      }
      if (p.ring) {
        put(`ring:${p.id}`, 'ring-formed', `Rings formed around ${p.name}`, p.id, ringFormedMyr(matureSystem, p), 0.5,
          p.ring.depth, 'optical depth', 0.77,
          'Tidal disruption inside the Roche limit spread moon or comet matter into a ring sheet.',
          { innerM: p.ring.inner, outerM: p.ring.outer, iceShare: p.ring.ice });
      }
    }
    if (hostPlanets.length >= 2) {
      const rSeed = byName(matureSystem.spec.seed, 'place', `res:${disc.hostId}`);
      // source: Dai et al. 2024, AJ 168, 239 (arXiv:2406.06885), ~70% born resonant, most break between 10 and 100 Myr
      if (draw(rSeed, 'res.born') < 0.70 && draw(rSeed, 'res.breaks') < 0.78) {
        const breakAge = Math.max(disc.lifetimeMyr + 2, 8 + 75 * det.pow(draw(rSeed, 'res.when'), 1.4));
        put(`res-break:${disc.hostId}`, 'resonance-break', `Resonant chain broke around ${disc.hostId}`, disc.hostId, breakAge, 1.5,
          hostPlanets.length, 'worlds', 0.81,
          'Overstable librations and planetesimal scattering broke the natal mean-motion resonant chain into wider eccentric lanes.',
          { planetCount: hostPlanets.length });
      }
    }
  }

  for (const ej of thrownOut) {
    put(`eject:${ej.id}`, 'world-ejected', `Ejected world ${ej.id} scattered into interstellar space`, ej.bornAbout,
      ej.ejectedAtMyr, 0.6, ej.massKg / EARTH_KG, 'M_earth', 0.89,
      'Close gravitational encounters pumped eccentricity past unity, unbinding the planet as a galaxy drifter.',
      { massEarths: ej.massKg / EARTH_KG, escapeSpeedKmPerS: ej.escapeSpeedKmPerS, formedAu: ej.formedAu });
  }

  if (matureSystem.belts.length > 0 || matureSystem.bodies.some(b => b.kind === 'planet')) {
    const maxLife = Math.max(...discs.map(d => d.lifetimeMyr), 3);
    const rainPeak = maxLife + 45;
    put('late-rain', 'late-rain', 'Late rain of planetesimals and volatile veneer', matureSystem.bodies[0]?.id ?? 'A',
      rainPeak, 180, matureSystem.belts.reduce((s, b) => s + b.mass, EARTH_KG * 0.02) / EARTH_KG, 'M_earth', 0.79,
      'Leftover outer-belt planetesimals scattered inward by migrating giants delivered water veneer and heavy cratering.',
      { beltCount: matureSystem.belts.length });
  }

  return events.sort((a, b) => a.ageMyr - b.ageMyr || (a.id < b.id ? -1 : 1));
}

export function bareHistoryEpochs(
  birthMoment: Moment,
  discs: readonly HostDiscState[],
  settledAgeMyr: number,
  todayAgeMyr: number,
): readonly HistoryEpoch[] {
  const maxDiscMyr = Math.max(...discs.map(d => d.lifetimeMyr), 2.5);
  const stepsList: readonly { stage: BirthStage; label: string; ageMyr: number; summary: string }[] = [
    { stage: 'cloud', label: 'Pre-stellar filament & core', ageMyr: -0.4, summary: 'Cold dense gas and sub-micron dust before singular collapse.' },
    { stage: 'falling-gas', label: 'Infalling envelope & bipolar jet', ageMyr: 0.15, summary: 'Class 0/I protostar fed by rotating infall streamers and driving a knotted jet.' },
    { stage: 'disc', label: 'Protoplanetary disc & growing worlds', ageMyr: Math.min(1.2, 0.5 * maxDiscMyr), summary: 'Pebbles settle to the midplane; growing planets carve gaps and migrate.' },
    { stage: 'belts', label: 'Giant impacts, wandering & young debris', ageMyr: Math.min(settledAgeMyr * 0.55, maxDiscMyr + 25), summary: 'Gas is gone; resonant chains relax, moons form by giant impact, and belts grind.' },
    { stage: 'finished', label: 'Mature settled system', ageMyr: Math.max(todayAgeMyr, settledAgeMyr), summary: 'Stable orbits on rails, differentiated worlds, causal rings, and faded debris.' },
  ];
  return stepsList.map(s => ({ ...s, moment: momentAtAgeMyr(birthMoment, s.ageMyr) }));
}

const STARS_SETTLED_MYR = 35;

export function systemBodiesAtEarlyAge(
  matureSystem: StarSystem,
  discs: readonly HostDiscState[],
  embryos: readonly GrowingWorld[],
  thrownOut: readonly ThrownOutWorld[],
  events: readonly FormationEvent[],
  ageMyr: number,
  settledAgeMyr: number,
  moment: Moment,
): StarSystem {
  if (ageMyr < 0) return { spec: matureSystem.spec, bodies: [], pairs: [], belts: [] };
  const todayMyr = matureSystem.spec.age * 1000;
  if (ageMyr >= settledAgeMyr && Math.abs(ageMyr - todayMyr) < 1e-6) return matureSystem;
  const embryoById = new Map(embryos.map(e => [e.bodyId, e]));
  const discByHost = new Map(discs.map(d => [d.hostId, d]));
  const bodies: Body[] = [];
  const moonLane = (b: Body, age: number): number => {
    const impact = events.find(ev => ev.kind === 'impact-moon' && ev.targetId === b.about);
    const parent = matureSystem.bodies.find(p => p.id === b.about);
    if (!impact || !parent || !b.orbit) return b.orbit?.a ?? 0;
    // source: tidal recession, da/dt as a^-11/2 (Goldreich & Soter 1966, Icarus 5, 375), from 3.5 planet radii after the blow.
    const share = clamp((age - impact.ageMyr) / Math.max(todayMyr - impact.ageMyr, 1), 0, 1);
    const from = det.pow(3.5 * parent.radius, 6.5);
    return det.pow(from + (det.pow(b.orbit.a, 6.5) - from) * share, 1 / 6.5);
  };

  for (const b of matureSystem.bodies) {
    if (b.kind === 'star') {
      const disc = discByHost.get(b.id);
      if (disc && ageMyr < STARS_SETTLED_MYR) {
        const tempK = Math.max(disc.effectiveTemperatureK, 2500);
        const radiusM = radiusMFromPower(disc.totalLuminosityWatts, tempK);
        bodies.push({ ...b, mass: disc.hostMassKg, radius: radiusM, temperature: tempK, warmth: tempK });
      } else {
        bodies.push(b);
      }
      continue;
    }
    if (b.kind === 'planet') {
      const em = embryoById.get(b.id);
      if (!em) {
        bodies.push(b);
        continue;
      }
      const tiltImpact = events.find(ev => ev.kind === 'impact-tilt' && ev.targetId === b.id);
      const tilt = tiltImpact && ageMyr < tiltImpact.ageMyr ? Math.min(b.tilt, 0.05) : b.tilt;
      const resBreak = events.find(ev => ev.kind === 'resonance-break' && ev.targetId === b.about);
      const calmOrbit = (discByHost.get(b.about ?? '')?.alive ?? false) || (resBreak !== undefined && ageMyr < resBreak.ageMyr);
      const orbit: Orbit | null = b.orbit
        ? { ...b.orbit, a: em.currentAu * AU, e: calmOrbit ? Math.min(b.orbit.e, 0.012) : b.orbit.e, inc: calmOrbit ? Math.min(b.orbit.inc, 0.008) : b.orbit.inc }
        : null;
      const ring = b.ring && ageMyr >= ringFormedMyr(matureSystem, b) ? b.ring : undefined;
      bodies.push({ ...b, mass: em.currentMassKg, radius: em.radiusM, orbit, tilt, ring });
      continue;
    }
    if (b.kind === 'moon') {
      if (b.twin) {
        const scale = (b.about ? embryoById.get(b.about)?.growthShare : undefined) ?? 1;
        bodies.push({ ...b, mass: Math.max(1e19, b.mass * scale), radius: b.radius * det.pow(Math.max(scale, 1e-3), 1 / 3) });
        continue;
      }
      const impact = events.find(ev => ev.kind === 'impact-moon' && ev.targetId === b.about);
      if (impact && ageMyr < impact.ageMyr) continue;
      const parentEm = b.about ? embryoById.get(b.about) : undefined;
      if (parentEm && parentEm.growthShare < 0.25) continue;
      bodies.push(impact && b.orbit ? { ...b, orbit: { ...b.orbit, a: moonLane(b, ageMyr) } } : b);
      continue;
    }
    const hostDisc = b.about ? discByHost.get(b.about) : undefined;
    if (hostDisc && hostDisc.alive && ageMyr < 0.5 * hostDisc.lifetimeMyr) continue;
    bodies.push(b);
  }

  const massAt = (id: string, age: number): number => {
    const pair = matureSystem.pairs.find(p => p.id === id);
    if (pair) return massAt(pair.members[0], age) + massAt(pair.members[1], age);
    const b = matureSystem.bodies.find(x => x.id === id)!;
    if (b.kind === 'star') {
      const disc = discByHost.get(b.id);
      return disc && age < STARS_SETTLED_MYR ? Math.max(starTrackAtAge(disc.targetHostMassKg / SUN_KG, age, matureSystem.spec.metals).currentMassSuns, 0.02) * SUN_KG : b.mass;
    }
    const disc = b.about ? discByHost.get(b.about) : undefined;
    if (b.kind === 'planet' && b.orbit && disc) return growthOf(matureSystem, b, disc, age).massKg;
    const parent = b.twin ? matureSystem.bodies.find(p => p.id === b.about) : undefined;
    const parentDisc = parent?.about ? discByHost.get(parent.about) : undefined;
    return parent && parentDisc ? Math.max(1e19, b.mass * growthOf(matureSystem, parent, parentDisc, age).share) : b.mass;
  };
  const changesUntil = Math.max(STARS_SETTLED_MYR, ...discs.map(d => d.lifetimeMyr));
  const early: StarSystem = { ...matureSystem, bodies, pairs: matureSystem.pairs.map(p => ({ ...p, orbit: { ...p.orbit } })) };
  const anchor = (orbit: Orbit, radPerS: (age: number) => number, endMyr: number, periodNowS: number, periodFinalS: number, fromMyr = 0): number =>
    anchoredPhase(orbit.phase, periodNowS, periodFinalS, turnsAhead(radPerS, 2 * Math.PI / periodFinalS, ageMyr, endMyr, fromMyr), moment);

  for (const pair of early.pairs) {
    const radPerS = (age: number) => Math.sqrt(G * massAt(pair.id, age) / det.whole(pair.orbit.a, 3));
    const final = matureSystem.pairs.find(p => p.id === pair.id)!;
    pair.orbit.phase = anchor(final.orbit, radPerS, changesUntil, periodOf(early, pair.id), periodOf(matureSystem, pair.id));
  }
  for (const [i, b] of bodies.entries()) {
    const final = matureSystem.bodies.find(x => x.id === b.id);
    if (!final?.orbit || !b.orbit || !b.about) continue;
    const disc = discByHost.get(b.about);
    const auAt = (age: number) => b.kind === 'planet' && disc ? growthOf(matureSystem, final, disc, age).currentAu * AU : b.kind === 'moon' && !b.twin ? moonLane(final, age) : final.orbit!.a;
    const radPerS = (age: number) => Math.sqrt(G * (massAt(b.about!, age) + massAt(b.id, age)) / det.whole(auAt(age), 3));
    const endMyr = b.kind === 'moon' && !b.twin ? Math.max(todayMyr, changesUntil) : changesUntil;
    const blow = b.kind === 'moon' ? events.find(ev => ev.kind === 'impact-moon' && ev.targetId === b.about) : undefined;
    bodies[i] = { ...b, orbit: { ...b.orbit, phase: anchor(final.orbit, radPerS, endMyr, periodOf(early, b.id), periodOf(matureSystem, b.id), blow?.ageMyr) } };
  }

  for (const ej of thrownOut) {
    if (ej.stateAtMoment === 'ejected') continue;
    bodies.push({
      id: ej.id,
      name: `Protoplanet ${ej.id}`,
      kind: 'planet',
      make: ej.make,
      about: ej.bornAbout,
      orbit: ej.orbitBeforeEjection,
      mass: ej.massKg,
      radius: ej.radiusM,
      temperature: 0,
      day: 36000,
      tilt: 0.05,
      lean: 0,
      turn: 0,
      locked: false,
      warmth: 120,
      air: 0,
      seed: ej.seed,
    });
  }

  const belts: Belt[] = evolvedBeltsAt(matureSystem, discs, ageMyr).map(eb => ({ ...eb.belt, mass: eb.currentMassKg }));
  return { ...early, belts };
}
