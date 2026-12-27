import { CAUSES, type Cause, type Original, type Place, type Span } from '../form';

export interface Fit { readonly score: number; readonly why: readonly string[]; readonly unknown: readonly Cause[] }
const causes = Object.keys(CAUSES) as Cause[];
const said = (x: number): string => String(Number(x.toPrecision(3)));

export function within([least, bestFrom, bestTo, most]: Span, x: number): number {
  if (x >= bestFrom && x <= bestTo) return 1;
  if (x <= least || x >= most) return 0;
  return x < bestFrom ? (x - least) / (bestFrom - least) : (most - x) / (most - bestTo);
}

// source: Liebig's law of the minimum: what is scarcest decides, not the sum
export function fits(design: Pick<Original, 'causes' | 'imagined' | 'where'>, place: Place): Fit {
  if (design.imagined && !place.imagined.includes(design.imagined)) return { score: 0, why: [`imagined ${design.imagined} is off`], unknown: [] };
  const home = design.where ?? 'ground', here = place.where ?? 'ground';
  if (home !== here) return { score: 0, why: [`its place is ${home}, not ${here}`], unknown: [] };
  let score = 1;
  const why: string[] = [], unknown: Cause[] = [];
  for (const cause of causes) {
    const span = design.causes[cause], value = place.causes[cause];
    if (!span) continue;
    if (value === undefined) { unknown.push(cause); continue; }
    const share = within(span, value);
    if (share < 1) why.push(`${cause} ${said(value)} ${CAUSES[cause]}, wants ${said(span[1])} to ${said(span[2])}`);
    score = Math.min(score, share);
  }
  return { score, why, unknown };
}
