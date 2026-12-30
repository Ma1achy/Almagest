import { expect, it } from 'vitest';
import { SolidGather } from '../../../../../src/engine/render/things/gather';
import { SolidScene, SolidSender } from '../../../../../src/engine/render/things/scene';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { ItemIndex } from '../../../../../src/engine/run/things/items';
import { inFrame } from '../../../../../src/core/physics/frames/stand';
import { INSTANCE_BIT, INSTANCE_WORDS } from '../../../../../src/engine/render/crowds/types';
import { scenes } from '../../../../../src/kinds/life/tree/scenes';
import { sourceOfKind, WORLD_KINDS } from '../../../../../src/kinds/shared/registry/world';

it('gives each leaf bunch of an oak its own sphere on the crown', () => {
  const tree = WORLD_KINDS.find(kind => kind.id === 'tree')!, index = new ItemIndex(), item = scenes[0]!.items[0]!;
  index.put({ frame: 'site', level: 0, at: [0, 0, 0] }, tree, [item]);
  const jobs = new Jobs({ size: 1, run: () => new Promise(() => undefined), stop() {} });
  const gather = new SolidGather(jobs, sourceOfKind), sender = new SolidSender(), scene = new SolidScene();
  const now = { time: 0n, in: () => ({ eye: [0, -20, 9] as [number, number, number], axes: [[1, 0, 0], [0, 0, -1], [0, -1, 0]] as [number, number, number][], metres: 1 }) };
  gather.show(sender, { entries: index.all(), now, ahead: [], camera: { width: 480, height: 320 }, focalPx: 440, bands: visibleBands, errorPx: 0.2 });
  scene.apply(sender.take()!);
  const [solid] = scene.items.values(), { placed } = solid!, groups = item.groups!;
  expect(placed.length / INSTANCE_WORDS).toBe(groups.length);
  groups.forEach((group, i) => {
    const at = i * INSTANCE_WORDS;
    const want = inFrame(item.place.turn, [...group.at]);
    for (let k = 0; k < 3; k++) expect(placed[at + 24 + k]).toBeCloseTo(want[k]!, 3);
    expect(new Uint32Array(placed.buffer)[at + 19]! & INSTANCE_BIT.mirrored).toBe(INSTANCE_BIT.mirrored);
    expect(placed[at + 3]).toBeCloseTo(group.reachM, 3);
  });
});
