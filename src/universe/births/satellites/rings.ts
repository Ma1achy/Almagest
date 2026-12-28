import { hillFraction } from '../../../core/physics/orbits/roche';
import { byName, draw } from '../../../core/random/chain';
import type { Moment } from '../../time/clock';
import * as det from '../../../core/math/det';
import { clamp } from '../../systems/chance';
import { equator, places } from '../../systems/orbits/orbit';
import { AU, SUN_KG, massOf, starsUnder, type Body, type StarSystem } from '../../systems/record';
import { gravityM3KgS2 as G } from '../../../core/physics/orbits/period';
import type { RingCause, RingOriginRecord, RingResonanceFeature } from '../types';

const RAD_DEG = 180 / Math.PI;

function ringOrigin(whole: StarSystem, planet: Body): { readonly cause: RingCause; readonly agoMyr: number } {
  const ring = planet.ring!;
  const seed = byName(planet.seed ?? byName(whole.spec.seed, 'body', planet.id), 'part', 'ring.origin');
  const jetMoon = whole.bodies.some(m => m.kind === 'moon' && m.about === planet.id && !m.twin && (m.tide ?? 0) > 0.08 && m.make === 'ice');
  const cause: RingCause = ring.depth < 1e-2 && jetMoon ? 'moon-jets'
    : ring.ice >= 0.7 || ring.depth >= 0.25 ? 'broken-moon'
      : draw(seed, 'ring.cause') < 0.62 ? 'caught-comet' : 'primordial-roche';
  // source: Cuzzi & Estrada 1998, Icarus 132, 1 & Kempf et al. 2023, Science Adv. 9, eadf8537, dust from outside darkens pure ice within 100 to 400 Myr
  const age = draw(seed, 'ring.age');
  return { cause, agoMyr: cause === 'moon-jets' ? 15 + 85 * age : ring.ice >= 0.85 ? 50 + 340 * age : 450 + 3600 * age };
}

export function ringFormedMyr(whole: StarSystem, planet: Body): number {
  const todayMyr = whole.spec.age * 1000;
  return Math.max(Math.min(todayMyr, 8), todayMyr - ringOrigin(whole, planet).agoMyr);
}

export function causalRingsOf(system: StarSystem, moment: Moment, currentAgeMyr: number, whole: StarSystem = system): readonly RingOriginRecord[] {
  const where = places(system, moment);
  const out: RingOriginRecord[] = [];

  for (const planet of system.bodies) {
    if (!planet.ring || planet.ring.depth <= 0) continue;
    const { ring } = planet;
    const rSeed = byName(planet.seed ?? byName(system.spec.seed, 'body', planet.id), 'part', 'ring.origin');
    const moons = system.bodies
      .filter(m => m.kind === 'moon' && m.about === planet.id && m.orbit && !m.twin)
      .sort((a, b) => a.orbit!.a - b.orbit!.a);
    const final = whole.bodies.find(b => b.id === planet.id) ?? planet;
    const { cause } = ringOrigin(whole, final);
    const formedMyr = ringFormedMyr(whole, final);
    if (currentAgeMyr < formedMyr) continue;
    const ageMyr = currentAgeMyr - formedMyr;
    // source: Salmon et al. 2010, Icarus 209, 771, viscous spreading lifetime scales as Sigma^-1 and tau^-1
    const lifetimeMyr = cause === 'moon-jets'
      ? 2500
      : clamp(380 / Math.max(ring.depth, 0.05) * (0.7 + 0.6 * draw(rSeed, 'ring.life')), 40, 12000);

    const waterIceShare = clamp(ring.ice, 0, 0.98);
    const remaining = 1 - waterIceShare;
    const sootRatio = cause === 'caught-comet' ? 0.58 : cause === 'broken-moon' ? 0.16 : 0.32;
    const organicSootShare = remaining * sootRatio;
    const silicateRockShare = remaining - organicSootShare;

    // source: Colwell et al. 2009, Saturn from Cassini-Huygens: effective opacity kappa ~ 0.012 m2/kg for cm-m ice boulders, higher for micron jet dust
    const opacityM2PerKg = cause === 'moon-jets' ? 18 : ring.depth < 0.01 ? 1.4 : 0.014;
    const ringAreaM2 = Math.PI * Math.max(ring.outer * ring.outer - ring.inner * ring.inner, 1);
    const massKg = (ring.depth / opacityM2PerKg) * ringAreaM2;

    const features: RingResonanceFeature[] = [];
    for (const moon of moons) {
      const aMoon = moon.orbit!.a;
      const qMoon = moon.mass / Math.max(planet.mass, 1);
      // source: Goldreich & Tremaine 1978, Icarus 34, 240 & Murray & Dermott 1999 §10.4: inner Lindblad resonances at r_ILR = a_m * (p / (p + order))^(2/3), order = 1..3
      for (let order = 1; order <= 3; order++) {
        for (let p = 1; p <= 6; p++) {
          if (order > 1 && p > 2) continue;
          const resRadiusM = aMoon * det.pow(p / (p + order), 2 / 3);
          if (resRadiusM <= ring.inner * 1.01 || resRadiusM >= ring.outer * 0.99) continue;
          const label = `${p + order}:${p}`;
          const eccFactor = order === 1 ? 1 : det.pow(Math.max(moon.orbit!.e, 0.003), order - 1);
          const effectiveQ = qMoon * eccFactor;
          const hillM = resRadiusM * hillFraction(Math.max(effectiveQ, 1e-15));
          if (p <= 3 && effectiveQ >= 1.5e-8) {
            const widthM = clamp(2.4 * hillM * Math.sqrt(p), 4e3, 0.08 * (ring.outer - ring.inner));
            features.push({
              kind: 'gap',
              moonId: moon.id,
              resonance: label,
              radiusM: resRadiusM,
              widthM,
              amplitude: clamp(0.55 + 0.44 * smooth1(effectiveQ / 1e-6), 0.25, 0.995),
              wavelengthScaleM2: 0,
            });
          }
          if (effectiveQ >= 1e-10) {
            // source: Shu 1984 spiral density wave dispersion scale ~ 3 * pi * G * Sigma * r^4 / (G * M_p * (p + order))
            const sigmaKgM2 = ring.depth / opacityM2PerKg;
            const waveScaleM2 = Math.max(1e6, (3 * Math.PI * sigmaKgM2 * det.whole(resRadiusM, 4)) / (planet.mass * (p + order)));
            features.push({
              kind: 'density-wave',
              moonId: moon.id,
              resonance: label,
              radiusM: resRadiusM,
              widthM: clamp(Math.sqrt(waveScaleM2) * 35, 2e4, 0.18 * (ring.outer - ring.inner)),
              amplitude: clamp(det.pow(effectiveQ * 1e7, 0.45) * 0.25, 0.02, 0.65),
              wavelengthScaleM2: waveScaleM2,
            });
          }
          if (moon.orbit!.inc > 0.002 && effectiveQ >= 5e-10 && p <= 4) {
            const sigmaKgM2 = ring.depth / opacityM2PerKg;
            const waveScaleM2 = Math.max(1e6, (3 * Math.PI * sigmaKgM2 * det.whole(resRadiusM, 4)) / (planet.mass * (p + order)));
            features.push({
              kind: 'bending-wave',
              moonId: moon.id,
              resonance: label,
              radiusM: resRadiusM,
              widthM: clamp(Math.sqrt(waveScaleM2) * 28, 1.5e4, 0.14 * (ring.outer - ring.inner)),
              amplitude: clamp(moon.orbit!.inc * 18 * det.pow(effectiveQ * 1e7, 0.35), 0.01, 0.5),
              wavelengthScaleM2: -waveScaleM2,
            });
          }
        }
      }
    }

    // source: Mitchell et al. 2006, Science 311, 1587: spokes form near synchronous co-rotation radius when sun is near ring plane (|B_sun| < ~15 deg)
    const omegaSpin = (2 * Math.PI) / Math.max(Math.abs(planet.day), 600);
    const corotationRadiusM = det.pow((G * planet.mass) / (omegaSpin * omegaSpin), 1 / 3);
    const pole = equator(system, planet)[2];
    const suns = planet.about ? starsUnder(system, planet.about) : [];
    const primarySun = suns[0] ?? system.bodies.find(b => b.kind === 'star');
    const pPos = where.get(planet.id) ?? [0, 0, 0];
    const sPos = (primarySun && where.get(primarySun.id)) ?? [AU, 0, 0];
    const dx = sPos[0] - pPos[0], dy = sPos[1] - pPos[1], dz = sPos[2] - pPos[2];
    const dist = Math.max(det.hypot(dx, dy, dz), 1);
    const sinSunElev = clamp((dx * pole[0] + dy * pole[1] + dz * pole[2]) / dist, -1, 1);
    const sunElevationRad = det.asin(sinSunElev);
    const hasMagnetosphere = (planet.make === 'giant' || planet.make === 'neptune') && Math.abs(planet.day) < 2e5;
    const syncInRing = corotationRadiusM >= ring.inner * 0.92 && corotationRadiusM <= ring.outer * 1.08;
    const equinoxFactor = Math.max(0, 1 - Math.abs(sunElevationRad) / 0.28);
    const spokesStrength = hasMagnetosphere && syncInRing && ring.depth >= 0.05 ? clamp(equinoxFactor * 0.85, 0, 1) : 0;

    // source: Tremaine, Touma & Namouni 2009, AJ 137, 3706 (matched to src/kinds/cosmos/ring/tilted.ts laplaceRadius)
    const qRot = (omegaSpin * omegaSpin * det.whole(planet.radius, 3)) / (G * Math.max(planet.mass, 1));
    const j2 = Math.max(1e-5, (planet.make === 'giant' || planet.make === 'neptune' ? 0.34 : 0.16) * qRot);
    const hostStarKg = planet.about ? (massOf(system, planet.about) || SUN_KG) : SUN_KG;
    const starDistM = planet.orbit?.a ?? AU;
    const laplaceRadiusM = planet.radius * det.pow(j2 * det.whole(starDistM / planet.radius, 3) * (planet.mass / hostStarKg), 0.2);
    const freeCaptured = cause === 'caught-comet' && ageMyr < 400 && draw(rSeed, 'ring.free') < 0.38;
    const plane: RingOriginRecord['tilt']['plane'] = freeCaptured
      ? 'free'
      : ring.outer > 0.35 * laplaceRadiusM && planet.tilt > 0.05
        ? 'laplace'
        : 'equator';
    let inclinationDeg = 0;
    if (plane === 'free') inclinationDeg = 12 + 52 * draw(rSeed, 'ring.inc');
    if (plane === 'laplace') {
      const tilt = det.turn(planet.tilt / Math.PI);
      const ratio = 0.5 * det.whole(ring.outer / Math.max(laplaceRadiusM, 1), 5);
      inclinationDeg = 0.5 * det.atan2(ratio * tilt.s, 1 + ratio * tilt.c) * RAD_DEG;
    }
    const nodeDeg = plane === 'free' ? 360 * draw(rSeed, 'ring.node') : 0;
    const way: 1 | -1 = freeCaptured && draw(rSeed, 'ring.retro') < 0.45 ? -1 : 1;

    out.push({
      hostBodyId: planet.id,
      cause,
      ageMyr,
      lifetimeMyr,
      massKg,
      innerM: ring.inner,
      outerM: ring.outer,
      opticalDepth: ring.depth,
      matter: {
        waterIceShare,
        silicateRockShare,
        organicSootShare,
      },
      features,
      spokes: {
        active: spokesStrength > 0.05,
        corotationRadiusM,
        sunElevationRad,
        strengthShare: spokesStrength,
      },
      tilt: {
        plane,
        laplaceRadiusM,
        inclinationDeg,
        nodeDeg,
        way,
      },
    });
  }
  return out;
}

function smooth1(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

