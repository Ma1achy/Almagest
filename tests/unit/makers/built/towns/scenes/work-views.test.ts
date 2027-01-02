import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WORKS, recordOf, seaOf, type WorkId } from '../../../../../../src/makers/built/towns/scenes/index';
import { LAND, RADIUS_M, SHORE, WORK_VIEWS, type WorkView } from '../../../../../../src/session/worlds/works-stage';
import { world } from '../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { WORLDS, landOf } from '../../../../../../src/makers/land/planet-sites/living/record';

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
it.runIf(process.env.WORK_VIEWS)('writes', () => { writeFileSync(new URL('../../../../../../src/makers/built/towns/scenes/views.json', import.meta.url), `{\n${WORKS.map(id => { const v = said(id); return `${JSON.stringify(id)}:${JSON.stringify({ level: level(id, v), ...v })}`; }).join(',\n')}\n}\n`); });
it('says what the records say', async () => {
  await import('../../../../../../src/makers/land/local-ground/makers');
  for (const id of WORKS) { const { level: l, ...v } = WORK_VIEWS[id]!; expect(JSON.parse(JSON.stringify(said(id))), id).toEqual(v); expect(l, id).toBeTypeOf('number'); }
  for (const id of ['b-cottage', 'b-light'] as const) expect(level(id, said(id))).toBeCloseTo(WORK_VIEWS[id]!.level, 2);
});
