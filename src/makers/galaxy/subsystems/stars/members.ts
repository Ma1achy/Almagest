import { stellarProfile } from '../../../../engine/camera/observe/detector';
import { nanomaggies } from '../../../../engine/camera/observe/budget';
import { localBubble, localDust } from '../../physics/gas/field';
import { KAPPA_D } from '../../physics/gas/light/metallicity';
import type { GalaxyStructureContext } from '../galaxy-field';
import { randF32 } from '../../../../core/random/rng';
import { STREAM_PHOTO_KNOTS } from '../../../../core/stream/names';
import { maxPhysicalStarLum1e6LsunR } from '../../scene/stellar/luminosity';

export function detectionLimit(co: Float32Array, beamPixels: number, foregroundNmgy = 0) {
  const reads = Math.max(1, co[27]!);
  const background = beamPixels * reads * (foregroundNmgy * co[17]! +
    (co[21]! + co[23]! ** 2) / Math.max(co[25]! || 1, 1e-12));
  const electrons = 12.5 + Math.sqrt(156.25 + 25 * background);
  return electrons / Math.max(1e-30, co[17]! * reads);
}

// The bright tail has dN/dL = A/L². Below the turnoff use the
// catalogue main-sequence approximation L ~ M^4. A Salpeter mass
// function then gives N(>L) ~ L^(-1.35/4). With lifetime ~ M/L,
// the turnoff is (10 Gyr / age)^(4/3) solar luminosities. Integrate
// both branches for A instead of extending L^-2 to arbitrarily faint
// magnitudes, where it would spend the entire budget each decade.
const beta = 1.35 / 4;
export function clusterLuminosityFunction(total: number, logAge: number) {
  const top = maxPhysicalStarLum1e6LsunR(logAge);
  const turn = Math.min(top, 1e-6 * 10 ** ((10-logAge)*4/3));
  const a = total / (Math.log(top/turn) + 1/(1-beta));
  const giants = a * (1/turn - 1/top);
  return {
    top,
    brighterThan: (l: number) => l >= turn ? Math.max(0, a * (1/l - 1/top))
      : giants + a/(beta*turn) * ((turn/l)**beta - 1),
    luminosity: (rank: number) => rank <= giants ? 1/(rank/a + 1/top)
      : turn * (1 + (rank-giants)*beta*turn/a)**(-1/beta),
  };
}

export function memberRankStep(seed: number, id: number, j: number) {
  return -Math.log1p(-.999999 * randF32(seed, STREAM_PHOTO_KNOTS, id, 80 + j));
}

// Most clusters near the plane are hidden by dust many times over. Such a
// verdict stands while the eye moves by less than this share of the range:
// no member is drawn either way, so the picture never depends on the path.
export const DARK_MARGIN = 2;

export function foreground(ctx: GalaxyStructureContext) {
  const pc = 1000 * ctx.units.kpcPerUnit;
  const bubble = ctx.gas && localBubble(ctx, ctx.gas.tables.kpcPerUnit);
  const density = stellarProfile(ctx.params);
  const unit = ctx.params.intrinsicLum1e6LsunR * 1e6 / pc**2 * nanomaggies(4.65 + 21.572);
  const luminance = (column: number) => column * unit;
  return (center: readonly number[], x: number, y: number, z: number, range: number, near: number,
    limit: number, cutoff: number, corrected: (limit: number, tau: number, light: number) => number) => {
    const clear = corrected(limit, 0, 0);
    if (clear >= cutoff) return clear;
    const length = Math.max(0, Math.min(range - near, 6, 3 * range / Math.max(.001, Math.abs(z))));
    // Quadratic spacing resolves the thin gas layer at the source.
    let tau = 0, column = 0, crossed = false;
    for (let i = 15; i >= 0; i--) {
      const step = (2*i + 1) * length / 256;
      const t = (i*i + i + .5) * length / (256*range);
      const a = center[0]! - x*t, b = center[1]! - y*t, c = center[2]! - z*t;
      const radius = Math.sqrt(a*a + b*b);
      const dt = ctx.gas ? localDust(ctx,a,b,c,bubble,radius) * KAPPA_D * step * pc : 0;
      column += density(a,b,c,radius) * Math.exp(-tau - .5*dt) * step;
      tau += dt;
      if (i > 0 && (i & 1) === 0) {
        const lower = corrected(limit, tau, luminance(column));
        if (lower >= DARK_MARGIN * cutoff || (lower >= cutoff && crossed)) return lower;
        crossed = lower >= cutoff;
      }
    }
    return { tau, brightness: luminance(column) };
  };
}
