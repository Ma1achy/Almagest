import defaults from '../../presets/procedural/defaults.json';
import type { GalaxyStructureContext } from '../disc-pattern';

export const BAR_TIP_Y = defaults.bar_and_rings.bar_tip_y;
export const BAR_HOOK_U = defaults.bar_and_rings.bar_hook_u;
export const BAR_TIP_R = Math.hypot(1.0, BAR_TIP_Y);
export const BAR_TIP_PHASE = Math.atan(BAR_TIP_Y);

// source: Rosse ADR 0129
export function barHook(u: number): number {
  if (u <= BAR_HOOK_U) return 0;
  const t = (u - BAR_HOOK_U) / (1.0 - BAR_HOOK_U);
  return BAR_TIP_Y * t * t * t * t;
}

export function barHookDeriv(u: number): number {
  if (u <= BAR_HOOK_U) return 0;
  const t = (u - BAR_HOOK_U) / (1.0 - BAR_HOOK_U);
  return (4.0 * BAR_TIP_Y * t * t * t) / (1.0 - BAR_HOOK_U);
}

// source: Rosse ADR 0121
export function barWindingCpu(pRad: number, u: number, wBar = 1.0): number {
  const pClamped = Math.min(Math.max(pRad, 0.07), 1.05);
  const wb = Math.min(Math.max(wBar, 0.0), 1.0);
  const uc = Math.min(Math.max(u, 0.0), 0.5);
  const tail = Math.max(u - uc, 0.0) / Math.tan(pClamped);
  if (wb < 1e-4) {
    return uc / Math.tan(pClamped) + tail;
  }
  const p0 = (1.0 - 0.5 * wb) * pClamped;
  const b = wb * pClamped;
  return (Math.log(Math.sin(p0 + b * uc)) - Math.log(Math.sin(p0))) / b + tail;
}

export function barTipRadius(ctx: GalaxyStructureContext): number {
  const rBarFull = Math.max(ctx.params.barLen, 0.25) * BAR_TIP_R;
  return 0.28 + ctx.wBar * (rBarFull - 0.28);
}

export function barTipAngle(ctx: GalaxyStructureContext, armK: number): number {
  const m = Math.max(1, Math.min(ctx.armsEff, ctx.params.arms));
  const hookPhi = ctx.wBar * ctx.winding * BAR_TIP_PHASE;
  return ctx.barAngleRad + ctx.hand * (2.0 * Math.PI * (armK % m)) / m + hookPhi;
}
