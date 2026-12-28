import type { Result } from '../../../../core/result';
import { umOfNu } from '../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../universe/time/clock';
import { H21 } from '../../../../core/physics/light/gas/lines';
import {
  FULL_SPECTRUM_BAND,
  integrateBandMean,
  integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
  type SpectralBand,
} from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../reading';
import type { SwarmRecord } from '../records';

function panelReflectanceAtNu(nuHz: number, visR: number, irEmissivity: number): number {
  const um = umOfNu(nuHz);
  if (um <= 2.2) return visR;
  const irR = Math.max(0, 1 - irEmissivity);
  if (um >= 5.0) return irR;
  const t = Math.log(um / 2.2) / Math.log(5.0 / 2.2);
  return visR * (1 - t) + irR * t;
}

// source: Wright et al. 2014 (ApJ 792, 26) AGENT Dyson swarm radiative equilibrium; two-sided collector radiating area f*(2 - f)*4*pi*R^2 approaches 4*pi*R^2 at f = 1.
export function swarmEquilibrium(r: SwarmRecord): {
  readonly starTotalW: number;
  readonly absorbedW: number;
  readonly radiatingAreaM2: number;
  readonly collectorTempK: number;
} {
  const f = Math.min(1, Math.max(0, r.coverageFraction));
  const starAreaM2 = 4 * Math.PI * r.starRadiusM * r.starRadiusM;
  const visR = Math.min(0.95, Math.max(0, r.panelReflectanceVis ?? 0.04));
  const irEps = Math.min(1, Math.max(0.05, r.panelEmissivityIr ?? 0.96));

  const starSpecWPerHz = (nuHz: number) => Math.PI * starAreaM2 * planckRadianceSiWPerM2SrHz(nuHz, r.starTemperatureK);
  const starTotalW = integrateBandWatts(FULL_SPECTRUM_BAND, starSpecWPerHz).watts;
  if (!(f > 0) || !(starTotalW > 0)) {
    return { starTotalW, absorbedW: 0, radiatingAreaM2: 0, collectorTempK: 0 };
  }

  const absorbedW = integrateBandWatts(
    FULL_SPECTRUM_BAND,
    nuHz => f * (1 - panelReflectanceAtNu(nuHz, visR, irEps)) * starSpecWPerHz(nuHz),
  ).watts;

  const radiatingAreaM2 = f * (2 - f) * 4 * Math.PI * r.orbitRadiusM * r.orbitRadiusM;
  let loK = 2.7;
  let hiK = Math.max(1000, r.starTemperatureK);
  for (let iter = 0; iter < 46; iter++) {
    const midK = 0.5 * (loK + hiK);
    const emittedW = integrateBandWatts(
      FULL_SPECTRUM_BAND,
      nuHz => radiatingAreaM2 * Math.PI * (1 - panelReflectanceAtNu(nuHz, visR, irEps)) * planckRadianceSiWPerM2SrHz(nuHz, midK),
    ).watts;
    if (emittedW < absorbedW) loK = midK;
    else hiK = midK;
  }
  return { starTotalW, absorbedW, radiatingAreaM2, collectorTempK: 0.5 * (loK + hiK) };
}

export function swarmGives(
  r: SwarmRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const f = Math.min(1, Math.max(0, r.coverageFraction));
  const shellAreaM2 = 4 * Math.PI * r.orbitRadiusM * r.orbitRadiusM;
  if (!(f > 0) && !((r.beaconWatts ?? 0) > 0)) {
    return buildGivesReading({
      address: r.address,
      family: 'swarms',
      band,
      moment,
      areaM2: shellAreaM2,
      parts: [],
      darkBecause: 'Dark, because no orbital collector swarm has been built around this star (coverage = 0)',
    });
  }

  const visR = Math.min(0.95, Math.max(0, r.panelReflectanceVis ?? 0.04));
  const irEps = Math.min(1, Math.max(0.05, r.panelEmissivityIr ?? 0.96));
  const starAreaM2 = 4 * Math.PI * r.starRadiusM * r.starRadiusM;
  const eq = swarmEquilibrium(r);
  const parts: EmissionPart[] = [];

  if (f > 0 && eq.collectorTempK > 0) {
    const wasteHeat = integrateBandWatts(
      band,
      nuHz =>
        eq.radiatingAreaM2 *
        Math.PI *
        (1 - panelReflectanceAtNu(nuHz, visR, irEps)) *
        planckRadianceSiWPerM2SrHz(nuHz, eq.collectorTempK),
    );
    if (wasteHeat.watts > 0) {
      parts.push({
        name: 'Collector swarm waste-heat thermal radiation',
        family: 'swarms',
        mechanism: 'First-Law Planck thermal re-radiation of intercepted starlight at collector equilibrium temperature',
        direction: 'isotropic',
        watts: wasteHeat.watts,
        temperatureK: eq.collectorTempK,
        basis: 'theory',
        source: 'Wright et al. 2014 ApJ 792, 26 AGENT Dyson-swarm formalism',
      });
    }

    const panelReflect = integrateBandWatts(
      band,
      nuHz => f * panelReflectanceAtNu(nuHz, visR, irEps) * Math.PI * starAreaM2 * planckRadianceSiWPerM2SrHz(nuHz, r.starTemperatureK),
    );
    if (panelReflect.watts > 0) {
      parts.push({
        name: 'Collector panel reflected starlight',
        family: 'swarms',
        mechanism: 'Residual reflection from photovoltaic/thermal collector surfaces',
        direction: 'isotropic',
        watts: panelReflect.watts,
        basis: 'theory',
        source: 'Solar-cell coverglass reflection (core/physics/matter/substances/index.ts solar cell)',
      });
    }
  }

  if ((r.beaconWatts ?? 0) > 0) {
    const beacon = integrateBandWatts(
      band,
      () => 0,
      [{ name: 'Swarm 1420 MHz coordination/telemetry beacon', nuCenterHz: H21.nu, sigmaHz: 2e3, totalWatts: r.beaconWatts! }],
    );
    if (beacon.watts > 0) {
      parts.push({
        name: 'Swarm telemetry radio beacon',
        family: 'swarms',
        mechanism: 'Narrowband 1420 MHz swarm coordination and beacon signal',
        direction: 'isotropic',
        watts: beacon.watts,
        basis: 'theory',
        source: 'Cocconi & Morrison 1959',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'swarms',
    band,
    moment,
    areaM2: eq.radiatingAreaM2 || shellAreaM2,
    parts,
    darkBecause: `Dark, because orbital collector swarm (${Math.round(eq.collectorTempK)} K) and host star (${Math.round(r.starTemperatureK)} K) emit zero photons in '${band.id}'`,
  });
}

export function swarmTakes(
  r: SwarmRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const f = Math.min(1, Math.max(0, r.coverageFraction));
  const visR = Math.min(0.95, Math.max(0, r.panelReflectanceVis ?? 0.04));
  const irEps = Math.min(1, Math.max(0.05, r.panelEmissivityIr ?? 0.96));
  const panelR = integrateBandMean(band, nuHz => panelReflectanceAtNu(nuHz, visR, irEps));

  const letThrough = 1 - f;
  const reflected = f * panelR;
  const swallowed = f * (1 - panelR);

  return buildTakesReading({
    address: r.address,
    family: 'swarms',
    band,
    reflected,
    letThrough,
    swallowed,
    spread: 0,
    opticalDepth: letThrough > 0 ? -Math.log(letThrough) : 100,
    basis: 'theory',
    source: 'Geometric covering fraction f of orbital collector swarm',
    reason:
      f <= 0
        ? 'No swarm present; 100% of starlight passes unobstructed'
        : `Swarm covers ${(f * 100).toFixed(1)}% of host star: ${(letThrough * 100).toFixed(1)}% passes between collectors, ${(swallowed * 100).toFixed(1)}% harvested as power/heat`,
  });
}
