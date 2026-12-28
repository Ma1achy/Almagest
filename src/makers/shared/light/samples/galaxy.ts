import { failed, succeeded, type Result } from '../../../../core/result';
import { MILKY_WAY } from '../../../cosmos/galaxy/catalogue/milky-way';
import { PRESETS as GALAXY_PRESETS, defaultParams } from '../../../cosmos/galaxy/presets/procedural/index';
import { lightFor } from '../../../cosmos/galaxy/physics/galaxy-model';
import { defaultMilkyWayParams } from '../adapters/sky/galactic-light';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import type { PhysicalLightRecord } from '../records';

export function sampleGalaxy(address: string, name: string, seed: number): Result<PhysicalLightRecord, LightFault> {
  if (name === 'milky_way') {
    return succeeded({
      kind: 'the-web',
      address,
      target: 'galaxy',
      galaxyParams: defaultMilkyWayParams(),
      stellarMassMsun: MILKY_WAY.stellarMassMsun,
      sfrMsunYr: 1.65,
    });
  }
  if (name === 'spiral') {
    const p = defaultParams({ ...GALAXY_PRESETS.spiral, seed });
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 4.5e10, sfrMsunYr: 2.1 });
  }
  if (name === 'barred') {
    const p = defaultParams({ ...GALAXY_PRESETS.barred, seed });
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 5e10, sfrMsunYr: 1.8 });
  }
  if (name === 'elliptical') {
    const p = defaultParams({
      ...GALAXY_PRESETS.elliptical,
      seed,
      bulge: 0.94,
      bulgeSize: 0.62,
      sersicN: 4.0,
      arms: 0,
      armStrength: 0,
      bar: 0,
      dust: 0,
      nDustEmit: 0,
      knots: 0,
      gasFraction: 0,
    });
    p.intrinsicLum1e6LsunR = lightFor(p, 1.5e11) / 1e6;
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 1.5e11, sfrMsunYr: 0 });
  }
  if (name === 'merger') {
    const p = defaultParams({
      ...GALAXY_PRESETS.spiral,
      seed,
      mergerActive: true,
      mergerMassRatio: 0.85,
      mStage: 2.0,
      dust: 0.92,
      knots: 1.35,
      starFormationRate: 14.0,
      gasFraction: 0.28,
    });
    p.intrinsicLum1e6LsunR = lightFor(p, 7e10) / 1e6;
    return succeeded({ kind: 'the-web', address, target: 'galaxy', galaxyParams: p, stellarMassMsun: 7e10, sfrMsunYr: 14.0 });
  }
  if (name === 'active_nucleus') {
    const p = defaultParams({
      ...GALAXY_PRESETS.elliptical,
      seed,
      bulge: 0.90,
      bulgeSize: 0.62,
      sersicN: 4.3,
      arms: 0,
      armStrength: 0,
      dust: 0.08,
      knots: 0.05,
      agnStrength: 0.65,
      jetStrength: 1.0,
    });
    p.intrinsicLum1e6LsunR = lightFor(p, 2.5e11) / 1e6;
    return succeeded({
      kind: 'the-web',
      address,
      target: 'galaxy',
      galaxyParams: p,
      stellarMassMsun: 2.5e11,
      sfrMsunYr: 0.1,
      activeNucleusErgS: 4.5e44,
      jetStrength: 1.0,
    });
  }
  return failed({
    kind: 'unknown-target',
    address,
    missing: `galaxy sample '${name}'`,
  });
}
