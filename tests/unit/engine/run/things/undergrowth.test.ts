import { expect, it } from 'vitest';
import { recordedPlace } from '../../../../../src/makers/land/local-ground/kept';
import { worldFor } from '../../../../../src/engine/run/fields/near';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import type { JobSource, Jobs } from '../../../../../src/engine/run/jobs/queue';
import { Placer, placing, settingsOf, type NearGround } from '../../../../../src/engine/run/things/place';
import type { Vector3 } from '../../../../../src/core/math/vec';
import { WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';

it('asks for the plants at the feet before the trees of the next hill', () => {
  const { at, eye } = recordedPlace('l-rainforest'), R = 6.4e6, away = Math.hypot(...at);
  const land = { seed: 11, gravity: 9.8, oldestGyr: 3.85, place: { maker: 'l-rainforest' as const, at: at.map(x => x / away) as Vector3, heading: 0 } };
  const { lie, level } = worldFor(land, R).placed!;
  const ground = { body: 'b', frame: 'f', radiusM: R, gravity: 9.8, seed: 11, land, eyeM: lie.mid.map(x => x * (R + level + eye[2])), highM: level } as unknown as NearGround;
  const asked: { kind: string; layer: number; px: number }[] = [], on = WORLD_KINDS.filter(k => ['tree', 'herb'].includes(k.with ?? k.id));
  const jobs = { take: () => [], hopeless: () => false, begin() {}, retain() {}, ask: (_: JobSource, job: string, { kind, cell }: { kind: string; cell: { layer: number } }, px: number) => {
    if (job === 'cell') asked.push({ kind, layer: cell.layer, px });
  } } as unknown as Jobs;
  new Placer(new ItemIndex()).update(on, [ground], k => settingsOf(k, (k.with ?? k.id) === 'herb' ? { amount: 1 } : {}), () => jobs, placing(on), undefined, 370);
  asked.sort((a, b) => b.px - a.px);
  const near = asked.filter(a => a.kind === 'herb' && a.layer === 2).map(a => asked.indexOf(a));
  expect(Math.min(...near)).toBeLessThan(10);
  expect(near.filter(i => i < 100).length).toBeGreaterThan(20);
});
