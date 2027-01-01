import type { Seconds, UnitInterval } from '../../../core/units';
import { passes, type Passing } from '../../run/level/passing';

// source: OURS, a level that is here shows from its first picture on, in one pixel of 256
const FIRST_SHARE = 1 / 256;
interface Known { readonly whole: Set<number>; ripening?: { readonly made: string; share: UnitInterval; atS?: Seconds } }
export interface Here { readonly level: number; readonly needs: readonly string[] }

export class Arrivals {
  private readonly forms = new Map<number, Known>();

  ripe(form: number, all: readonly Here[], passing: Passing | undefined): number[] {
    let known = this.forms.get(form);
    if (!known) this.forms.set(form, known = { whole: new Set() });
    const { whole } = known, here = all.map(({ level, needs }) => ({ level, made: needs.join() })), next = () => {
      const one = here.find(({ level }) => !whole.has(level));
      return one && { made: one.made, share: 0, atS: passing?.nowS };
    };
    for (const level of whole) if (!here.some(one => one.level === level)) whole.delete(level);
    if (!whole.size) { for (const { level } of here) whole.add(level); known.ripening = undefined; }
    // source: OURS, what one job has made comes in as one
    for (const { level, made } of here) if (made !== known.ripening?.made && here.some(one => one.made === made && whole.has(one.level))) whole.add(level);
    if (!here.some(({ level, made }) => made === known.ripening?.made && !whole.has(level))) known.ripening = undefined;
    for (known.ripening ??= next(); known.ripening; known.ripening = next()) {
      const { ripening } = known;
      ripening.share = passes(passing, ripening.share, 1, ripening.atS);
      ripening.atS = passing?.nowS;
      if (ripening.share < 1) break;
      for (const { level, made } of here) if (made === ripening.made) whole.add(level);
    }
    const { ripening } = known;
    return here.map(({ level, made }) => whole.has(level) ? 1 : ripening?.made === made ? Math.max(FIRST_SHARE, ripening.share) : 0);
  }
}
