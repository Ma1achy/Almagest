import { type Axis, type Limb, limbs, type Plan } from '../../../../life/fauna/plans/anatomy';
import { HOLDS, type Law } from '../../family';

interface HasPlan { readonly plan: Plan }
const bearing = (L: readonly Limb[]): Limb[] => L.filter(l => l.a.does === 'bear');
const footZ = (L: readonly Limb[]): number => Math.min(...L.flatMap(l => l.st.map(s => s.p[2])));
const NEAR_ENOUGH_M = 1e-6;

export const stands: Law<HasPlan> = {
  name: 'It stands where its design stands',
  judge(body, original) {
    const legs = bearing(limbs(body.plan)), root = body.plan.axes[0]!.root;
    if (!legs.length || !root) return HOLDS;
    const wanted = footZ(bearing(limbs(original.plan))) * body.plan.cell / original.plan.cell, high = footZ(legs) - wanted;
    if (Math.abs(high) < NEAR_ENOUGH_M) return HOLDS;
    const axes = body.plan.axes.map((a, i): Axis => i ? a : { ...a, root: [root[0], root[1], root[2] - high] });
    return { holds: false, why: 'Its body stands as high as its legs reach', mended: { ...body, plan: { ...body.plan, axes } } };
  },
};

function volumeOf(l: Limb): number {
  let sum = 0;
  for (let i = 1; i < l.st.length; i++) {
    const a = l.st[i - 1]!, b = l.st[i]!;
    sum += Math.PI * (a.w * a.d + b.w * b.d) / 2 * Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1], b.p[2] - a.p[2]);
  }
  return sum;
}
const sectionOf = (l: Limb): number => { const s = l.st[l.st.length >> 1]!; return Math.PI * s.w * s.d; };
const loadOn = (plan: Plan, L: readonly Limb[]): number => plan.density * L.filter(l => !l.a.thread).reduce((sum, l) => sum + volumeOf(l), 0) / bearing(L).reduce((sum, l) => sum + sectionOf(l), 0);
const ALLOWED = 1.05, SURE = 1.02;

export const legsCarry: Law<HasPlan> = {
  name: 'Its legs carry it',
  judge(body, original) {
    const L = limbs(body.plan);
    if (!bearing(L).length) return HOLDS;
    // source: Galileo, Two New Sciences (1638): weight grows with the volume, strength with the section of the leg
    const over = loadOn(body.plan, L) / loadOn(original.plan, limbs(original.plan));
    if (over <= ALLOWED) return HOLDS;
    const wider = Math.sqrt(over) * SURE, widen = (v: number) => v * wider;
    const axes = body.plan.axes.map((a): Axis => a.does === 'bear' ? { ...a, w: a.w.map(widen), ...a.d && { d: a.d.map(widen) } } : a);
    return { holds: false, why: 'Its legs are thicker, for its weight', mended: { ...body, plan: { ...body.plan, axes } } };
  },
};
