import type { Waters } from '../../../land/waters/gives';
import { steps, type Moment } from '../../../../universe/time/clock';
import { overlaps, type Happening, type HappeningLaw, type Span, type Told } from '../record';

const WATER_WINDOW = steps(6 * 3600);
const WATER_KINDS = ['storm-surge', 'river-flood', 'drought'] as const;
type WaterKind = typeof WATER_KINDS[number];

function waterLabel(kind: WaterKind): string {
  switch (kind) {
    case 'storm-surge': return 'Storm surge';
    case 'river-flood': return 'River flood';
    case 'drought': return 'Drought';
  }
}

export function waterHappenings(address: string, moment: Moment, waters: Waters): HappeningLaw[] {
  const probe = (span: Span): Happening | null => {
    if (!span.area) return null;
    const windowSpan = { start: moment - WATER_WINDOW / 2n, end: moment + WATER_WINDOW / 2n };
    if (!overlaps(windowSpan, span)) return null;
    const reading = waters.at({ direction: span.area.middle, cellM: Math.min(1000, Math.max(10, span.area.radiusM * 0.01)) });
    if (!reading.ok) return null;
    const { happening, why } = reading.value;
    if (happening.kind === 'calm' || happening.kind === 'high-tide') return null;
    return {
      id: `${address}/${happening.kind}/${span.area.middle.map(x => x.toFixed(4)).join(',')}/${moment}`,
      kind: happening.kind,
      label: waterLabel(happening.kind),
      start: windowSpan.start,
      peak: moment,
      end: windowSpan.end,
      strength: Math.abs(happening.excessLevelM),
      unit: 'm',
      onGround: span.area.middle,
      reachM: Math.min(span.area.radiusM, 1e5),
      why,
    };
  };

  return WATER_KINDS.map((kind): HappeningLaw => ({
    kind,
    everyS: 86400,
    between(span: Span): Told {
      const found = probe(span);
      return { happenings: found && found.kind === kind ? [found] : [], tooMany: [] };
    },
  }));
}
