import { exitanceWm2, temperatureKFromFlux } from '../../../../core/physics/light/stellar';
import { lightSpeedUmS } from '../../../../core/physics/constants';
import type { Result } from '../../../../core/result';
import type { Moment } from '../../../../universe/time/clock';
import { H21 } from '../../../../core/physics/light/gas/lines';
import {
  blackBodySurfaceWatts,
  integrateBandMean, integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
} from '../../../../core/physics/light/spectrum/bands';
import type { SpectralBand, SpectralLine } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { starSpectralShapePerHz, surfaceReflectanceAtNu } from '../material-law';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../reading';
import type { TownRecord } from '../records';

export function townGives(
  r: TownRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  if (!(r.population > 0) && !((r.beaconWatts ?? 0) > 0) && !((r.incidentIrradianceWm2 ?? 0) > 0)) {
    return buildGivesReading({
      address: r.address,
      family: 'towns',
      band,
      moment,
      areaM2,
      parts: [],
      darkBecause: 'Dark, because no settlement stands at this address (population = 0)',
    });
  }

  const roof = r.roofMaterial ?? 'redRock';
  const perPersonW = Math.max(0, r.powerPerPersonW ?? 2500);
  const civicPowerW = Math.max(0, r.population) * perPersonW;
  const lampShare = Math.min(0.25, Math.max(0, r.nightLightingShare ?? 0.015));
  const radioShare = Math.min(0.10, Math.max(0, r.radioLeakageShare ?? 2e-4));
  const nightLampPowerW = civicPowerW * lampShare;
  const radioLeakageW = civicPowerW * radioShare;
  const wasteHeatW = Math.max(0, civicPowerW - nightLampPowerW - radioLeakageW);

  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  const starK = r.incidentStarK ?? 5772;
  const visAlbedo = surfaceReflectanceAtNu(roof, lightSpeedUmS / 0.55).reflectance;
  const absorbedSolarW = areaM2 * incidentWm2 * (1 - visAlbedo);

  // source: First-Law urban energy balance: ambient thermal background + absorbed solar + anthropogenic waste heat raises town effective temperature (Oke 1982, QJRMS 108, 1 urban heat island).
  const ambientFluxWm2 = exitanceWm2(Math.max(10, r.ambientTemperatureK), 0.94);
  const townThermalFluxWm2 =
    areaM2 > 0 ? ambientFluxWm2 + (wasteHeatW + absorbedSolarW) / areaM2 : ambientFluxWm2;
  const townTempK = temperatureKFromFlux(townThermalFluxWm2, 0.94);

  const parts: EmissionPart[] = [];

  if (areaM2 > 0) {
    const urbanHeat = integrateBandWatts(band, nuHz => {
      const refl = surfaceReflectanceAtNu(roof, nuHz, 0, 0.45).reflectance;
      return areaM2 * Math.PI * (1 - refl) * planckRadianceSiWPerM2SrHz(nuHz, townTempK);
    });
    if (urbanHeat.watts > 0) {
      parts.push({
        name: 'Urban roofs, streets and waste heat',
        family: 'towns',
        mechanism: 'Planck thermal radiation of built surfaces and anthropogenic waste heat',
        direction: 'hemisphere',
        watts: urbanHeat.watts,
        temperatureK: townTempK,
        basis: 'theory',
        source: 'Oke 1982 urban energy balance + makers/shared/light/material-law.ts',
      });
    }
  }

  if (incidentWm2 > 0 && areaM2 > 0) {
    const dayReflect = integrateBandWatts(band, nuHz => {
      const refl = surfaceReflectanceAtNu(roof, nuHz, 0, 0.45).reflectance;
      return areaM2 * incidentWm2 * starSpectralShapePerHz(nuHz, starK) * refl;
    });
    if (dayReflect.watts > 0) {
      parts.push({
        name: 'Reflected light from roofs and paving',
        family: 'towns',
        mechanism: 'Diffuse reflection from clay, stone, concrete and metal roofs',
        direction: 'hemisphere',
        watts: dayReflect.watts,
        basis: 'extrapolated',
        source: 'makers/land/surfaces/materials.ts',
      });
    }
  }

  if (nightLampPowerW > 0) {
    const lampK = Math.max(1800, r.lampTemperatureK ?? 3000);
    // source: Outdoor street/window lighting: ~80% warm continuum + 20% Na-D / LED 450 nm lines (Elvidge et al. 2010, Sensors 10, 3961).
    const lampArea = (0.8 * nightLampPowerW) / exitanceWm2(lampK);
    const lampCont = blackBodySurfaceWatts(band, lampK, lampArea);
    const naHz = lightSpeedUmS / 0.5893;
    const ledBlueHz = lightSpeedUmS / 0.455;
    const lampLines: SpectralLine[] = [
      { name: 'High-pressure sodium 589 nm line', nuCenterHz: naHz, sigmaHz: naHz * 0.015, totalWatts: 0.12 * nightLampPowerW },
      { name: 'White-LED 455 nm blue pump peak', nuCenterHz: ledBlueHz, sigmaHz: ledBlueHz * 0.03, totalWatts: 0.08 * nightLampPowerW },
    ];
    const lampLineBand = integrateBandWatts(band, () => 0, lampLines);
    if (lampCont.watts + lampLineBand.watts > 0) {
      parts.push({
        name: 'Street and window lighting',
        family: 'towns',
        mechanism: 'Upward artificial lamp continuum and sodium/LED emission peaks',
        direction: 'hemisphere',
        watts: lampCont.watts + lampLineBand.watts,
        temperatureK: lampK,
        basis: 'measured',
        source: 'Elvidge et al. 2010 night-light spectra',
      });
    }
  }

  if (radioLeakageW > 0) {
    // source: Broadcast VHF/UHF TV, cellular and airport/weather radar leakage over 30 MHz - 30 GHz (Sullivan et al. 1978, Science 199, 377).
    const nuLo = 3e7;
    const nuHi = 3e10;
    const lnSpan = Math.log(nuHi / nuLo);
    const leakage = integrateBandWatts(band, nuHz => {
      if (nuHz < nuLo || nuHz > nuHi) return 0;
      return radioLeakageW / (nuHz * lnSpan);
    });
    if (leakage.watts > 0) {
      parts.push({
        name: 'Broadcast and radar radio leakage',
        family: 'towns',
        mechanism: 'VHF/UHF communications, cellular and radar leakage above the ionosphere',
        direction: 'hemisphere',
        watts: leakage.watts,
        basis: 'measured',
        source: 'Sullivan et al. 1978, Science 199, 377',
      });
    }
  }

  if ((r.beaconWatts ?? 0) > 0) {
    const beacon = integrateBandWatts(
      band,
      () => 0,
      [{ name: 'Directed 1420 MHz beacon', nuCenterHz: H21.nu, sigmaHz: 1e3, totalWatts: r.beaconWatts! }],
    );
    if (beacon.watts > 0) {
      parts.push({
        name: 'Directed 1420 MHz planetary beacon',
        family: 'towns',
        mechanism: 'Narrowband dish transmission near the 21 cm water-hole frequency',
        direction: 'beamed',
        watts: beacon.watts,
        axis: r.beaconAxis ?? [0, 0, 1],
        halfAngleRad: 0.01,
        bipolar: false,
        basis: 'theory',
        source: 'Cocconi & Morrison 1959, Nature 184, 844',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'towns',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because town '${r.address}' (${r.population} inhabitants, ${Math.round(townTempK)} K) produces no UV, X-ray or gamma-ray emission in '${band.id}'`,
  });
}

export function townTakes(
  r: TownRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const roof = r.roofMaterial ?? 'redRock';
  const reflected = integrateBandMean(band, nuHz => {
    const roofR = surfaceReflectanceAtNu(roof, nuHz, 0, 0.45).reflectance;
    const metalR = surfaceReflectanceAtNu('aluminium-metal', nuHz).reflectance;
    return 0.92 * roofR + 0.08 * metalR;
  });
  return buildTakesReading({
    address: r.address,
    family: 'towns',
    band,
    reflected,
    letThrough: 0,
    swallowed: 1 - reflected,
    spread: 0,
    opticalDepth: 1e6,
    basis: 'extrapolated',
    source: 'Urban roof/street material mixture (stone/clay + 8% metal)',
    reason: `Built town fabric reflects ${(reflected * 100).toFixed(1)}% and absorbs ${((1 - reflected) * 100).toFixed(1)}% in '${band.id}'`,
  });
}
