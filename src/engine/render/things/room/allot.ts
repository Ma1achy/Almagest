import { DETAIL_STEP } from '../../../run/level/choose';

// source: OURS, some seventeen thousand pixels, so coarse that every form stands at its first level however near it is
const STEPS = 56;
export const allowedPx = (step: number, finestPx = 1): number => finestPx * DETAIL_STEP ** step;
// source: OURS, a form that is shown gives way only to one that mends this much more of the picture for each triangle, or an eye that walks would see forms come and go
const STAYS = 1.4;
// source: OURS, a few paces, and how much less wrong a form must be to be worth its place there
const FEET_M = 5, BETTER = 0.9;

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

  // source: OURS, what stands within a few paces is never left at its first form for the sake of something far off
  serve(form: string, distM: number, errorPx: readonly number[]): void {
    const at = errorPx.findIndex(Number.isFinite), had = this.feet.get(form);
    if (distM > FEET_M || !(errorPx[at + 1]! < BETTER * errorPx[at]!)) return;
    this.feet.set(form, { px: Math.min(errorPx[at]!, had?.px ?? Infinity), distM: Math.min(distM, had?.distM ?? Infinity) });
  }

  get served(): readonly (readonly [form: string, step: number])[] {
    return [...this.feet].sort(([, a], [, b]) => a.distM - b.distM).map(([form, { px }]) => {
      let step = STEPS;
      while (step > 0 && allowedPx(step, this.finestPx) >= px) step--;
      return [form, step] as const;
    });
  }
}

export function allot({ forms, served }: Costs, most: number, shown: ReadonlyMap<string, number>): Allotted {
  const steps = new Map<string, number>();
  let triangles = 0;
  const free = ({ triangles: each }: Cost, at: number) => { while (at > 0 && each[at - 1]! <= each[at]!) at--; return at; };
  for (const [form, cost] of forms) {
    const step = free(cost, STEPS);
    steps.set(form, step);
    triangles += cost.triangles[step]!;
  }
  for (const [form, step] of served) {
    const cost = forms.get(form)!, at = steps.get(form)!, to = free(cost, step), more = cost.triangles[to]! - cost.triangles[at]!;
    if (to >= at || triangles + more > most) continue;
    steps.set(form, to);
    triangles += more;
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
    if (!chosen) return { steps, triangles };
    const { form, cost, step } = chosen, before = cost.triangles[steps.get(form)!]!, to = free(cost, step);
    steps.set(form, to);
    triangles += cost.triangles[to]! - before;
  }
}
