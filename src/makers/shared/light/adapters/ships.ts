import type { LampLine } from '../../../built/kit/parts';
import { exitanceWm2 } from '../../../../core/physics/light/stellar';
import { boltzmannErgK } from '../../../../core/physics/constants';
import type { Result } from '../../../../core/result';
import { H, evOfNu } from '../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../universe/time/clock';
import { freeFreeEmissivity } from '../../../../core/physics/light/gas/freefree';
import { E511 } from '../../../../core/physics/light/gas/lines';
import {
  WATTS_PER_ERG_S,
  blackBodySurfaceWatts,
  integrateBandMean, integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
} from '../../../../core/physics/light/spectrum/bands';
import type { SpectralBand, SpectralLine } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { starSpectralShapePerHz, surfaceReflectanceAtNu, type SurfaceMaterialId } from '../material-law';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../reading';
import type { ShipRecord } from '../records';

function mapHullMaterial(hull: ShipRecord['hullMaterial']): SurfaceMaterialId {
  switch (hull) {
    case 'aluminium':
      return 'aluminium-metal';
    case 'gold':
      return 'gold-metal';
    case 'white-paint':
      return 'snow';
    case 'carbon':
      return 'lavaRock';
    case 'solar-cell':
      return 'basalt';
  }
}

export function shipGives(
  r: ShipRecord & { readonly lines?: readonly LampLine[] },
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const hullAreaM2 = Math.max(0, r.hullAreaM2);
  const mat = mapHullMaterial(r.hullMaterial);
  const parts: EmissionPart[] = [];

  if (hullAreaM2 > 0 && r.hullTemperatureK > 0) {
    const hullThermal = integrateBandWatts(band, nuHz => {
      const refl = surfaceReflectanceAtNu(mat, nuHz, 0, 0.15).reflectance;
      return hullAreaM2 * Math.PI * (1 - refl) * planckRadianceSiWPerM2SrHz(nuHz, r.hullTemperatureK);
    });
    if (hullThermal.watts > 0) {
      parts.push({
        name: `Craft hull thermal emission (${r.hullMaterial})`,
        family: 'ships',
        mechanism: 'Kirchhoff hull thermal radiation modulated by metallic/coating emissivity',
        direction: 'isotropic',
        watts: hullThermal.watts,
        temperatureK: r.hullTemperatureK,
        basis: 'theory',
        source: 'core/physics/matter/substances/index.ts CRAFT + makers/shared/light/material-law.ts',
      });
    }
  }

  const incidentWm2 = Math.max(0, r.incidentIrradianceWm2 ?? 0);
  if (incidentWm2 > 0 && hullAreaM2 > 0) {
    const starK = r.incidentStarK ?? 5772;
    const crossAreaM2 = 0.25 * hullAreaM2;
    const hullRefl = integrateBandWatts(band, nuHz => {
      const refl = surfaceReflectanceAtNu(mat, nuHz, 0, 0.15).reflectance;
      return crossAreaM2 * incidentWm2 * starSpectralShapePerHz(nuHz, starK) * refl;
    });
    if (hullRefl.watts > 0) {
      parts.push({
        name: 'Sunlit hull reflection',
        family: 'ships',
        mechanism: 'Specular and diffuse reflection of starlight from spacecraft hull',
        direction: 'dayside',
        watts: hullRefl.watts,
        basis: 'extrapolated',
        source: 'core/physics/matter/substances/index.ts CRAFT',
      });
    }
  }

  if (r.reactorPowerW > 0 && r.radiatorTemperatureK > 0) {
    // source: High-emissivity (epsilon = 0.92 carbon/oxide) droplet or panel radiators rejecting reactor waste heat P = eps * sigma * A * T^4.
    const radEmissivity = 0.92;
    const radAreaM2 = r.reactorPowerW / exitanceWm2(r.radiatorTemperatureK, radEmissivity);
    const rad = blackBodySurfaceWatts(band, r.radiatorTemperatureK, radAreaM2, radEmissivity);
    if (rad.watts > 0) {
      parts.push({
        name: 'Waste-heat radiator panels',
        family: 'ships',
        mechanism: 'High-emissivity radiator panels rejecting onboard reactor/life-support heat',
        direction: 'isotropic',
        watts: rad.watts,
        temperatureK: r.radiatorTemperatureK,
        basis: 'theory',
        source: 'First-Law radiator balance P = epsilon * sigma * A * T^4',
      });
    }
  }

  const thrustW = Math.max(0, r.thrustPowerW ?? 0);
  const drive = r.driveKind ?? 'none';
  if (thrustW > 0 && drive !== 'none') {
    const axis = r.driveAxis ?? [0, 0, -1];
    if (drive === 'chemical') {
      const plumeK = 3100;
      const radShareW = 0.08 * thrustW;
      const plumeArea = radShareW / exitanceWm2(plumeK);
      const plume = blackBodySurfaceWatts(band, plumeK, plumeArea);
      if (plume.watts > 0) {
        parts.push({
          name: 'Chemical rocket exhaust plume',
          family: 'ships',
          mechanism: '3100 K H2O/CO2/soot nozzle and afterburning exhaust plume',
          direction: 'beamed',
          watts: plume.watts,
          temperatureK: plumeK,
          axis,
          halfAngleRad: 0.45,
          bipolar: false,
          basis: 'measured',
          source: 'Sutton & Biblarz Rocket Propulsion Elements plume radiation',
        });
      }
    } else if (drive === 'fusion') {
      const plasmaK = 2.5e7;
      const radShareW = 0.04 * thrustW;
      const normCgs = ((2 * boltzmannErgK * plasmaK) / H) * freeFreeEmissivity((boltzmannErgK * plasmaK) / H, plasmaK);
      const emCm3 = normCgs > 0 ? radShareW / WATTS_PER_ERG_S / normCgs : 0;
      const fusionPlume = integrateBandWatts(band, nuHz => WATTS_PER_ERG_S * emCm3 * freeFreeEmissivity(nuHz, plasmaK));
      if (fusionPlume.watts > 0) {
        parts.push({
          name: 'Magnetic-nozzle fusion plasma plume',
          family: 'ships',
          mechanism: '2.5e7 K deuterium-helium3 bremsstrahlung exhaust cone',
          direction: 'beamed',
          watts: fusionPlume.watts,
          temperatureK: plasmaK,
          axis,
          halfAngleRad: 0.35,
          bipolar: false,
          basis: 'theory',
          source: 'core/physics/light/gas/freefree.ts thermal bremsstrahlung',
        });
      }
    } else if (drive === 'pion') {
      // source: Proton-antiproton annihilation: ~38% neutral pions decaying to ~70-200 MeV gamma rays + e+e- 511 keV line (Zubrin 1999; spectrum/lines.ts E511).
      const gammaTotalW = 0.38 * thrustW;
      const line511Hz = E511 / H;
      const pionLines: SpectralLine[] = [
        { name: 'Positron annihilation 511 keV line', nuCenterHz: line511Hz, sigmaHz: line511Hz * 2e-3, totalWatts: 0.005 * thrustW },
      ];
      const pionGamma = integrateBandWatts(
        band,
        nuHz => {
          const mev = evOfNu(nuHz) / 1e6;
          if (mev < 5 || mev > 900) return 0;
          const shape = Math.exp(-0.5 * (Math.log(mev / 135) / 0.75) ** 2);
          return (gammaTotalW * shape) / (nuHz * Math.sqrt(2 * Math.PI) * 0.75);
        },
        pionLines,
      );
      if (pionGamma.watts > 0) {
        parts.push({
          name: 'Antimatter pion-decay gamma exhaust',
          family: 'ships',
          mechanism: 'Proton-antiproton pi0 -> 2gamma ~135 MeV continuum and 511 keV line',
          direction: 'beamed',
          watts: pionGamma.watts,
          axis,
          halfAngleRad: 0.5,
          bipolar: false,
          basis: 'theory',
          source: 'Kelner et al. 2006 pi0 decay + core/physics/light/gas/lines.ts E511',
        });
      }
    }
  }

  if ((r.searchlightLumens ?? 0) > 0) {
    // source: Carried lamp conversion ~100 lm/W at 5000 K LED/xenon (engine/light/carried-lamps.ts).
    const lampW = r.searchlightLumens! / 100;
    const lampArea = lampW / exitanceWm2(5000);
    const lamp = blackBodySurfaceWatts(band, 5000, lampArea);
    if (lamp.watts > 0) {
      parts.push({
        name: 'Docking and navigation searchlight',
        family: 'ships',
        mechanism: '5000 K collimated spacecraft lamp beam',
        direction: 'beamed',
        watts: lamp.watts,
        temperatureK: 5000,
        axis: [0, 0, 1],
        halfAngleRad: 0.2,
        bipolar: false,
        basis: 'measured',
        source: 'engine/light/carried-lamps.ts',
      });
    }
  }

  for (const line of r.lines ?? []) {
    const { watts } = integrateBandWatts(band, () => 0, [line]);
    if (watts > 0) parts.push({
      name: line.name, family: 'ships', mechanism: 'Lamp spectral line', watts,
      direction: line.beam ? 'beamed' : 'isotropic', ...line.beam,
      basis: 'theory', source: 'Installed lamp spectrum',
    });
  }

  if ((r.radarWatts ?? 0) > 0) {
    const xBandHz = 9.4e9;
    const radar = integrateBandWatts(
      band,
      () => 0,
      [{ name: 'X-band 9.4 GHz navigation radar', nuCenterHz: xBandHz, sigmaHz: 5e6, totalWatts: r.radarWatts! }],
    );
    if (radar.watts > 0) {
      parts.push({
        name: 'Navigation and rendezvous radar',
        family: 'ships',
        mechanism: 'X-band 9.4 GHz coherent dish radar',
        direction: 'beamed',
        watts: radar.watts,
        axis: [0, 0, 1],
        halfAngleRad: 0.05,
        bipolar: false,
        basis: 'measured',
        source: 'Standard 9.4 GHz marine/spacecraft X-band radar',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'ships',
    band,
    moment,
    areaM2: hullAreaM2,
    parts,
    darkBecause: `Dark, because coasting spacecraft '${r.address}' (${Math.round(r.hullTemperatureK)} K hull, ${Math.round(r.radiatorTemperatureK)} K radiator) emits no photons in '${band.id}'`,
  });
}

export function shipTakes(
  r: ShipRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const mat = mapHullMaterial(r.hullMaterial);
  const reflected = integrateBandMean(band, nuHz => surfaceReflectanceAtNu(mat, nuHz, 0, 0.15).reflectance);
  return buildTakesReading({
    address: r.address,
    family: 'ships',
    band,
    reflected,
    letThrough: 0,
    swallowed: 1 - reflected,
    spread: 0,
    opticalDepth: 1e6,
    basis: 'theory',
    source: 'makers/shared/light/material-law.ts spacecraft hull reflectance',
    reason: `Opaque ${r.hullMaterial} hull reflects ${(reflected * 100).toFixed(1)}% and absorbs ${((1 - reflected) * 100).toFixed(1)}% in '${band.id}'`,
  });
}
