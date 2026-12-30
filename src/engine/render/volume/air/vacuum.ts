import { dot, len, unit } from '../../../../core/math/vec';
import { failed, succeeded } from '../../../../core/result';
import type { Answer } from '../../../../universe/address/faces';
import type { AirLamp, AirView } from '../../../../universe/systems/air/gives';
import { skyBandsUm, skyRgb } from '../../light/sky/bands';
import { packVacuumAir } from './record';

export function vacuumView(lamps: readonly AirLamp[], albedo: readonly number[], radiusM: number, heightM: number,
  nightWm2SrUm: readonly number[] = [0, 0, 0, 0]): AirView {
  const zero = { sweeps: 0, residual: 0 };
  const r0 = radiusM + heightM;
  const sinDip = -Math.sqrt(Math.max(0, 1 - (radiusM / r0) * (radiusM / r0)));
  const directWm2Um = skyBandsUm.map((_, k) => {
    let total = 0;
    for (const lamp of lamps) if (lamp.eastNorthUp[2] > 0) total += (lamp.fluxWm2Um[k] ?? 0) * lamp.eastNorthUp[2];
    return total;
  });
  const skyWm2Um = skyBandsUm.map((_, k) => Math.PI * (nightWm2SrUm[k] ?? 0));
  return {
    lamps, bandsUm: skyBandsUm, bandToRgb: skyRgb, sky: zero, cells: zero,
    volume: { radiusM, topM: 0 },
    surface: { albedo: [...albedo], directWm2Um, skyWm2Um },
    emission: { oxygenCdM2: 0, nightWm2SrUm: [...nightWm2SrUm] },
    pack: () => succeeded(packVacuumAir(radiusM, albedo, nightWm2SrUm, lamps)),
    rays(directions, pixelRad, paths = 0): Answer<{ radianceWm2SrUm: Float32Array; transmission?: Float32Array; tracedWm2SrUm?: Float32Array }> {
      const count = directions.length / 3;
      if (!Number.isInteger(count) || !count || !(pixelRad > 0 && Number.isFinite(pixelRad))
        || !Number.isInteger(paths) || paths < 0 || paths > 0xffffffff)
        return failed({ kind: 'outside-law', law: 'sky light', says: 'Give east, north and up per ray, a positive pixel width and a nonnegative whole path count.' });
      const radianceWm2SrUm = new Float32Array(count * 4);
      const other = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) {
        const raw: [number, number, number] = [directions[3 * i]!, directions[3 * i + 1]!, directions[3 * i + 2]!];
        const l = len(raw);
        if (!(l > 0 && Number.isFinite(l)))
          return failed({ kind: 'outside-law', law: 'sky light', says: 'Give nonzero finite ray directions.' });
        const d = unit(raw, l);
        if (d[2] < sinDip) {
          const b = r0 * d[2];
          const disc = Math.max(0, b * b - (r0 * r0 - radiusM * radiusM));
          const t = Math.max(0, -b - Math.sqrt(disc));
          const n = unit([t * d[0], t * d[1], r0 + t * d[2]]);
          for (let k = 0; k < 4; k++) {
            let down = Math.PI * (nightWm2SrUm[k] ?? 0);
            for (const lamp of lamps) {
              const mu = dot(n, lamp.eastNorthUp);
              if (mu > 0) down += (lamp.fluxWm2Um[k] ?? 0) * mu;
            }
            radianceWm2SrUm[4 * i + k] = (albedo[k] ?? 0) / Math.PI * down;
            other[4 * i + k] = paths ? radianceWm2SrUm[4 * i + k]! : 0;
          }
          continue;
        }
        for (let k = 0; k < 4; k++) {
          let value = nightWm2SrUm[k] ?? 0;
          if (!paths) for (const lamp of lamps) {
            const radius = Math.max(lamp.radiusRad, 1e-4);
            const c = Math.max(-1, Math.min(1, dot(d, lamp.eastNorthUp)));
            const angle = Math.sqrt(Math.max(0, 2 * (1 - c)));
            if (angle < radius) {
              const r2 = (angle * angle) / (radius * radius);
              // source: planet-air view.rs, wavelength-dependent limb darkening across the star disc.
              const dark = 0.93 - 0.55 * (skyBandsUm[k]! - 0.39) / 0.31;
              const weight = (1 - dark + dark * Math.sqrt(Math.max(0, 1 - r2))) / ((1 - dark / 3) * Math.PI * radius * radius);
              value += (lamp.fluxWm2Um[k] ?? 0) * weight;
            }
          }
          radianceWm2SrUm[4 * i + k] = value;
          other[4 * i + k] = paths ? value : 1;
        }
      }
      return succeeded({ radianceWm2SrUm, ...paths ? { tracedWm2SrUm: other } : { transmission: other } });
    },
  };
}
