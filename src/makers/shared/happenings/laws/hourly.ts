import { seconds } from '../../../../universe/time/clock';
import { overlaps, type Happening, type HappeningLaw, type Span, type Told } from '../record';
import type { PlaceHours } from './place-hours';
import { hourNumber, hourStart } from './place-hours';

export interface Showing {
  readonly strength: number;
  readonly why: string;
  readonly label?: string;
}

export interface HourlyKind {
  readonly kind: string;
  readonly label: string;
  readonly unit: string;
  showing(place: PlaceHours, hour: number): Showing | undefined;
}

export const MOST_HOURS = 31 * 24;
const LONGEST_RUN_H = 72;

export function hourlyLaw(address: string, placeFor: (direction: NonNullable<Span['area']>['middle']) => PlaceHours, of: HourlyKind): HappeningLaw {
  return {
    kind: of.kind,
    everyS: 3600,
    between(span: Span): Told {
      if (!span.area) return { happenings: [], tooMany: [] };
      const hours = seconds(span.to - span.from) / 3600;
      if (hours > MOST_HOURS) return { happenings: [], tooMany: [{ kind: of.kind, about: hours, what: `hours of ${of.kind} to look through` }] };
      const place = placeFor(span.area.middle);
      const first = hourNumber(span.from), last = Math.max(first, hourNumber(span.to - 1n));
      const found: Happening[] = [];
      let hour = first;
      while (hour > first - LONGEST_RUN_H && of.showing(place, hour) && of.showing(place, hour - 1)) hour--;
      while (hour <= last) {
        if (!of.showing(place, hour)) { hour++; continue; }
        const from = hour;
        let best = of.showing(place, hour)!, peak = hour;
        while (hour - from < LONGEST_RUN_H && of.showing(place, hour + 1)) {
          hour++;
          const shown = of.showing(place, hour)!;
          if (shown.strength > best.strength) { best = shown; peak = hour; }
        }
        const one: Happening = {
          id: `${address}/${of.kind}/${span.area.middle.map(x => x.toFixed(4)).join(',')}/${from}`,
          kind: of.kind,
          label: best.label ?? of.label,
          start: hourStart(from),
          peak: hourStart(peak),
          end: hourStart(hour + 1),
          strength: best.strength,
          unit: of.unit,
          onGround: span.area.middle,
          why: best.why,
        };
        if (overlaps(one, span)) found.push(one);
        hour++;
      }
      return { happenings: found, tooMany: [] };
    },
  };
}
