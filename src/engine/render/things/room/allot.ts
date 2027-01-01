import { DETAIL_STEP } from '../../../run/level/choose';

// source: OURS, some seventeen thousand pixels, so coarse that every form stands at its first level however near it is
const STEPS = 56;
export const allowedPx = (step: number, finestPx = 1): number => finestPx * DETAIL_STEP ** step;
// source: OURS, a form that is shown gives way only to one that mends this much more of the picture for each triangle, or an eye that walks would see forms come and go
const STAYS = 1.4;
// source: OURS, a few paces, and how much less wrong a form must be to be worth its place there
const FEET_M = 5, BETTER = 0.9;
// source: OURS, what stands so near is served before all else until it is off by no more than this
export const NEAR_M = 10, NEAR_PX = 2;

// source: OURS, what grows in crowds and stands coarser than this shows its single flat leaves: where the room is out it takes the soft form of this size, and only when all stand so do they all go coarser alike
export const SOFT_PX = 8;

interface Cost { readonly triangles: Float64Array; readonly wrongPx3: Float64Array }
export interface Allotted { readonly steps: ReadonlyMap<string, number>; readonly triangles: number }

export class Costs {
  readonly forms = new Map<string, Cost>();
  private readonly feet = new Map<string, { readonly px: number; readonly distM: number }>();
  constructor(private readonly finestPx: number) {}

  add(form: string, copies: number, errorPx: readonly number[], sizePx: number, trianglesAt: (level: number) => number, stands: (allowedPx: number) => boolean = () => true): void {
    let cost = this.forms.get(form);
    if (!cost) this.forms.set(form, cost = { triangles: new Float64Array(STEPS + 1), wrongPx3: new Float64Array(STEPS + 1) });
    for (let step = 0, level = -1, triangles = 0; step <= STEPS; step++) {
      const allowed = allowedPx(step, this.finestPx);
      if (!stands(allowed)) continue;
      const here = errorPx.findIndex(px => px <= allowed), next = here < 0 ? errorPx.length - 1 : here;
      if (next !== level) triangles = trianglesAt(level = next);
      cost.triangles[step]! += copies * triangles;
      // source: OURS, what is wrong is seen all over a thing, and far more where it is off by many pixels than by one: the square of the error as in least squares, by how large the thing stands in the picture
      cost.wrongPx3[step]! += copies * sizePx * Math.min(sizePx, errorPx[level]!) ** 2;
    }
  }

  // source: OURS, what stands within a few paces is never left at its first form for the sake of something far off, `whole` is false for a thing whose first form is not the first of its parts
  serve(form: string, distM: number, errorPx: readonly number[], whole = true): void {
    if (distM > NEAR_M) return;
    const at = errorPx.findIndex(Number.isFinite), had = this.feet.get(form), leaves = whole && distM <= FEET_M && errorPx[at + 1]! < BETTER * errorPx[at]! ? errorPx[at]! : Infinity;
    this.feet.set(form, { px: Math.min(leaves, NEAR_PX * (1 + 1e-9), had?.px ?? Infinity), distM: Math.min(distM, had?.distM ?? Infinity) });
  }

  // source: OURS, no plant may be off by more than this because others took the room
  soften(form: string): void { this.soft.add(form); }
  readonly soft = new Set<string>();
  stepFor(px: number): number { let step = STEPS; while (step > 0 && allowedPx(step, this.finestPx) > px) step--; return step; }

  get served(): readonly (readonly [form: string, step: number])[] {
    return [...this.feet].sort(([, a], [, b]) => a.distM - b.distM).map(([form, { px }]) => {
      let step = STEPS;
      while (step > 0 && allowedPx(step, this.finestPx) >= px) step--;
      return [form, step] as const;
    });
  }
}

export function allot(costs: Costs, most: number, shown: ReadonlyMap<string, number>): Allotted {
  const steps = new Map<string, number>();
  let triangles = 0;
  const free = ({ triangles: each }: Cost, at: number) => { while (at > 0 && each[at - 1]! <= each[at]!) at--; return at; };
  const { forms, served, soft } = costs, lay = (softest: number) => { triangles = 0; for (const [form, cost] of forms) { const step = free(cost, soft.has(form) ? softest : STEPS); steps.set(form, step); triangles += cost.triangles[step]!; } };
  let softest = costs.stepFor(SOFT_PX);
  for (lay(softest); triangles > most && softest < STEPS; lay(softest)) softest++;
  for (const [form, step] of served) {
    const cost = forms.get(form)!, at = steps.get(form)!;
    let to = step;
    while (to < at && triangles + cost.triangles[to]! - cost.triangles[at]! > most) to++;
    if (to >= at) continue;
    steps.set(form, to = free(cost, to));
    triangles += cost.triangles[to]! - cost.triangles[at]!;
  }
  for (;;) {
    let best = 0, chosen: { readonly form: string; readonly cost: Cost; readonly step: number } | undefined;
    for (const [form, cost] of forms) {
      const at = steps.get(form)!, had = shown.get(form) ?? STEPS;
      for (let step = at - 1; step >= 0; step--) {
        const more = cost.triangles[step]! - cost.triangles[at]!;
        if (triangles + more > most) continue;
        const gain = (cost.wrongPx3[at]! - cost.wrongPx3[step]!) * (step >= had ? STAYS : 1) / Math.max(more, 1e-9);
        if (gain > best) { best = gain; chosen = { form, cost, step }; }
      }
    }
    if (!chosen) break;
    const { form, cost, step } = chosen, before = cost.triangles[steps.get(form)!]!, to = free(cost, step);
    steps.set(form, to);
    triangles += cost.triangles[to]! - before;
  }
  // source: OURS, one step finer than what is shown is no gain that an eye tells, and by it a form would go to and fro while the eye walks
  const needed = new Map(served);
  for (const [form, at] of steps) {
    const had = shown.get(form), each = forms.get(form)!.triangles;
    if (had !== at + 1 || had > (needed.get(form) ?? STEPS) || each[had]! > each[at]!) continue;
    steps.set(form, had);
    triangles += each[had]! - each[at]!;
  }
  return { steps, triangles };
}
