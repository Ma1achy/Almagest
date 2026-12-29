import type { MergerGalaxyType, ProceduralGalaxyParams } from '../../types';
import { type MergerProgenitorInputs, type MergerEvalOptions } from './records';
import { clamp } from './dynamics/gravity';
import { MERGER_DEFAULT_STAGE, mergerStage } from './settings';

export function mergerProgenitorInputs(
  p: ProceduralGalaxyParams,
): [MergerProgenitorInputs, MergerProgenitorInputs] {
  const q = clamp(p.mergerMassRatio ?? 0.75, 0.08, 1.0);
  const ty1: MergerGalaxyType = p.mType1 ?? (p.bulge > 0.8 && p.arms === 0 ? 'elliptical' : 'spiral');
  const ty2: MergerGalaxyType = p.mType2 ?? ty1;
  return [
    {
      type: ty1,
      mass: 1.0,
      arms: Math.max(0, Math.round(p.mArms1 ?? (ty1 === 'spiral' ? p.arms : 0))),
      bar: clamp(p.mBar1 ?? p.bar, 0.0, 1.0),
    },
    {
      type: ty2,
      mass: q,
      arms: Math.max(0, Math.round(p.mArms2 ?? (ty2 === 'spiral' ? p.arms : 0))),
      bar: clamp(p.mBar2 ?? 0, 0.0, 1.0),
    },
  ];
}

export function mergerInputs(p: ProceduralGalaxyParams, opts: MergerEvalOptions) {
  const isolate = opts.isolate === true;
  const [in1, in2] = mergerProgenitorInputs(p);
  const q = in2.mass;
  const rp = clamp(p.mPeri ?? 0.95, 0.32, 3.2);
  const mStage = mergerStage(p.mStage ?? MERGER_DEFAULT_STAGE);
  const spin1 = p.mSpin1 ?? 25;
  const spin2 = p.mSpin2 ?? 55;
  const node1 = p.mNode1Deg ?? -28;
  const node2 = p.mNode2Deg ?? 152;
  const tiltDeg = p.mTilt ?? 22;
  const mEcc = clamp(p.mEcc ?? 1.0, 0.55, 1.45);
  const mFric = clamp(p.mFriction ?? 0.45, 0.0, 1.5);
  const ty1 = in1.type;
  const ty2 = in2.type;
  const arms1 = in1.arms;
  const arms2 = in2.arms;
  const bar1 = in1.bar > 0.35;
  const bar2 = in2.bar > 0.35;
  const bulgeParam = clamp(p.bulge ?? 0.24, 0.02, 0.95);

  const cacheKey = JSON.stringify([
    isolate ? 1 : 0,
    q,
    rp,
    mStage,
    spin1,
    spin2,
    node1,
    node2,
    tiltDeg,
    mEcc,
    mFric,
    ty1,
    ty2,
    arms1,
    arms2,
    bar1 ? 1 : 0,
    bar2 ? 1 : 0,
    bulgeParam,
  ]);
  return {
    isolate, q, rp, mStage, spin1, spin2, node1, node2, tiltDeg, mEcc,
    mFric, ty1, ty2, arms1, arms2, bar1, bar2, bulgeParam, cacheKey
  };
}
