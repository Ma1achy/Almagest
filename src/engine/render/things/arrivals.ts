import { ARRIVES_S } from '../../run/level/passing';

// source: OURS, a level that is here shows from its first picture on, in one pixel of 256
const FIRST_SHARE = 1 / 256;
interface Known { readonly whole: Set<number>; ripening?: { readonly level: number; readonly sinceS: number } }

export class Arrivals {
  private readonly forms = new Map<number, Known>();
  moving = false;

  begin(): void { this.moving = false; }

  ripe(form: number, here: readonly number[], nowS: number): number[] {
    let known = this.forms.get(form);
    if (!known) this.forms.set(form, known = { whole: new Set() });
    const { whole } = known;
    for (const level of whole) if (!here.includes(level)) whole.delete(level);
    if (!whole.size) { for (const level of here) whole.add(level); known.ripening = undefined; }
    if (known.ripening && !here.includes(known.ripening.level)) known.ripening = undefined;
    const next = here.find(level => !whole.has(level));
    if (!known.ripening && next !== undefined) known.ripening = { level: next, sinceS: nowS };
    const { ripening } = known, share = ripening ? Math.max(FIRST_SHARE, (nowS - ripening.sinceS) / ARRIVES_S) : 1;
    if (ripening && share >= 1) { whole.add(ripening.level); known.ripening = undefined; }
    this.moving ||= here.some(level => !whole.has(level));
    return here.map(level => whole.has(level) ? 1 : ripening?.level === level ? share : 0);
  }
}

// source: OURS, the error that is allowed goes by a factor of e in the time in which a level arrives, so a level passes over seven pictures at the least
export function easedErrorPx(shownPx: number | undefined, askedPx: number, elapsedS: number): number {
  if (shownPx === undefined) return askedPx;
  const step = Math.exp(Math.min(elapsedS, 0.1) / ARRIVES_S);
  // source: OURS, never more than twice finer than there is room for
  return askedPx > shownPx ? Math.max(askedPx / 2, Math.min(askedPx, shownPx * step)) : Math.max(askedPx, shownPx / step);
}
