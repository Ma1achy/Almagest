import { postShockK, shockHbeta } from '../../../../../core/physics/dynamics/remnant';
import { lightSpeedKmS, lightSpeedUmS } from '../../../../../core/physics/constants';
import { synchrotronEmissivity } from '../../../../../core/physics/light/spectrum/cosmic-rays';
import { hotGasContinuum } from '../../../../cosmos/galaxy/physics/spectrum/sources';
import { FLOW_SPECTRA } from '../../../../cosmos/galaxy/physics/gas/flow/spectra';
import { WATTS_PER_ERG_S, integrateBandWatts, type SpectralBand, type SpectralLine } from '../../../../../core/physics/light/spectrum/bands';
import { type EmissionPart } from '../../reading';
import type { GasCloudRecord } from '../../records';

export function shockEmission(
  r: GasCloudRecord, band: SpectralBand, parts: EmissionPart[], areaM2: number, volumeCm3: number,
  hydrogenDensityCm3: number, electronDensityCm3: number, plasmaFrequencyHz: number, cosmicRayScale: number,
): void {
  // source: Radiative + Sedov shock (Dopita & Sutherland 1996, core/physics/dynamics/remnant.ts shockHbeta, flow-spectra.ts SHOCK).
  // source: Post-shock T = (3/16) mu m_p v^2 / k_B X-rays & SNR synchrotron.
  const vKmS = Math.max(40, r.shockSpeedKmS ?? 250);
  const tShockK = Math.min(5e8, Math.max(2e4, postShockK(vKmS)));
  const hbErgSCm2 = shockHbeta(Math.min(vKmS, 300), hydrogenDensityCm3);
  const shockLinePowerW = WATTS_PER_ERG_S * areaM2 * 1e4 * hbErgSCm2 * 9.0;
  const shockLines: SpectralLine[] = FLOW_SPECTRA.shock.flatMap((group, gIdx) =>
    group.map(([um, share]) => {
      const nu0 = lightSpeedUmS / um;
      return {
        name: `Shock line ${um.toFixed(3)} um`,
        nuCenterHz: nu0,
        sigmaHz: (nu0 * vKmS) / lightSpeedKmS,
        totalWatts: (shockLinePowerW / 3) * share * (gIdx === 2 && vKmS < 90 ? 0.1 : 1),
      };
    }),
  );
  const shockOpt = integrateBandWatts(band, () => 0, shockLines);
  if (shockOpt.watts > 0) {
    parts.push({
      name: 'Radiative shock cooling lines',
      family: 'gas-by-kind',
      mechanism: 'Post-shock hydrogen and forbidden [S II]/[O I]/[O III] cooling lines',
      direction: 'isotropic',
      watts: shockOpt.watts,
      temperatureK: 1.5e4,
      basis: 'measured',
      source: 'Dopita & Sutherland 1996 + makers/cosmos/galaxy/physics/gas/flow/spectra.ts FLOW_SPECTRA.shock',
    });
  }
  if (tShockK >= 1e5) {
    const shockX = integrateBandWatts(band, nuHz => {
      if (nuHz <= plasmaFrequencyHz) return 0;
      return WATTS_PER_ERG_S * hotGasContinuum(nuHz, tShockK) * 4 * electronDensityCm3 * hydrogenDensityCm3 * volumeCm3;
    });
    if (shockX.watts > 0) {
      parts.push({
        name: 'Shock-heated X-ray shell',
        family: 'gas-by-kind',
        mechanism: 'Adiabatic blast-wave heated X-ray thermal plasma',
        direction: 'isotropic',
        watts: shockX.watts,
        temperatureK: tShockK,
        basis: 'theory',
        source: 'Sedov-Taylor rankine-hugoniot post-shock plasma + spectrum/sources.ts',
      });
    }
  }
  const bFieldG = Math.max(2e-5, r.magneticFieldG ?? 5e-5);
  const syncRes = integrateBandWatts(band, nuHz => {
    if (nuHz <= plasmaFrequencyHz || nuHz > 1e18) return 0;
    return WATTS_PER_ERG_S * synchrotronEmissivity(nuHz, bFieldG, electronDensityCm3) * Math.max(1, cosmicRayScale * 20) * volumeCm3;
  });
  if (syncRes.watts > 0) {
    parts.push({
      name: 'Shock-accelerated synchrotron',
      family: 'gas-by-kind',
      mechanism: 'Diffusive shock-accelerated electrons in compressed magnetic field',
      direction: 'isotropic',
      watts: syncRes.watts,
      basis: 'theory',
      source: 'core/physics/light/spectrum/cosmic-rays.ts synchrotronEmissivity',
    });
  }
}
