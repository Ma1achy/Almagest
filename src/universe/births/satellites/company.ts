import { solarLuminosityW } from '../../../core/physics/constants';
import { byName, childOf, draw } from '../../../core/random/chain';
import { phase, rate, type Moment } from '../../time/clock';
import * as det from '../../../core/math/det';
import { balance, solid } from '../../systems/bodies';
import { Chance, clamp, ten } from '../../systems/chance';
import { along, eccentricAnomaly } from '../../../core/physics/orbits/ellipse';
import { orbitAxes, phaseOf, places } from '../../systems/orbits/orbit';
import { ground } from '../../systems/air/planet';
import { bodyAlbedo } from '../../systems/air/albedo';
import { AU, DAY, EARTH_KG, EARTH_M, SUN_KG, luminosity, massOf, starsUnder, type Body, type Orbit, type StarSystem, type Vector3 } from '../../systems/record';
import { kepler3 } from '../../../core/physics/orbits/period';
import type { DeadSunWorldRecord, TrojanWorldRecord } from '../types';

const SUN_W = solarLuminosityW;
const TAU = 2 * Math.PI;
// source: Gascheau 1843 & Routh 1875, L4/L5 equilateral linear stability limit mu < (1 - sqrt(23/27))/2 ≈ 0.03852
const ROUTH_MU_LIMIT = 0.03852;
// source: Wolszczan & Frail 1992, Nature 355, 145 (planets of a pulsar); at most about 1 in 100 has them (Kerr et al. 2015, ApJL 809, L11), cited from memory.
const FALLBACK_SHARE = 0.01;

export function trojansAt(system: StarSystem, moment: Moment): readonly TrojanWorldRecord[] {
  const where = places(system, moment);
  const out: TrojanWorldRecord[] = [];

  for (const leader of system.bodies) {
    if (leader.kind !== 'planet' || !leader.orbit || !leader.about) continue;
    if (leader.orbit.e >= 0.28) continue;
    const hostKg = massOf(system, leader.about) || SUN_KG;
    const mu = leader.mass / (hostKg + leader.mass);
    if (mu >= ROUTH_MU_LIMIT || mu < 1e-6) continue;

    const tSeed = byName(leader.seed ?? byName(system.spec.seed, 'body', leader.id), 'place', 'trojans');
    const isGiant = leader.make === 'giant' || leader.make === 'neptune';
    // source: Laughlin & Chambers 2002, AJ 124, 592 & Lillo-Box et al. 2018: giants often trap dwarf/asteroid Trojans; ~3% of calm orbits keep a substantial co-orbital world
    const chanceHas = isGiant ? 0.48 : 0.04;
    if (draw(tSeed, 'tr.has') >= chanceHas) continue;

    const suns = starsUnder(system, leader.about);
    const watts = suns.reduce((s, st) => s + luminosity(st), 0);
    const aAu = leader.orbit.a / AU;
    const flux = (watts / SUN_W) / Math.max(aAu * aAu, 1e-8);
    const hostPos = where.get(leader.about) ?? [0, 0, 0];
    const axes = orbitAxes(system, leader.about, leader.orbit);
    const leaderTurn = phaseOf(system, leader.id, leader.orbit, moment);

    const points: readonly ('L4' | 'L5')[] = draw(tSeed, 'tr.both') < 0.35
      ? ['L4', 'L5']
      : [draw(tSeed, 'tr.which') < 0.58 ? 'L4' : 'L5'];

    for (const [idx, point] of points.entries()) {
      const subSeed = childOf(tSeed, 'body', idx);
      const c = new Chance(subSeed >>> 0, 0x74726f6a);
      const worldTrojan = draw(subSeed, 'tr.world') < (isGiant ? 0.08 : 0.65);
      const massEarths = worldTrojan
        ? clamp(0.06 * ten(0.75 * c.n(5, 0, 0)), 0.01, Math.min(2.2, 0.25 * (leader.mass / EARTH_KG)))
        : clamp(1e-5 * ten(0.8 * c.n(5, 0, 0)), 1e-7, 4e-3);
      if ((leader.mass + massEarths * EARTH_KG) / (hostKg + leader.mass) >= ROUTH_MU_LIMIT) continue;

      const icy = aAu >= 2.7 * det.pow(hostKg / SUN_KG, 1.2);
      const water = icy ? 0.38 : 0.001 * (system.spec.wet ?? 1);
      const iron = icy ? 0.12 : 0.26;
      const radiusEarths = solid(massEarths, iron, water);
      const bareK = balance(watts / SUN_W, aAu, 0, leader.orbit.e);
      const surf = worldTrojan
        ? ground(c.n(12, 0, 1), massEarths, radiusEarths, water, flux, bareK, hostKg / SUN_KG, icy)
        : { air: 0, make: (icy ? 'ice' : 'rock') as Body['make'] };
      const warmth = balance(watts / SUN_W, aAu, bodyAlbedo(surf.make, surf.air), leader.orbit.e);

      // source: Murray & Dermott 1999, Solar System Dynamics §3.9, tadpole libration frequency omega_lib ≈ n * sqrt(27/4 * mu)
      const leaderPeriodS = kepler3(leader.orbit.a, hostKg + leader.mass);
      const librationPeriodS = leaderPeriodS / Math.max(Math.sqrt(6.75 * mu), 1e-4);
      const librationAmplitudeRad = 0.03 + 0.16 * draw(subSeed, 'tr.amp');
      const librationTurn = phase(moment, rate(librationPeriodS)) + draw(subSeed, 'tr.lib0');
      const baseOffsetTurns = point === 'L4' ? 1 / 6 : -1 / 6;
      const phaseOffsetRad = baseOffsetTurns * TAU + librationAmplitudeRad * det.sin(TAU * librationTurn);
      const trojanTurn = leaderTurn + phaseOffsetRad / TAU;
      const relM = along(leader.orbit, eccentricAnomaly(trojanTurn - Math.floor(trojanTurn), leader.orbit.e), axes);
      const positionM: Vector3 = [hostPos[0] + relM[0], hostPos[1] + relM[1], hostPos[2] + relM[2]];

      const id = `${leader.id}-${point}`;
      const name = `${point} Trojan of ${leader.name}`;
      const orbit: Orbit = {
        ...leader.orbit,
        phase: (leader.orbit.phase + baseOffsetTurns + 1) % 1,
      };
      const body: Body = {
        id,
        name,
        kind: worldTrojan ? 'planet' : 'dwarf',
        make: surf.make,
        about: leader.about,
        orbit,
        mass: massEarths * EARTH_KG,
        radius: radiusEarths * EARTH_M,
        temperature: 0,
        day: DAY * (0.35 + 1.4 * draw(subSeed, 'tr.day')),
        tilt: 0.25 * draw(subSeed, 'tr.tilt'),
        lean: TAU * draw(subSeed, 'tr.lean'),
        turn: draw(subSeed, 'tr.turn'),
        locked: false,
        warmth,
        air: surf.air,
        seed: subSeed,
      };

      out.push({
        id,
        name,
        point,
        leaderPlanetId: leader.id,
        hostId: leader.about,
        massKg: body.mass,
        radiusM: body.radius,
        make: body.make,
        librationAmplitudeRad,
        phaseOffsetRad,
        positionM,
        body,
      });
    }
  }
  return out;
}

export function deadSunWorldsOf(system: StarSystem): readonly DeadSunWorldRecord[] {
  const records: DeadSunWorldRecord[] = [];

  for (const star of system.bodies) {
    if (star.kind !== 'star' || !star.gone) continue;
    const remnantKind = star.gone.kind;
    if (remnantKind === 'white dwarf') {
      // source: Veras 2016, R. Soc. Open Sci. 3, 150571, adiabatic orbital expansion a_final / a_init = M_init / M_wd
      const drift = star.gone.born / Math.max(star.mass / SUN_KG, 0.2);
      const survivors = system.bodies.filter(b => b.kind === 'planet' && b.about === star.id && b.orbit);
      for (const w of survivors) {
        const currentAu = w.orbit!.a / AU;
        records.push({
          bodyId: w.id,
          hostStarId: star.id,
          remnantKind,
          origin: 'adiabatic-survivor',
          preDeathOrbitAu: currentAu / Math.max(drift, 1),
          currentOrbitAu: currentAu,
          massKg: w.mass,
          make: w.make,
        });
      }
      continue;
    }

    const fSeed = byName(star.seed ?? byName(system.spec.seed, 'body', star.id), 'system', 'fallback');
    if (draw(fSeed, 'fb.has') >= FALLBACK_SHARE) continue;
    const count = 1 + Math.floor(3 * draw(fSeed, 'fb.n'));
    let aAu = 0.18 + 0.18 * draw(fSeed, 'fb.a0');
    for (let k = 0; k < count; k++) {
      const pSeed = childOf(fSeed, 'body', k);
      const massEarths = 0.02 + 3.8 * det.pow(draw(pSeed, 'fb.m'), 1.8);
      const make: Body['make'] = 'rock';
      const id = `${star.id}f${k + 1}`;
      records.push({
        bodyId: id,
        hostStarId: star.id,
        remnantKind,
        origin: 'fallback-disc',
        preDeathOrbitAu: aAu,
        currentOrbitAu: aAu,
        massKg: massEarths * EARTH_KG,
        make,
      });
      aAu *= 1.45 + 0.45 * draw(pSeed, 'fb.step');
    }
  }

  return records;
}
