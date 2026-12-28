import { gravityM3KgS2, lightSpeedMS } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { EV, H, evOfNu } from '../../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../../universe/time/clock';
import {
  burstAt,
  compactOf,
  flareAt,
  slipAt,
  spinPower,
} from '../../../../../universe/systems/stars/compact';
import { freeFreeEmissivity } from '../../../../../core/physics/light/gas/freefree';
import {
  WATTS_PER_ERG_S,
  blackBodySurfaceWatts,
  integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
  type SpectralBand,
} from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../../reading';
import type { DeadStarRecord } from '../../records';

const GRAV_G = gravityM3KgS2;
const C_M_S = lightSpeedMS;

export function deadStarGives(
  r: DeadStarRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = 4 * Math.PI * r.radiusM * r.radiusM;
  const compactness = (GRAV_G * r.massKg) / (r.radiusM * C_M_S * C_M_S);
  const redshiftG = Math.sqrt(Math.max(0.05, 1 - 2 * compactness));

  const compact = compactOf(
    {
      kind: r.remnantKind,
      mass: r.massKg,
      radius: r.radiusM,
      temperature: r.temperatureK,
      since: r.ageGyr,
      day: r.rotationDayS,
      field: r.magneticFieldG,
    },
    r.seed,
  );

  const parts: EmissionPart[] = [];

  if (r.remnantKind === 'white dwarf') {
    const wd = blackBodySurfaceWatts(band, r.temperatureK, areaM2, 1, redshiftG);
    if (wd.watts > 0) {
      parts.push({
        name: 'White dwarf photosphere',
        family: 'dead-stars',
        mechanism: 'Cooling degenerate-core surface blackbody with gravitational redshift',
        direction: 'isotropic',
        watts: wd.watts,
        temperatureK: r.temperatureK,
        basis: 'theory',
        source: 'universe/systems/stars/compact.ts + core/physics/light/spectrum/domain.ts thermal',
      });
    }
    if (r.novaShellYears !== undefined && r.novaShellYears > 0) {
      // source: Expanding classical nova ionised shell free-free emission, EM decaying as t^-3 (Bode & Evans 2008).
      const shellEmCm3 = 2e59 / Math.max(1, r.novaShellYears) ** 3;
      const shell = integrateBandWatts(band, nuHz => WATTS_PER_ERG_S * shellEmCm3 * freeFreeEmissivity(nuHz, 12000));
      if (shell.watts > 0) {
        parts.push({
          name: 'Nova ejecta shell',
          family: 'dead-stars',
          mechanism: 'Expanding photoionised nova shell free-free emission',
          direction: 'isotropic',
          watts: shell.watts,
          temperatureK: 12000,
          basis: 'theory',
          source: 'Bode & Evans 2008 Classical Novae + spectrum/freefree.ts',
        });
      }
    }
  } else {
    const glitchBoost = 1 + slipAt(compact, r.seed, r.rotationDayS, moment);
    const meanCrustK = Math.pow(0.5 * (compact.pole ** 4 + compact.belt ** 4), 0.25) * Math.pow(glitchBoost, 0.25);
    const crust = blackBodySurfaceWatts(band, meanCrustK, areaM2, 1, redshiftG);
    if (crust.watts > 0) {
      parts.push({
        name: 'Neutron star crust',
        family: 'dead-stars',
        mechanism: 'Redshifted thermal emission from magnetised neutron-star surface',
        direction: 'isotropic',
        watts: crust.watts,
        temperatureK: meanCrustK,
        basis: 'theory',
        source: 'universe/systems/stars/compact.ts crustHeat + slipAt',
      });
    }

    for (const [idx, cap] of compact.caps.entries()) {
      const capAreaM2 = Math.PI * (cap.radius * r.radiusM) ** 2;
      const capPower = blackBodySurfaceWatts(band, cap.kelvin, capAreaM2, 1, redshiftG);
      if (capPower.watts > 0) {
        parts.push({
          name: `Heated polar cap ${idx + 1}`,
          family: 'dead-stars',
          mechanism: 'Return-current heated magnetic polar cap',
          direction: 'beamed',
          watts: capPower.watts,
          temperatureK: cap.kelvin,
          halfAngleRad: Math.max(0.15, cap.radius * 2),
          bipolar: false,
          basis: 'measured',
          source: 'universe/systems/stars/compact.ts openCap + NICER polar cap fits',
        });
      }
    }

    const alivePulsar = compact.field / (r.rotationDayS * r.rotationDayS) > 1.7e11;
    const edotW = spinPower(r.rotationDayS, compact.field);
    if (alivePulsar && edotW > 0) {
      // source: Coherent pulsar radio beam (~1e-5 Edot, spectral index -1.6 above 50 MHz turnover; Lorimer & Kramer 2004).
      const radioPowerW = 1e-5 * edotW;
      const radio = integrateBandWatts(band, nuHz => {
        if (nuHz < 1e7 || nuHz > 1e11) return 0;
        const x = nuHz / 1e8;
        const shape = x < 1 ? x * x : x ** -1.6;
        return (radioPowerW / 2.5e8) * shape;
      });
      if (radio.watts > 0) {
        parts.push({
          name: 'Pulsar coherent radio beam',
          family: 'dead-stars',
          mechanism: 'Coherent magnetospheric curvature/maser radio beam',
          direction: 'beamed',
          watts: radio.watts,
          halfAngleRad: Math.max(0.08, Math.min(0.45, compact.caps[0]?.radius ?? 0.15)),
          bipolar: true,
          basis: 'measured',
          source: 'universe/systems/stars/compact.ts spinPower + Lorimer & Kramer 2004',
        });
      }

      // source: Fermi-LAT 2PC (Abdo et al. 2013, ApJS 208, 17): L_gamma ~ sqrt(1e26 W * Edot), E^-1.6 exp(-E / 2.5 GeV) + synchrotron wind (kinds/cosmos/star/neutron/index.ts 1.3e-5).
      const gammaLumW = Math.min(0.3 * edotW, Math.sqrt(1e26 * edotW));
      const magnetosphere = integrateBandWatts(band, nuHz => {
        const eV = evOfNu(nuHz);
        if (eV < 0.1 || eV > 5e11) return 0;
        const gev = eV / 1e9;
        if (eV >= 1e5) {
          const shape = gev ** -0.6 * Math.exp(-gev / 2.5);
          return gammaLumW * shape * (H / (2.4 * 1e9 * EV));
        }
        return (1.3e-5 * edotW) / Math.max(nuHz, 1e12);
      });
      if (magnetosphere.watts > 0) {
        parts.push({
          name: 'Pulsar magnetosphere and wind',
          family: 'dead-stars',
          mechanism: 'Outer-gap curvature gamma rays and synchrotron pulsar wind',
          direction: 'beamed',
          watts: magnetosphere.watts,
          halfAngleRad: 0.35,
          bipolar: true,
          basis: 'measured',
          source: 'Abdo et al. 2013 Fermi-LAT 2PC + kinds/cosmos/star/neutron/index.ts wind',
        });
      }
    }

    const flare = flareAt(compact, r.seed, moment);
    if (flare) {
      const fireballArea = areaM2 * flare.size * flare.size;
      const fire = blackBodySurfaceWatts(band, Math.min(4e8, flare.core * 0.1), fireballArea, 0.02, redshiftG);
      if (fire.watts > 0) {
        parts.push({
          name: 'Magnetar trapped pair fireball',
          family: 'dead-stars',
          mechanism: 'Crustal magnetic rupture pair-plasma fireball',
          direction: 'isotropic',
          watts: fire.watts,
          temperatureK: flare.core * 0.1,
          basis: 'measured',
          source: 'universe/systems/stars/compact.ts flareAt',
        });
      }
    }

    if ((r.accretingKgS ?? 0) > 0) {
      const burst = burstAt(r.seed, moment);
      if (burst) {
        const swellR = Math.max(1, burst.swell) * r.radiusM;
        const burstK = burst.swell > 1 ? burst.swellHeat : burst.heat;
        const burstPower = blackBodySurfaceWatts(band, burstK, 4 * Math.PI * swellR * swellR, 1, redshiftG);
        if (burstPower.watts > 0) {
          parts.push({
            name: 'Type I thermonuclear X-ray burst',
            family: 'dead-stars',
            mechanism: 'Runaway helium/hydrogen flash on accreting neutron-star ocean',
            direction: 'isotropic',
            watts: burstPower.watts,
            temperatureK: burstK,
            basis: 'measured',
            source: 'universe/systems/stars/compact.ts burstAt',
          });
        }
      }
    }
  }

  const darkBecause =
    r.remnantKind === 'white dwarf'
      ? `Dark, because a non-accreting white dwarf at ${Math.round(r.temperatureK)} K has an exponential Wien cutoff well below X-ray and gamma-ray energies`
      : `Dark, because this neutron star (period ${r.rotationDayS.toPrecision(3)} s, B = ${compact.field.toExponential(2)} G) `
        + `lies below the pair-cascade death line or outside active photon energies in '${band.id}'`;

  const midNu = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const mono = Math.PI * areaM2 * planckRadianceSiWPerM2SrHz(midNu, r.temperatureK, 1, redshiftG);

  return buildGivesReading({
    address: r.address,
    family: 'dead-stars',
    band,
    moment,
    areaM2,
    parts,
    darkBecause,
    monochromaticWattsPerHz: mono,
  });
}

export function deadStarTakes(
  r: DeadStarRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const reflected = r.remnantKind === 'white dwarf' ? 0.03 : 0.05;
  return buildTakesReading({
    address: r.address,
    family: 'dead-stars',
    band,
    reflected,
    letThrough: 0,
    swallowed: 1 - reflected,
    spread: 0,
    opticalDepth: 1e9,
    basis: 'theory',
    source: 'Dense degenerate atmosphere electron scattering + thermalisation',
    reason: `Opaque ${r.remnantKind} surface thermalises incident flux with minor electron back-scatter`,
  });
}
