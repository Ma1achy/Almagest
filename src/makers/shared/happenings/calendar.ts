import { failed, succeeded, type Result } from '../../../core/result';
import { steps, type Moment } from '../../../universe/time/clock';
import type { Area, Happening, HappeningLaw, Span, Told } from './record';

export interface PeoplesHappenings { prevented(id: string): boolean; made(span: Span): readonly Happening[] }
export const NOBODY: PeoplesHappenings = { prevented: () => false, made: () => [] };

export type CalendarFault =
  | { readonly kind: 'ends before it begins'; readonly from: Moment; readonly to: Moment }
  | { readonly kind: 'nobody makes these'; readonly named: string }
  | { readonly kind: 'none found'; readonly named: string; readonly until: Moment };
export interface Wanted { readonly kind?: string; readonly area?: Area; readonly least?: number }

const inOrder = (a: Happening, b: Happening) => a.start < b.start ? -1 : a.start > b.start ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
const WIDER = 2n, LOOKS = 48, REFUSALS = 3, FIRST_SHARE = 1 / 4, CLOCK_ENDS = 1n << 95n;
const fits = (h: Happening, { kind, least = -Infinity }: Wanted) => (!kind || h.kind === kind) && h.strength >= least;

export class HappeningCalendar {
  constructor(private readonly laws: readonly HappeningLaw[], private readonly people: PeoplesHappenings = NOBODY) {}
  get kinds(): readonly string[] { return this.laws.map(l => l.kind); }

  between(span: Span, wanted: Wanted = {}): Result<Told, CalendarFault> {
    if (span.to < span.from) return failed({ kind: 'ends before it begins', from: span.from, to: span.to });
    const laws = this.lawsFor(wanted.kind);
    if (!laws.length) return failed({ kind: 'nobody makes these', named: wanted.kind ?? 'any' });
    const asked = { ...span, ...wanted.area && { area: wanted.area }, ...wanted.kind && wanted.least !== undefined && { least: wanted.least } }, told = laws.map(l => l.between(asked));
    const stands = ({ id, parent }: Happening) => !this.people.prevented(id) && !(parent && this.people.prevented(parent));
    const happenings = [...told.flatMap(t => t.happenings).filter(stands), ...this.people.made(asked)].filter(h => fits(h, wanted)).sort(inOrder);
    return succeeded({ happenings, tooMany: told.flatMap(t => t.tooMany) });
  }
  next(after: Moment, wanted: Wanted = {}): Result<Happening, CalendarFault> { return this.nearest(after, wanted, true); }
  last(before: Moment, wanted: Wanted = {}): Result<Happening, CalendarFault> { return this.nearest(before, wanted, false); }

  private lawsFor(kind?: string) { return kind ? this.laws.filter(l => l.kind === kind || kind === 'aftershock' && l.kind === 'quake') : this.laws; }
  private nearest(t: Moment, wanted: Wanted, onwards: boolean): Result<Happening, CalendarFault> {
    const laws = this.lawsFor(wanted.kind), everyS = Math.min(Infinity, ...laws.map(l => l.everyS)), named = wanted.kind ?? 'any';
    if (everyS === Infinity) return failed({ kind: 'nobody makes these', named });
    let near = t, wide = steps(Math.min(everyS, 2 ** 50) * FIRST_SHARE) + 1n, refusals = 0;
    for (let look = 0; look < LOOKS; look++) {
      const far = onwards ? near + wide : near - wide;
      if (far >= CLOCK_ENDS || far < -CLOCK_ENDS) break;
      const told = this.between(onwards ? { from: near, to: far } : { from: far, to: near }, wanted);
      if (!told.ok) return told;
      const found = told.value.happenings.filter(h => onwards ? h.start > t && h.start >= near : h.start < t && h.start >= far);
      if (found.length) return succeeded(onwards ? found[0]! : found.at(-1)!);
      if (told.value.tooMany.length) { if (++refusals > REFUSALS) break; wide = wide / (WIDER * WIDER) + 1n; continue; }
      near = far; wide *= WIDER;
    }
    return failed({ kind: 'none found', named, until: near });
  }
}
