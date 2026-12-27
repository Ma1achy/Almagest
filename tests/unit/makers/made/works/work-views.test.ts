/** What is kept of the old pictures of buildings and streets, beside their records: WORK_VIEWS=1 npx vitest run tests/unit/makers/made/works/work-views.test.ts writes src/makers/made/works/views.json. */
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WORKS, recordOf, seaOf, type WorkId } from '../../../../../src/makers/made/works/index';
import { LAND, RADIUS_M, SHORE, WORK_VIEWS, type WorkView } from '../../../../../src/makers/made/works/stage';
import { world } from '../../../../../src/kinds/planet/land/ground/relief';
import { WORLDS, landOf } from '../../../../../src/kinds/planet/living/record';

/** Of the old view where a record leaves it out (makers/made/living-places/build.ts). */
const USUAL = { size: [1600, 1000], sun: [215, 40], haze: 0.12 };
function said(id: WorkId): Omit<WorkView, 'level'> {
  const r = recordOf(id), { size, sun, haze, fog } = { ...USUAL, ...r.view } as typeof USUAL & { fog?: number[] };
  return { eye: r.at[2], to: [...r.to], fov: r.fov ?? 60, size: [...size], sun: [...sun], haze, ...fog && { fog: [...fog] }, warmth: 273.15 + r.ground.cause.T, shore: seaOf(id) !== undefined };
}
const levels = new Map<string, number>();
function level(id: WorkId, v: Omit<WorkView, 'level'>): number {
  const k = `${v.warmth}|${v.haze}|${v.shore}`, had = levels.get(k); if (had !== undefined) return had;
  const l = world({ ...landOf({ ...WORLDS.wet, warmth: v.warmth, haze: v.haze, clouds: 'off' })!, close: true, place: { maker: id, at: v.shore ? SHORE : LAND, heading: 0 } }, RADIUS_M).placed!.level;
  levels.set(k, Math.round(l * 1000) / 1000); return levels.get(k)!;
}
it.runIf(process.env.WORK_VIEWS)('writes', () => { writeFileSync(new URL('../../../../../src/makers/made/works/views.json', import.meta.url), `{\n${WORKS.map(id => { const v = said(id); return `${JSON.stringify(id)}:${JSON.stringify({ level: level(id, v), ...v })}`; }).join(',\n')}\n}\n`); }, 600_000);
it('says what the records say', () => {
  for (const id of WORKS) { const { level: l, ...v } = WORK_VIEWS[id]!; expect(JSON.parse(JSON.stringify(said(id))), id).toEqual(v); expect(l, id).toBeTypeOf('number'); }
  for (const id of ['b-cottage', 'b-light'] as const) expect(level(id, said(id))).toBeCloseTo(WORK_VIEWS[id]!.level, 2);
}, 60_000);
