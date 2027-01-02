import type { Vector3 } from '../../../../core/physics/light/sunlight';
import type { MindNow, Minds } from '../../../life/minds/gives';
import { steps, type Moment } from '../../../../universe/time/clock';
import { overlaps, type Happening, type HappeningLaw, type Span, type Told } from '../record';

const MIGRATION_WINDOW = steps(12 * 3600);
const MIGRATING = /\b(migrat|travel|trek|move|herd|flock|roam|journey)\w*/i;

function meanDirection(list: readonly MindNow[]): Vector3 {
  let x = 0, y = 0, z = 0;
  for (const item of list) {
    x += item.atM[0];
    y += item.atM[1];
    z += item.atM[2];
  }
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

export function mindMigrations(address: string, moment: Moment, minds: Minds): HappeningLaw {
  return {
    kind: 'migration',
    everyS: 30 * 86400,
    between(span: Span): Told {
      if (!span.area) return { happenings: [], tooMany: [] };
      const windowSpan = { start: moment - MIGRATION_WINDOW / 2n, end: moment + MIGRATION_WINDOW / 2n };
      if (!overlaps(windowSpan, span)) return { happenings: [], tooMany: [] };
      const nearby = minds.near({ direction: span.area.middle, cellM: 100 }, span.area.radiusM, 64);
      if (!nearby.ok) return { happenings: [], tooMany: [] };
      const moving = nearby.value.filter(m => MIGRATING.test(m.doing) || MIGRATING.test(m.why));
      if (!moving.length) return { happenings: [], tooMany: [] };

      const bySpecies = new Map<string, MindNow[]>();
      for (const item of moving) {
        const list = bySpecies.get(item.species) ?? [];
        list.push(item);
        bySpecies.set(item.species, list);
      }

      const happenings: Happening[] = [];
      for (const [species, members] of bySpecies) {
        happenings.push({
          id: `${address}/migration/${species}/${moment}`,
          kind: 'migration',
          label: `${species} migration`,
          start: windowSpan.start,
          peak: moment,
          end: windowSpan.end,
          strength: members.length,
          unit: 'individuals',
          onGround: meanDirection(members),
          reachM: span.area.radiusM,
          why: members[0]!.why,
        });
      }
      return { happenings, tooMany: [] };
    },
  };
}
