import { BAR_Q, barPoint } from '../../../physics/stellar/bar';
import { VolumeKind } from '../../../types';
import { randF32 } from '../../../../../../core/random/rng';
import { STREAM_PHOTO_STELLAR } from '../../../../../../universe/stream/names';
import { SplatComponent } from '../../../types';
import { barHook, smoothstep01 } from '../../galaxy-field';
import type { stellarPlan } from './allocation';

const ID_BAR = 200000;

export function emitBar(plan: ReturnType<typeof stellarPlan>) {
  let {
    writer, ctx, totalStellarLum1e6LsunR, exactBudgetMode, catalogue,
    rawBulge, barVal, mixing, mix, bend, wBar, discMass, nBarMax,
    p, seed, stellarML
  } = plan;
  if (nBarMax > 0 && wBar > 1e-6 && (exactBudgetMode || barVal > 1e-4)) {
    const gBar = exactBudgetMode ? 1.0 : Math.pow(barVal, 0.65);
    const nBarEff = gBar * nBarMax;
    const nBarActive = exactBudgetMode ? nBarMax : Math.min(nBarMax, Math.ceil(nBarEff));
    if (nBarActive > 0) {
      const bLen = Math.max(p.barLen, 0.25);
      const cB = Math.cos(ctx.barAngleRad);
      const sB = Math.sin(ctx.barAngleRad);
      const chi = ctx.winding;
      const bp = p.bpPseudobulge ?? 0;
      const aX2 = ctx.rings?.x2 ?? 0.17 * bLen;
      const stellarExtent = ctx.rings ? 1 : 1.25;
      const bX2 = 0.76 * aX2;
      const qRad = p.quenchRadius ?? 0;
      const x2Unquenched = 1.0 - smoothstep01(0.05, 0.30, qRad);

      let wMaxSum = 0.0;
      const imbalance = mixing * .16 * Math.sin(ctx.arms[0]!.beat) * smoothstep01(0, .45, p.vary ?? .42);
      const fAnsae = mix(.97, .68) * barVal * (0.5 + 0.5 * rawBulge);
      const coords = new Float32Array(nBarActive * 5);
      const shifts = (catalogue ? [0,1,2] : [0,1,2,3]).map(j => randF32(seed, STREAM_PHOTO_STELLAR, ID_BAR, j));
      const alpha = catalogue ? 1 / 1.2207440846057596 : 1 / 1.1673039782614187;
      const axisRatio = Math.max(.15, Math.min(.8, p.barWidth ?? BAR_Q));

      for (let i = 0; i < nBarActive; i++) {
        const id = ID_BAR + i;
        const uMode = randF32(seed, STREAM_PHOTO_STELLAR, id, 6);
        const isX2Nuc = !exactBudgetMode && uMode < .09;
        const along = (shifts[0]! + i*alpha) % 1;
        const [u, v] = isX2Nuc || catalogue ? [2 * along - 1, 0] : barPoint(along, (shifts[3]! + i*alpha**4) % 1, axisRatio);
        const au = Math.abs(u);
        const density = catalogue ? catalogue.barDensity(au, mix(.48, .55)) : 1;
        const wItem = isX2Nuc
          ? (p.nuclearBar ?? 0) * (0.35 + 0.65 * x2Unquenched)
          : (density + fAnsae * Math.exp(-Math.pow((au - 0.90) / 0.075, 2))) *
            (1 + imbalance * u * smoothstep01(.62, .90, au));
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nBarEff - i, 0.0), 1.0);
        wMaxSum += entrance * wItem;

        const radius = Math.sqrt(-2 * Math.log(Math.max(1e-7,(shifts[1]! + i*alpha**2) % 1)));
        const angle = 2 * Math.PI * ((shifts[2]! + i*alpha**3) % 1);
        const gLat = radius * Math.cos(angle);
        const gZ = radius * Math.sin(angle);
        const uJit = randF32(seed, STREAM_PHOTO_STELLAR, id, 5);
        const baseHz = Math.max(p.thick * 0.72, 0.020);
        const o = i * 5;

        if (isX2Nuc) {
          const th = (seed % 181) * Math.PI / 180;
          const lx = aX2 * stellarExtent * u * Math.cos(th) - gLat * .16 * bX2 * Math.sin(th);
          const ly = aX2 * stellarExtent * u * Math.sin(th) + gLat * .16 * bX2 * Math.cos(th);
          coords[o + 0] = cB * lx - sB * ly;
          coords[o + 1] = sB * lx + cB * ly;
          coords[o + 2] = gZ * baseHz * 0.55;
          coords[o + 3] = (7.85 + 1.15 * uJit) * x2Unquenched + 9.75 * (1.0 - x2Unquenched);
          coords[o + 4] = wItem;
        } else {
          const hookLocal = chi * Math.sign(u || 1) * barHook(au) * bLen;
          const lx = u * bLen;
          const offset = catalogue ? catalogue.barOffset(bLen, p.barWidth, 1 - smoothstep01(.34, .68, au), gLat) : bLen * v;
          const ly = offset + hookLocal + bLen * bend * u * u;

          const xBuckle = au / 0.46;
          const peanutLobe = bp * xBuckle * xBuckle * Math.exp(-0.68 * xBuckle * xBuckle);
          const a = baseHz * (1 + .85 * peanutLobe);
          const b = bLen * .24 * peanutLobe;
          const lz = gZ * (a + .5 * b);

          const x = cB * lx - sB * ly;
          const y = sB * lx + cB * ly;
          const barAge = uMode > .95 ? 9.1 + .4 * uJit
            : 9.9 - .21 * au + .28 * (uJit - .5);

          coords[o + 0] = x;
          coords[o + 1] = y;
          coords[o + 2] = lz;
          coords[o + 3] = barAge;
          coords[o + 4] = wItem;
        }
      }

      const barLogZ = -.1;
      const totBarLum = totalStellarLum1e6LsunR * wBar;
      const denomBar = Math.max(wMaxSum, 1e-12);
      for (let i = 0; i < nBarActive; i++) {
        const o = i * 5;
        const entrance = exactBudgetMode ? 1.0 : Math.min(Math.max(nBarEff - i, 0.0), 1.0);
        const lum = entrance * ((totBarLum * (coords[o + 4] ?? 1)) / denomBar);
        if (lum <= 1e-9) continue;
        discMass -= lum * stellarML(coords[o + 3]!, barLogZ) / totalStellarLum1e6LsunR;
        writer.population({
          x: coords[o + 0] ?? 0,
          y: coords[o + 1] ?? 0,
          z: coords[o + 2] ?? 0,
          lum1e6Lsun: lum,
          u0: coords[o + 3] ?? 9.7,
          u1: barLogZ,
          tauV0: 0,
          microDetail: 0,
          dustOrNeb: 0,
          clsId: (coords[o + 3] ?? 9.7) < 8.6 ? 1 : 0,
          component: SplatComponent.BAR,
          archetype: VolumeKind.STELLAR,
          seedId: ID_BAR + i,
        }, .5*p.thick);
      }
    }
  }
  return discMass;
}
