import { cbrt, exp, log, pow, pow10 } from '../../math/det';
import { G } from '../dynamics/units';
import type { Expansion } from './expansion';

// source: Sheth & Tormen 1999, MNRAS 308, 119, eqs. 10 and 12. Eulerian peak-background split.
export function haloesOf(law: Expansion, sigmaRadiusMpc: (radiusMpc: number) => number, growth: (z: number) => number) {
  const { meanSolarPerMpc3 } = law;
  const collapseThreshold = 1.686, shape = 0.707, exponent = 0.3;
  const radiusMpc = (massSolar: number) => cbrt(3 * massSolar / (4 * Math.PI * meanSolarPerMpc3));
  const massSolarIn = (radiusMpc: number) => 4 * Math.PI / 3 * meanSolarPerMpc3 * radiusMpc * radiusMpc * radiusMpc;
  const sigmaMassSolar = (massSolar: number) => sigmaRadiusMpc(radiusMpc(massSolar));
  const peakSquared = (massSolar: number, linearGrowth: number) => {
    const height = collapseThreshold / (sigmaMassSolar(massSolar) * linearGrowth);
    return shape * height * height;
  };
  function haloesPerLnMassMpc3(massSolar: number, linearGrowth: number) {
    const x = peakSquared(massSolar, linearGrowth);
    const slope = log(sigmaMassSolar(massSolar / 1.05) / sigmaMassSolar(massSolar * 1.05)) / (2 * log(1.05));
    const multiplicity = 0.3222 * Math.sqrt(2 * x / Math.PI) * (1 + pow(x, -exponent)) * exp(-x / 2);
    return meanSolarPerMpc3 / massSolar * multiplicity * slope;
  }
  const haloesPerDexMpc3 = (logMassSolar: number, z: number) => Math.LN10 * haloesPerLnMassMpc3(pow10(logMassSolar), growth(z));
  function haloBias(massSolar: number, linearGrowth: number) {
    const x = peakSquared(massSolar, linearGrowth);
    return 1 + (x - 1 + 2 * exponent / (1 + pow(x, exponent))) / collapseThreshold;
  }
  function rankedMassesSolar(volumeMpc3: number, leastSolar: number, mostSolar: number) {
    const masses: number[] = [];
    const bins = 512, width = log(mostSolar / leastSolar) / bins;
    let count = 0;
    for (let i = 0; i < bins; i++) {
      const midSolar = mostSolar * exp(-(i + .5) * width);
      const added = haloesPerLnMassMpc3(midSolar, 1) * width * volumeMpc3;
      while (masses.length + 1 <= count + added) {
        const fraction = (masses.length + 1 - count) / added;
        masses.push(mostSolar * exp(-(i + fraction) * width));
      }
      count += added;
    }
    return masses;
  }
  const r200MeanMpc = (massSolar: number) => radiusMpc(massSolar) / cbrt(200);
  const r200Kpc = (massSolar: number, z: number) => 1000 * cbrt(3 * massSolar / (800 * Math.PI * law.criticalDensitySolarPerMpc3(z)));
  const v200KmS = (massSolar: number, z: number) => Math.sqrt(G * massSolar / r200Kpc(massSolar, z));
  return { radiusMpc, massSolarIn, sigmaMassSolar, collapseThreshold, haloesPerLnMassMpc3, haloesPerDexMpc3, haloBias,
    r200Kpc, v200KmS, r200MeanMpc, rankedMassesSolar };
}
