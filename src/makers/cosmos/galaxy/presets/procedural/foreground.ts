import * as det from '../../../../../core/math/det';
import { DUST_RD_RATIO, SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { randF32 } from '../../../../../core/random/rng';
import { STREAM_PHOTO_FGSTARS } from '../../../../../universe/stream/names';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { type ObRootDonorCapture } from '../../subsystems/stars/star-clusters';
import { StellarPointWriter } from '../../subsystems/writer';
import { SourceShape, GalacticComponent, type ProceduralGalaxyParams } from '../../types';
import { type GalaxyPopulation, type GalaxyEmitOverrides } from './index';
import { withLight } from './light';

export function starSubject(
  params: ProceduralGalaxyParams,
  ctx: GalaxyStructureContext,
  seed: number,
  subj: 'star' | 'artefact',
  donorCapture?: ObRootDonorCapture,
): GalaxyPopulation {
  const nStars = subj === 'star' ? 9 : 4;
  const writer = new StellarPointWriter(nStars);
  const bright = Math.min(Math.max(params.starSubjectBright ?? 0.9, 0.1), 1.5);
  const lumScale = (params.intrinsicLum1e6LsunR / 18000) * 1850 * bright;
  if (subj === 'star') {
    writer.emit({
      x: 0,
      y: 0,
      z: 1.25,
      sx: 0.001,
      sy: 0.001,
      sz: 0.001,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      lum1e6Lsun: lumScale,
      u0: 9.58,
      u1: 0.0,
      tauV0: 0,
      microDetail: 0,
      dustOrNeb: 0,
      clsId: 4,
      component: GalacticComponent.FOREGROUND_STAR,
      archetype: SourceShape.POINT_STAR,
      isForegroundStar: true,
      seedId: 310000,
    });
  }
  const nCompStars = subj === 'star' ? 8 : 4;
  for (let k = 0; k < nCompStars; k++) {
    const x = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 0) - 0.5) * 4.8;
    const y = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 1) - 0.5) * 4.8;
    const z = (randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 2) - 0.5) * 4.8;
    const uL = randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 3);
    const uA = randF32(seed, STREAM_PHOTO_FGSTARS, 50 + k, 4);
    writer.emit({
      x,
      y,
      z,
      sx: 0.001,
      sy: 0.001,
      sz: 0.001,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      lum1e6Lsun: (params.intrinsicLum1e6LsunR / 18000) * (12 + 65 * det.pow(uL, 2.6)),
      u0: uA > 0.92 ? 8.85 + 0.35 * uA : 9.42 + 0.68 * uA,
      u1: -0.08,
      tauV0: 0,
      microDetail: 0,
      dustOrNeb: 0,
      clsId: 4,
      component: GalacticComponent.FOREGROUND_STAR,
      archetype: SourceShape.POINT_STAR,
      isForegroundStar: true,
      seedId: 310100 + k,
    });
  }
  withLight(ctx);
  return {
    ...(donorCapture ? { obRootDonors: donorCapture.records } : {}),
    foreground: writer.buf,
    structureCtx: ctx,
    resolvedStarLum1e6LsunR: 0,
    mappedLineLum1e6LsunR: 0,
    mappedStarLum1e6LsunR: 0,
    absorbedBol1e6Lsun: 0,
    emittedIr1e6Lsun: 0,
    dustColumnBudget: 0,
    hRDust: DUST_RD_RATIO * SCENE_RD,
    hZDust: 0.04,
    ringREff: 1.0,
  };
}

export function foregroundStars(
  params: ProceduralGalaxyParams, overrides: GalaxyEmitOverrides, nFgActual: number, seed: number,
): Float32Array<ArrayBuffer> | undefined {
  if (!nFgActual) return undefined;
  const writer = new StellarPointWriter(nFgActual);
  const foregroundScale = (overrides.foregroundLum1e6LsunR ?? params.intrinsicLum1e6LsunR) / 18000;
  const fgLumBase = foregroundScale * 165;
  for (let k = 0; k < nFgActual; k++) {
    const x = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 0) - 0.5) * 5.2;
    const y = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 1) - 0.5) * 5.2;
    const z = (randF32(seed, STREAM_PHOTO_FGSTARS, k, 2) - 0.5) * 1.2;
    const uLum = randF32(seed, STREAM_PHOTO_FGSTARS, k, 3);
    const uAge = randF32(seed, STREAM_PHOTO_FGSTARS, k, 4);
    writer.emit({
      x,
      y,
      z,
      sx: 0.002,
      sy: 0.002,
      sz: 0.002,
      qx: 0,
      qy: 0,
      qz: 0,
      qw: 1,
      lum1e6Lsun: fgLumBase * (0.35 + 2.4 * det.pow(uLum, 2.2)),
      u0: uAge > 0.92 ? 8.75 + 0.45 * uAge : 9.38 + 0.72 * uAge,
      u1: 0.0,
      tauV0: 0,
      microDetail: 0,
      dustOrNeb: 0,
      clsId: 4,
      component: GalacticComponent.FOREGROUND_STAR,
      archetype: SourceShape.POINT_STAR,
      isForegroundStar: true,
      seedId: 300000 + k,
    });
  }
  return writer.buf;
}
