import { lightSpeedUmS } from '../../../../core/physics/constants';
import type { Result } from '../../../../core/result';
import { slab, type Pigment } from '../../../../core/physics/light/colour/pigment';
import { evOfNu, umOfNu } from '../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../universe/time/clock';
import { kleinNishina } from '../../../../core/physics/light/spectrum/opacity';
import { integrateBandMean, integrateBandWatts, planckRadianceSiWPerM2SrHz } from '../../../../core/physics/light/spectrum/bands';
import type { SpectralBand, SpectralLine } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { starSpectralShapePerHz } from '../material-law';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../reading';
import type { LivingBodyRecord } from '../records';

const DEFAULT_GREEN_LEAF: Pigment = { chl: 42, car: 10, ant: 1, brown: 0.02, body: 0.6 };

// source: Leaf water NIR absorption (core/physics/matter/substances/index.ts WATER) + Kubelka-Munk pigment slab (core/physics/light/colour/pigment.ts).
function leafPartitionAtNu(
  nuHz: number,
  pigment: Pigment,
  layers: number,
): { readonly reflected: number; readonly letThrough: number; readonly swallowed: number; readonly spread: number } {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  const nLayers = Math.max(0.5, layers);

  if (eV >= 13.6) {
    const keV = eV / 1e3;
    const thicknessCm = 0.02 * nLayers;
    const densityGCm3 = 0.85;
    // source: Wet tissue mass attenuation mu/rho ~ 5 * (keV)^-3 cm^2/g + Compton (ICRU 44 soft tissue).
    const muPe = 5.0 * Math.max(keV, 0.05) ** -3;
    const muKn = 0.33 * (kleinNishina(eV) / 6.6524587e-25);
    const tauPe = densityGCm3 * thicknessCm * muPe;
    const tauKn = densityGCm3 * thicknessCm * muKn;
    const tauTot = tauPe + tauKn;
    const letThrough = tauTot > 700 ? 0 : Math.exp(-tauTot);
    const interacted = 1 - letThrough;
    const albedo = tauTot > 0 ? tauKn / tauTot : 0;
    return {
      reflected: 0.35 * albedo * interacted,
      letThrough,
      swallowed: (1 - albedo) * interacted,
      spread: 0.65 * albedo * interacted,
    };
  }

  if (um >= 0.35 && um <= 2.5) {
    let oneRefl: number;
    let oneTrans: number;
    if (um <= 0.75) {
      const [r1, t1] = slab(pigment, um * 1000);
      oneRefl = r1;
      oneTrans = t1;
    } else {
      // source: Red-edge cellular air-water spongy mesophyll scattering plateau (0.75-1.3 um) with liquid water bands at 1.45 & 1.94 um (Jacquemoud & Baret 1990 PROSPECT).
      const waterK =
        0.02 +
        0.85 * Math.exp(-(((um - 1.45) / 0.09) ** 2)) +
        2.4 * Math.exp(-(((um - 1.94) / 0.11) ** 2)) +
        1.8 * Math.max(0, (um - 2.1) / 0.4);
      const scatterS = pigment.body ?? 0.65;
      const a = 1 + waterK / scatterS;
      const b = Math.sqrt(Math.max(0, a * a - 1));
      const x = b * scatterS;
      if (x < 1e-5) {
        oneRefl = scatterS / (1 + scatterS);
        oneTrans = 1 / (1 + scatterS);
      } else {
        const sh = Math.sinh(x);
        const ch = Math.cosh(x);
        const den = a * sh + b * ch;
        oneRefl = sh / den;
        oneTrans = b / den;
      }
    }
    const canopyTrans = Math.pow(oneTrans, nLayers);
    const canopyRefl = Math.min(1 - canopyTrans, oneRefl * (1 + oneTrans * (1 - canopyTrans)));
    const directUnscattered = Math.exp(-4.5 * nLayers);
    const directThrough = Math.min(canopyTrans, directUnscattered);
    const diffuseSpread = Math.max(0, canopyTrans - directThrough);
    const swallowed = Math.max(0, 1 - canopyRefl - directThrough - diffuseSpread);
    return { reflected: canopyRefl, letThrough: directThrough, swallowed, spread: diffuseSpread };
  }

  if (um > 2.5 && um <= 1000) {
    // source: Liquid water dominates leaf thermal IR (emissivity 0.96-0.98, Salisbury & D'Aria 1992).
    const refl = 0.03;
    return { reflected: refl, letThrough: 0, swallowed: 1 - refl, spread: 0 };
  }

  if (um > 1000) {
    // source: Vegetation canopy L-band / metre-wave partial transparency (tau ~ 0.15 * layers, Ulaby et al. 1982).
    const tauRadio = (0.18 * nLayers) / Math.max(1, Math.log10(um / 100));
    const letThrough = Math.exp(-tauRadio);
    const interacted = 1 - letThrough;
    return {
      reflected: 0.25 * interacted,
      letThrough,
      swallowed: 0.55 * interacted,
      spread: 0.20 * interacted,
    };
  }

  return { reflected: 0.03, letThrough: 0, swallowed: 0.97, spread: 0 };
}

function animalCoatReflectanceAtNu(nuHz: number, visCoatR: number): number {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  if (eV >= 13.6) {
    const keV = eV / 1e3;
    const muPe = 5.0 * Math.max(keV, 0.05) ** -3;
    const muKn = 0.33 * (kleinNishina(eV) / 6.6524587e-25);
    return 0.22 * (muKn / (muPe + muKn));
  }
  if (um < 0.38) return Math.max(0.02, 0.4 * visCoatR);
  if (um <= 0.75) return visCoatR;
  if (um <= 1.35) return Math.min(0.45, visCoatR + 0.18);
  // source: Fur/hide thermal IR emissivity 0.96-0.98 around 8-14 um (Hammel 1956, Am. J. Physiol. 184, 523) -> reflectance 0.02-0.04; microwave wet tissue R ~ 0.50.
  if (um <= 250) return 0.025;
  return 0.48;
}

export function livingBodyGives(
  r: LivingBodyRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  const isPlant = r.organism === 'plant-canopy';
  const pigment = r.leafPigment ?? DEFAULT_GREEN_LEAF;
  const layers = r.leafLayers ?? 2.5;
  const coatVis = Math.min(0.85, Math.max(0.02, r.coatReflectanceVis ?? 0.12));
  const direction = isPlant ? 'hemisphere' : 'isotropic';
  const parts: EmissionPart[] = [];

  // source: Kleiber's 3/4-power basal metabolic heat law P_met = 3.4 * M_kg^0.75 W (Kleiber 1932, Hilgardia 6, 315).
  const massKg = Math.max(0.001, r.massKg ?? 40);
  const metabolicW = r.organism === 'warm-animal' ? 3.4 * Math.pow(massKg, 0.75) : 0;
  const surfaceTempK =
    r.organism === 'warm-animal' && areaM2 > 0
      ? Math.max(r.temperatureK, 298 + Math.min(10, metabolicW / (areaM2 * 15)))
      : r.temperatureK;

  const thermal = integrateBandWatts(band, nuHz => {
    const emissivity = isPlant
      ? leafPartitionAtNu(nuHz, pigment, layers).swallowed
      : 1 - animalCoatReflectanceAtNu(nuHz, coatVis);
    return areaM2 * Math.PI * Math.max(0, emissivity) * planckRadianceSiWPerM2SrHz(nuHz, surfaceTempK);
  });

  if (thermal.watts > 0) {
    parts.push({
      name:
        r.organism === 'warm-animal'
          ? 'Endothermic warm-body thermal radiation'
          : isPlant
            ? 'Plant canopy thermal radiation'
            : 'Organism thermal radiation',
      family: 'living-bodies',
      mechanism:
        r.organism === 'warm-animal'
          ? 'Metabolically sustained Planck thermal emission peaking near 10 um'
          : 'Kirchhoff thermal emission at tissue/leaf temperature',
      direction,
      watts: thermal.watts,
      temperatureK: surfaceTempK,
      basis: 'measured',
      source: 'Hammel 1956 fur IR emissivity + Kleiber 1932 + core/physics/light/spectrum/domain.ts planck',
    });
  }

  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  if (incidentWm2 > 0) {
    const starK = r.incidentStarK ?? 5772;
    const scattered = integrateBandWatts(band, nuHz => {
      const share = isPlant
        ? leafPartitionAtNu(nuHz, pigment, layers).reflected + leafPartitionAtNu(nuHz, pigment, layers).spread
        : animalCoatReflectanceAtNu(nuHz, coatVis);
      return areaM2 * incidentWm2 * starSpectralShapePerHz(nuHz, starK) * share;
    });
    if (scattered.watts > 0) {
      parts.push({
        name: isPlant ? 'Canopy pigment reflection and NIR red-edge scatter' : 'Coat and hide reflected light',
        family: 'living-bodies',
        mechanism: isPlant
          ? 'Kubelka-Munk chlorophyll absorption with mesophyll red-edge reflection and translucency'
          : 'Keratin/pigment diffuse reflection',
        direction,
        watts: scattered.watts,
        basis: 'measured',
        source: isPlant ? 'core/physics/light/colour/pigment.ts PROSPECT + Jacquemoud & Baret 1990' : 'core/physics/matter/substances/index.ts',
      });
    }

    if (isPlant && pigment.chl > 1) {
      // source: Solar-induced chlorophyll fluorescence (SIF) double peak at 685 nm & 740 nm, ~1.2% of absorbed PAR (Mohammed et al. 2019, RSE 231, 111177).
      const sifTotalW = 0.005 * areaM2 * incidentWm2;
      const sifLines: SpectralLine[] = [
        { name: 'Chlorophyll PSII 685 nm fluorescence', nuCenterHz: lightSpeedUmS / 0.685, sigmaHz: 6e12, totalWatts: 0.45 * sifTotalW },
        { name: 'Chlorophyll PSI/PSII 740 nm fluorescence', nuCenterHz: lightSpeedUmS / 0.740, sigmaHz: 1.0e13, totalWatts: 0.55 * sifTotalW },
      ];
      const sif = integrateBandWatts(band, () => 0, sifLines);
      if (sif.watts > 0) {
        parts.push({
          name: 'Solar-induced chlorophyll fluorescence',
          family: 'living-bodies',
          mechanism: 'Photosystem I/II red and far-red chlorophyll fluorescence (685-740 nm)',
          direction: 'hemisphere',
          watts: sif.watts,
          basis: 'measured',
          source: 'Mohammed et al. 2019, RSE 231, 111177',
        });
      }
    }
  }

  if ((r.bioluminescenceW ?? 0) > 0) {
    const bioUm = r.bioluminescenceUm ?? 0.49;
    const nu0 = lightSpeedUmS / bioUm;
    const bio = integrateBandWatts(
      band,
      () => 0,
      [{ name: 'Luciferin-luciferase bioluminescence', nuCenterHz: nu0, sigmaHz: nu0 * 0.05, totalWatts: r.bioluminescenceW! }],
    );
    if (bio.watts > 0) {
      parts.push({
        name: 'Bioluminescence',
        family: 'living-bodies',
        mechanism: 'Enzymatic luciferin oxidation cold visible emission',
        direction,
        watts: bio.watts,
        basis: 'measured',
        source: 'Widder 2010, Science 328, 704 marine/terrestrial bioluminescence',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'living-bodies',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because biological tissue at ${Math.round(surfaceTempK)} K produces no high-energy photons in '${band.id}'`,
  });
}

export function livingBodyTakes(
  r: LivingBodyRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  if (r.organism === 'plant-canopy') {
    const pigment = r.leafPigment ?? DEFAULT_GREEN_LEAF;
    const layers = r.leafLayers ?? 2.5;
    const reflected = integrateBandMean(band, nuHz => leafPartitionAtNu(nuHz, pigment, layers).reflected);
    const letThrough = integrateBandMean(band, nuHz => leafPartitionAtNu(nuHz, pigment, layers).letThrough);
    const spread = integrateBandMean(band, nuHz => leafPartitionAtNu(nuHz, pigment, layers).spread);
    const swallowed = Math.max(0, 1 - reflected - letThrough - spread);
    const totTrans = letThrough + spread;
    return buildTakesReading({
      address: r.address,
      family: 'living-bodies',
      band,
      reflected,
      letThrough,
      swallowed,
      spread,
      opticalDepth: totTrans > 0 ? -Math.log(Math.min(1, totTrans)) : 50,
      basis: 'measured',
      source: 'core/physics/light/colour/pigment.ts Kubelka-Munk leaf slab + leaf water bands',
      reason: `Leaf canopy (${layers} layers) reflects ${(reflected * 100).toFixed(1)}%, `
        + `transmits/scatters ${(totTrans * 100).toFixed(1)}% and absorbs ${(swallowed * 100).toFixed(1)}% in '${band.id}'`,
    });
  }

  const coatVis = Math.min(0.85, Math.max(0.02, r.coatReflectanceVis ?? 0.12));
  const reflected = integrateBandMean(band, nuHz => animalCoatReflectanceAtNu(nuHz, coatVis));
  return buildTakesReading({
    address: r.address,
    family: 'living-bodies',
    band,
    reflected,
    letThrough: 0,
    swallowed: 1 - reflected,
    spread: 0,
    opticalDepth: 1e4,
    basis: 'measured',
    source: 'Hammel 1956 coat IR emissivity + ICRU 44 tissue opacity',
    reason: `Opaque ${r.organism} body reflects ${(reflected * 100).toFixed(1)}% and absorbs ${((1 - reflected) * 100).toFixed(1)}% in '${band.id}'`,
  });
}
