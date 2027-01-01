import { expect, it } from 'vitest';
import type { AnyKind } from '../../../../../src/engine/run/things/kind';
import { tree } from '../../../../../src/kinds/life/tree';
import { STANDS } from '../../../../../src/engine/simulate/life/tree/form';
import { redDeer, living, FORMS, type FormId } from '../../../../../src/kinds/life/red-deer';
import { laidBuilding, cottage } from '../../../../../src/kinds/built/masonry';
import { spaceShip, marsSpin } from '../../../../../src/kinds/built/space-ship';
import { spaceStation, stationNow } from '../../../../../src/kinds/built/space-station';
import { looseStones } from '../../../../../src/kinds/land/loose-stones';
import { herb } from '../../../../../src/kinds/life/herb';
import { PLANT } from '../../../../../src/makers/life/flora/herbs/records';
import { SPECIES } from '../../../../../src/makers/life/flora/species';
import { jobKey } from '../../../../../src/engine/run/jobs/queue';

const records: [AnyKind, object][] = [[laidBuilding, cottage(7)], [spaceShip, marsSpin()], [spaceStation, stationNow()], [looseStones, {}]];
for (const species of Object.keys(SPECIES)) STANDS.forEach((_, stand) => records.push([tree, { form: { species, stand, g: 10 } }]));
for (const id of Object.keys(FORMS) as FormId[]) for (const winter of [false, true]) records.push([redDeer, { form: living(id, winter, 9.81) }]);
for (const plant of Object.keys(PLANT)) records.push([herb, { plant }]);

it('can prepare all ordinary shapes through their real worker keys', () => {
  const keys = new Set<string>();
  for (const [kind, record] of records) for (const [name, job] of Object.entries(kind.jobs!)) {
    const key = jobKey(kind, name, job.of?.(record) ?? record);
    expect(keys.has(key)).toBe(false);
    keys.add(key);
  }
}, 1_800_000);

it('measures the recipe outputs of both craft, the stone library and flowering herbs', () => {
  for (const [kind, record] of [[spaceShip, marsSpin()], [spaceStation, stationNow()], [looseStones, {}], [herb, { plant: 'iris' }]] as const) {
    const job = Object.entries((kind as AnyKind).jobs!).find(([name]) => name !== 'strokes')![1];
    const m = job.run(job.of?.(record) ?? record);
    expect(m.error?.lengthM, kind.id).toBeGreaterThan(0);
    expect(Number.isFinite(m.error?.light), kind.id).toBe(true);
  }
});
