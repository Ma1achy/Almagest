import { present } from '../../../names/present';
import { expect, it } from 'vitest';
import { fieldsWith, groundOfCell, worldFor } from '../../../../../src/engine/run/fields/near';
import { cellsRound, placeContext, settingsOf } from '../../../../../src/engine/run/things/place';
import { LIVING_ALONE, livingPlace, livingSky } from '../../../../../src/makers/life/flora/sites/all';
import { FOG_M, MIST_M, mistOfPlace, standingMist } from '../../../../../src/kinds/land/standing-mist/world';
import { WORKS } from '../../../../../src/makers/built/towns/scenes/index';
import { workNamed, workStage } from '../../../../../src/session/worlds/works-stage';
import { livingSphere } from '../../../../../src/engine/simulate/worlds/scene';
import type { Land } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import { NAMED, namedPlace } from '../../../../../src/ui/search/by-name';

const scene = (id: string) => present(namedPlace(id)!.make(0n as Named['time']));
type Named = { time: Parameters<NonNullable<ReturnType<typeof namedPlace>>['make']>[0] };
it('takes loss and the share thrown ahead from the record, and none where it has none', () => {
  let some = 0;
  for (const m of LIVING_ALONE) {
    const { mist, mistg } = livingSky(m), q = mistOfPlace(m), want = typeof mist === 'number' ? mist : mist ? mist.reduce((a, b) => a + b, 0) / mist.length : 0;
    if (livingSky(m).fog) { expect(q!.low, m).toBeDefined(); continue; }
    if (!want) { expect(q, m).toBeNull(); continue; }
    some++; expect(q!.loss, m).toBeCloseTo(want, 9); expect(q!.ahead, m).toBe(mistg ?? 0.72); expect(standingMist.mist!(q!)).toEqual([{ is: 'even', at: [0, 0, 0], half: [MIST_M, MIST_M, MIST_M], loss: q!.loss, g: q!.ahead }]);
  }
  expect(some).toBeGreaterThan(20); expect(mistOfPlace('mangrove')!.loss).toBe(0.0012); expect(mistOfPlace('autumn wood')).toBeNull();
});
it('is there only in the scenes of places that have it', () => {
  for (const id of ['place-mangrove', 'place-p-oakwood']) expect(standingMist.wanted!(scene(id)), id).toEqual({});
  for (const id of ['place-autumn-wood', 'place-l-meadow', 'ground-valley', 'ground-beech-wood']) expect(standingMist.wanted!(scene(id)), id).toBeNull();
  expect(NAMED.length).toBeGreaterThan(200);
});
it('is placed once, at the eye of the old picture', () => {
  const R = 6.2e6, land: Land = { seed: 4, gravity: 9.8, oldestGyr: 3.85, place: { maker: 'mangrove', at: [0, 0.31, 0.27], heading: 0.4 } }, { lie, level: zero } = worldFor(land, R).placed!, eye = livingPlace('mangrove').view.eye;
  const stand = R + zero + eye[2], ground = { body: 'b', frame: 'f', radiusM: R, gravity: 9.8, seed: 4, land, eyeM: lie.mid.map(x => x * stand) as [number, number, number] };
  const all = cellsRound(ground, standingMist.place!.layers[0]!.cellM, 1200).flatMap(c => { const cell = { ...c, layer: 0 }; return [...standingMist.place!.items(placeContext(standingMist, cell, ground, fieldsWith([standingMist], groundOfCell(land, R, cell)), settingsOf(standingMist)), cell)]; });
  expect(all).toHaveLength(1); all[0]!.place.offset.forEach((x, i) => expect(Math.abs(x - lie.mid[i]! * stand)).toBeLessThan(0.01)); expect(all[0]!.data).toMatchObject({ loss: 0.0012, ahead: 0.72 });
});
it('has the low fog of the seven places whose records have one, at its level', () => {
  const all = LIVING_ALONE.filter(m => mistOfPlace(m)?.low); expect([...all].sort()).toEqual(['bog', 'l-bog', 'l-canopy', 'l-day-dawn', 'l-sky-after', 'l-sky-fog', 'l-sky-rain']);
  for (const m of all) { const { sky: { fog }, view } = livingPlace(m), { low } = mistOfPlace(m)!; expect(low!.loss, m).toBe(fog![0]); expect(low!.upTo + view.eye[2], m).toBeCloseTo(fog![1]!, 4); expect(low!.falls, m).toBe(fog![2]); }
  const [f] = standingMist.mist!(mistOfPlace('bog')!); expect(f).toMatchObject({ is: 'low', half: [FOG_M, FOG_M, 12], loss: 0.004, falls: 1 }); expect(standingMist.mist!(mistOfPlace('l-day-dawn')!)).toHaveLength(2);
});
it('lies about the church, the castle, the mill and one street of the built places, and in one of the old ages; and asks nothing of the others', () => {
  const workScene = (id: string) => workStage(workNamed(id)!, livingSphere);
  for (const [id, loss] of [['work b-church', 0.004], ['work b-castle', 0.0022], ['work b-mill', 0.01], ['work a-risen', 0.002]] as const) { const s = workScene(id); expect(standingMist.wanted!(s), id).toEqual({}); expect(mistOfPlace(id.slice(5))!.low!.loss, id).toBe(loss); }
  for (const w of WORKS) expect(() => standingMist.wanted!(workScene(`work ${w}`)), w).not.toThrow(); expect(standingMist.wanted!(workScene('work b-cottage'))).toBeNull();
  expect(standingMist.wanted!(scene('age-jehol-lake'))).toEqual({}); expect(standingMist.wanted!(scene('age-hell-creek'))).toBeNull();
});
