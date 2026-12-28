import type { Limb } from '../../../life/fauna/plans/anatomy';
import type { Coat } from '../../../life/fauna/plans/cover';
import { linear, onto } from './svg';

const GREY = [0.3, 0.3, 0.3];
export function creatureSketch(limbs: readonly Limb[], coat: Coat | undefined): string {
  const seen = limbs.filter(l => !l.a.hidden), all = seen.flatMap(l => l.st);
  const to = onto([Math.min(...all.map(s => s.p[0] - s.w)), Math.min(...all.map(s => s.p[2] - s.d)), Math.max(...all.map(s => s.p[0] + s.w)), Math.max(...all.map(s => s.p[2] + s.d))]);
  return seen.map(l => {
    const top = l.st.map(s => `${to.x(s.p[0])},${to.y(s.p[2] + s.d)}`), under = l.st.map(s => `${to.x(s.p[0])},${to.y(s.p[2] - s.d)}`).reverse();
    const colour = linear(coat?.[l.a.hide ?? 'body']?.back ?? GREY);
    return `<polygon points="${[...top, ...under].join(' ')}" fill="${colour}" stroke="${colour}" stroke-width=".8"/>`;
  }).join('');
}
