import * as det from '../../../../core/math/det';
import { interp } from '../../../../core/math/table';
import { clamp, PI, TAU } from '../../../../core/math/vec';
import { gasConstantJMolK } from '../../../../core/physics/constants';
import { exitanceWm2, temperatureKFromFlux } from '../../../../core/physics/light/stellar';
import { draw } from '../../../../core/random/chain';
import type { PlanetFromBody } from '../../../../makers/land/planet-sites/living/of-body';
import { molar } from '../../../../makers/land/planet-sites/living/record';
import type { GiantRecord, GiantVortexRecord } from '../../../../makers/land/weather/records';
import { DAY, type Flow } from './flow';
import { KINDS } from './kinds';

const degrees = 180 / PI;

export function seededCirculation(
  planet: PlanetFromBody,
  radiusM: number,
  design: (typeof KINDS)[keyof typeof KINDS],
  base: Flow,
): GiantRecord {
  const spinRadS = TAU / planet.day;
  const warmthK = planet.internalFluxWm2 === undefined
    ? planet.warmth
    : temperatureKFromFlux(exitanceWm2(planet.warmth) + planet.internalFluxWm2);
  // source: isothermal scale height H=R*T/(mu*g) and the shallow-water gravity wave speed sqrt(gH).
  const waveSpeedMS = Math.sqrt(gasConstantJMolK * warmthK / molar(planet.gases));
  const referenceWaveMS = base.Ld * Math.SQRT2 * base.spin;
  const windScale = waveSpeedMS / referenceWaveMS;
  const referenceJetMS = Math.sqrt(base.jets.reduce((sum, [, wind]) => sum + wind * wind, 0) / base.jets.length);
  const jetMS = Math.min(waveSpeedMS, referenceJetMS * windScale);
  // source: Rhines 1975 JFM 69, 417–443. One alternating jet per half wavelength pi*sqrt(U/beta), with beta=2*Omega/R.
  const rhinesM = Math.sqrt(jetMS * radiusM / (2 * spinRadS));
  const perHemisphere = clamp(Math.round(radiusM / (2 * rhinesM)), 1, 64);
  const spacingDeg = 90 / (perHemisphere + 1);
  const jetLats = Array.from({ length: 2 * perHemisphere + 1 }, (_, i) =>
    (i - perHemisphere + 0.5 * (draw(planet.seed, 'giant.jet.latitude', i) - 0.5)) * spacingDeg);
  const jetWinds = jetLats.map((lat, i) => (i % 2 === perHemisphere % 2 ? 1 : -1)
    * jetMS * Math.cos(lat / degrees));
  jetLats.unshift(-90);
  jetLats.push(90);
  jetWinds.unshift(0);
  jetWinds.push(0);
  const [cloudLow, cloudHigh] = [Math.min(...design.bands.map(row => row[1])), Math.max(...design.bands.map(row => row[1]))];
  const designLats = design.bands.map(row => row[0]);
  const bandClouds = jetLats.map((lat, i) => {
    const middle = interp(lat, designLats, design.bands.map(row => row[1]));
    const end = jetWinds[i]! < 0 ? cloudLow : cloudHigh;
    return middle + (end - middle) * Math.cos(lat / degrees);
  });
  const deformationRadiusM = waveSpeedMS / (Math.SQRT2 * spinRadS);
  const eddyRadiusM = Math.min(radiusM, deformationRadiusM, rhinesM);
  const scaledRadii = base.stormR.map(r => r * eddyRadiusM / base.Ld);
  const stormRadiiM = [scaledRadii[0]!, scaledRadii[1]!] as const;
  const vortices = vorticesOf(planet.seed, base, radiusM, eddyRadiusM, windScale, jetLats, jetWinds);
  const stormLifeDays = base.stormLife / windScale * eddyRadiusM / base.Ld;
  const stormCount = base.storms * base.stormLife * (radiusM / base.R) ** 2;
  return {
    name: design.name, bandLats: jetLats, bandClouds,
    bandDyes: jetLats.map(lat => interp(lat, designLats, design.bands.map(row => row[2]))),
    bandRoughs: jetLats.map(lat => interp(lat, designLats, design.bands.map(row => row[3]))),
    jetLats, jetWinds, reliefKm: (design.relief || 12) * windScale * windScale,
    // source: ESTIMATE, the spread of measured envelope metals about a mass class, a factor of a few
    metals: design.metals * det.exp(1.2 * (draw(planet.seed, 'giant.metals') - 0.5)),
    ...planet.still && design.far?.day && { day: design.far.day, night: design.far.night, shiftDeg: design.far.shift },
    deformationRadiusM, waves: [], vortices, stormsPerDay: stormCount / stormLifeDays, stormLifeDays, stormRadiiM,
    stormLats: jetLats, stormWeights: jetWinds.map(wind => Math.abs(wind) / jetMS),
  };
}

function vorticesOf(
  seed: number, base: Flow, radiusM: number, eddyRadiusM: number, windScale: number,
  jetLats: readonly number[], jetWinds: readonly number[],
): GiantVortexRecord[] {
  const count = Math.min(jetLats.length - 2, Math.max(1, Math.round(base.vortices.length * (radiusM / base.R) ** 2)));
  return Array.from({ length: count }, (_, i) => {
    const sample = (name: string) => draw(seed, 'giant.vortex.' + name, i);
    const basis = base.vortices[Math.floor(sample('basis') * base.vortices.length)];
    const latRad = Math.asin(2 * sample('latitude') - 1);
    const latDeg = latRad * degrees;
    const carryMS = interp(latDeg, jetLats, jetWinds);
    return {
      lonDeg: sample('longitude') * 360, latDeg,
      radiusM: eddyRadiusM * (basis?.[2] ?? base.stormR[1]) / base.Ld,
      aspectRatio: basis?.[3] ?? 1,
      peakSpeedMS: basis ? Math.abs(basis[4]) * windScale : Math.abs(carryMS),
      driftDegPerDay: carryMS * DAY * degrees / (radiusM * Math.cos(latRad)),
      anticyclonic: sample('direction') >= base.cyclones,
    };
  });
}
