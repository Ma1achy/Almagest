import { normalShare } from '../../../core/physics/light/front.twin';
import { atomicMassG } from '../../../core/physics/constants';
import { lightSpeedUmS } from '../../../core/physics/constants';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import { failed, type Result } from '../../../core/result';
import type { Substance } from '../../../core/physics/matter/types';
import { evOfNu, umOfNu } from '../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../universe/time/clock';
import { SUBSTANCES, hasSubstance, substance } from '../../../core/physics/matter/substances/index';
import type { Torch } from '../../../core/physics/light/torch';
import { FLASH } from './flash';
import { kleinNishina, pairOnAtom } from '../../../core/physics/light/spectrum/opacity';
import {
  STEFAN_BOLTZMANN_W_M2_K4,
  blackBodySurfaceWatts,
  buildGivesReading,
  buildTakesReading,
  integrateBandMean,
  integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
  type EmissionPart,
  type GivesReading,
  type SpectralBand,
  type SpectralLine,
  type TakesReading,
} from '../../../makers/shared/light/index';

function interpLogTable(ums: readonly number[], vals: readonly number[], um: number): number {
  if (vals.length === 0) return 0;
  if (ums.length <= 1 || um <= ums[0]!) return vals[0]!;
  const last = ums.length - 1;
  if (um >= ums[last]!) return vals[last]!;
  let i = 0;
  while (i < last - 1 && um > ums[i + 1]!) i++;
  const u0 = ums[i]!;
  const u1 = ums[i + 1]!;
  if (!(u1 > u0)) return vals[i]!;
  const f = Math.log(um / u0) / Math.log(u1 / u0);
  return vals[i]! + (vals[i + 1]! - vals[i]!) * f;
}

// source: Full gamma-to-radio reflectance & thin-slab transmittance of any engine Substance (core/physics/matter/substances/index.ts + Hagen-Rubens metals + Kramers/Compton X-ray).
export function substancePartitionAtNu(
  sub: Substance,
  nuHz: number,
  thicknessM = 0,
): { readonly reflected: number; readonly letThrough: number; readonly swallowed: number; readonly spread: number } {
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);

  if (eV >= 13.6) {
    const isMetal = !!sub.metal;
    const zEff = isMetal ? (sub.id === 'gold' ? 79 : sub.id === 'copper' ? 29 : sub.id === 'iron' || sub.id === 'steel' ? 26 : 13) : 10;
    const keV = Math.max(0.0136, eV / 1e3);
    const sigmaPe = 2.2e-22 * (zEff / 10) ** 4 * keV ** -3;
    const sigmaKn = zEff * kleinNishina(eV);
    const sigmaPair = eV > 1.022e6 ? zEff * zEff * pairOnAtom(eV, 'H') : 0;
    const sigmaTot = sigmaPe + sigmaKn + sigmaPair;
    if (thicknessM > 0) {
      const atomsPerCm3 = (sub.body.densityKgM3 * 1e-3) / (2 * zEff * atomicMassG);
      const tau = atomsPerCm3 * (thicknessM * 100) * sigmaTot;
      const letThrough = tau > 700 ? 0 : Math.exp(-tau);
      const interacted = 1 - letThrough;
      const alb = sigmaTot > 0 ? sigmaKn / sigmaTot : 0;
      return {
        reflected: 0.3 * alb * interacted,
        letThrough,
        swallowed: (1 - alb) * interacted,
        spread: 0.7 * alb * interacted,
      };
    }
    const backAlbedo = 0.25 * (sigmaKn / (sigmaTot + 1e-35));
    return { reflected: backAlbedo, letThrough: 0, swallowed: 1 - backAlbedo, spread: 0 };
  }

  if (sub.metal) {
    const nVal = interpLogTable(sub.um, sub.metal.n, Math.min(um, 10.6));
    const kVal = interpLogTable(sub.um, sub.metal.k, Math.min(um, 10.6));
    const baseR = ((nVal - 1) ** 2 + kVal ** 2) / ((nVal + 1) ** 2 + kVal ** 2);
    const longR = um > 10.6 ? 1 - (1 - baseR) * Math.sqrt(10.6 / um) : baseR;
    const rClamped = Math.min(0.9999, Math.max(0.02, longR));
    return { reflected: rClamped, letThrough: 0, swallowed: 1 - rClamped, spread: 0 };
  }

  const maxTableUm = sub.um[sub.um.length - 1] ?? 5;
  let thickRefl = interpLogTable(sub.um, sub.sent, um);
  if (um < (sub.um[0] ?? 0.35)) {
    thickRefl = Math.max(0.015, thickRefl * Math.max(0.25, um / (sub.um[0] ?? 0.35)));
  } else if (um > maxTableUm) {
    const fresnelRadio = normalShare(sub.index);
    if (um > 500) {
      thickRefl = Math.max(fresnelRadio, 0.5 * thickRefl + 0.5 * fresnelRadio);
    }
  }
  thickRefl = Math.min(0.99, Math.max(0, thickRefl));

  if (thicknessM > 0 && (sub.lossPerM || (sub.scatterPerM ?? 0) > 0)) {
    const kLoss = sub.lossPerM ? interpLogTable(sub.um, sub.lossPerM, um) : 200;
    const sScat = Math.max(sub.scatterPerM ?? 0, 1e-3);
    const a = 1 + kLoss / sScat;
    const b = Math.max(0.01, Math.sqrt(Math.max(0, a * a - 1)));
    const prod = Math.min(350, b * sScat * thicknessM);
    const e = Math.exp(-prod);
    const denom = a + b - (a - b) * e * e;
    const kmBack = Math.min(1, Math.max(0, (1 - e * e) / denom));
    const kmThrough = Math.min(1 - kmBack, Math.max(0, (2 * b * e) / denom));
    const directBeam = Math.min(kmThrough, Math.exp(-Math.min(700, (kLoss + sScat) * thicknessM)));
    const diffuseSpread = Math.max(0, kmThrough - directBeam);
    const swallowed = Math.max(0, 1 - kmBack - directBeam - diffuseSpread);
    return { reflected: kmBack, letThrough: directBeam, swallowed, spread: diffuseSpread };
  }

  return { reflected: thickRefl, letThrough: 0, swallowed: 1 - thickRefl, spread: 0 };
}

export function engineSubstanceTakes(
  substanceId: string,
  band: SpectralBand,
  thicknessM = 0,
): Result<TakesReading, LightFault> {
  if (!hasSubstance(substanceId)) {
    return failed({ kind: 'unknown-target', address: `substance:${substanceId}`, missing: `substance '${substanceId}'` });
  }
  const sub = SUBSTANCES[substance(substanceId)]!;
  const reflected = integrateBandMean(band, nuHz => substancePartitionAtNu(sub, nuHz, thicknessM).reflected);
  const letThrough = integrateBandMean(band, nuHz => substancePartitionAtNu(sub, nuHz, thicknessM).letThrough);
  const spread = integrateBandMean(band, nuHz => substancePartitionAtNu(sub, nuHz, thicknessM).spread);
  const swallowed = Math.max(0, 1 - reflected - letThrough - spread);
  const totTrans = letThrough + spread;

  return buildTakesReading({
    address: `substance:${substanceId}`,
    family: 'ground',
    band,
    reflected,
    letThrough,
    swallowed,
    spread,
    opticalDepth: totTrans > 0 ? -Math.log(Math.min(1, totTrans)) : 1e5,
    basis: sub.measured ? 'measured' : 'extrapolated',
    source: sub.source,
    reason: `Substance '${substanceId}' reflects ${(reflected * 100).toFixed(1)}%, transmits/spreads ${(totTrans * 100).toFixed(1)}% and swallows ${(swallowed * 100).toFixed(1)}% in '${band.id}'`,
  });
}

export function engineSubstanceThermalGives(
  substanceId: string,
  temperatureK: number,
  areaM2: number,
  moment: Moment,
  band: SpectralBand,
  thicknessM = 0,
): Result<GivesReading, LightFault> {
  if (!hasSubstance(substanceId)) {
    return failed({ kind: 'unknown-target', address: `substance:${substanceId}`, missing: `substance '${substanceId}'` });
  }
  const sub = SUBSTANCES[substance(substanceId)]!;
  const thermal = integrateBandWatts(band, nuHz => {
    const eps = substancePartitionAtNu(sub, nuHz, thicknessM).swallowed;
    return areaM2 * Math.PI * eps * planckRadianceSiWPerM2SrHz(nuHz, temperatureK);
  });
  const parts: EmissionPart[] =
    thermal.watts > 0
      ? [
          {
            name: `Thermal emission of ${substanceId}`,
            family: 'ground',
            mechanism: 'Kirchhoff thermal emission from engine substance spectrum',
            direction: 'hemisphere',
            watts: thermal.watts,
            temperatureK,
            basis: sub.measured ? 'measured' : 'theory',
            source: sub.source,
          },
        ]
      : [];
  return buildGivesReading({
    address: `substance:${substanceId}`,
    family: 'ground',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because substance '${substanceId}' at ${Math.round(temperatureK)} K emits zero photons in '${band.id}'`,
  });
}

// source: Carried torch & camera xenon flash spectrum across all bands (engine/light/carried-lamps.ts).
export function carriedLampGives(
  lamp: { readonly torch?: Torch; readonly flashShutterS?: number | null },
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const parts: EmissionPart[] = [];

  if (lamp.torch) {
    const hot = ((lamp.torch.degrees / 2) * Math.PI) / 180;
    const edge = Math.min(1.26, 1.9 * hot + 0.09);

    if ('um' in lamp.torch) {
      const nu0 = lightSpeedUmS / lamp.torch.um;
      const lineTorch: SpectralLine[] = [
        { name: `Monochromatic torch (${lamp.torch.um} um)`, nuCenterHz: nu0, sigmaHz: nu0 * 1e-4, totalWatts: lamp.torch.watts },
      ];
      const monoRes = integrateBandWatts(band, () => 0, lineTorch);
      if (monoRes.watts > 0) {
        parts.push({
          name: 'Monochromatic laser/LED torch',
          family: 'ships',
          mechanism: 'Single-wavelength carried torch beam',
          direction: 'beamed',
          watts: monoRes.watts,
          halfAngleRad: edge,
          bipolar: false,
          basis: 'measured',
          source: 'engine/light/carried-lamps.ts Torch',
        });
      }
    } else {
      const totalRadW = lamp.torch.lumens / 95;
      const k = Math.max(1000, lamp.torch.kelvin);
      const area = totalRadW / (STEFAN_BOLTZMANN_W_M2_K4 * k ** 4);
      const whiteRes = blackBodySurfaceWatts(band, k, area);
      if (whiteRes.watts > 0) {
        parts.push({
          name: 'Carried white flashlight',
          family: 'ships',
          mechanism: `${Math.round(k)} K collimated hand torch`,
          direction: 'beamed',
          watts: whiteRes.watts,
          temperatureK: k,
          halfAngleRad: edge,
          bipolar: false,
          basis: 'measured',
          source: 'engine/light/carried-lamps.ts WhiteTorch',
        });
      }
    }
  }

  if (lamp.flashShutterS && lamp.flashShutterS > 0) {
    const flashLumens = (FLASH.candelaS / lamp.flashShutterS) * 2.2;
    const flashRadW = flashLumens / 95;
    const area = flashRadW / (STEFAN_BOLTZMANN_W_M2_K4 * FLASH.kelvin ** 4);
    const flashRes = blackBodySurfaceWatts(band, FLASH.kelvin, area);
    if (flashRes.watts > 0) {
      parts.push({
        name: 'Camera xenon flash',
        family: 'ships',
        mechanism: '5600 K pulsed xenon discharge flash',
        direction: 'beamed',
        watts: flashRes.watts,
        temperatureK: FLASH.kelvin,
        halfAngleRad: FLASH.edge,
        bipolar: false,
        basis: 'measured',
        source: 'engine/light/carried-lamps.ts FLASH',
      });
    }
  }

  return buildGivesReading({
    address: 'lamp:carried',
    family: 'ships',
    band,
    moment,
    areaM2: 0.002,
    parts,
    darkBecause:
      !lamp.torch && !(lamp.flashShutterS && lamp.flashShutterS > 0)
        ? 'Dark, because both the hand flashlight and the camera flash are switched off'
        : `Dark, because carried lamp emission vanishes in '${band.id}'`,
  });
}
