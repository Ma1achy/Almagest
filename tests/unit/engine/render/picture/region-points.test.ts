import { expect, it } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/engine/render/matter/surface/answers';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { packNebulaPoints } from '../../../../../src/engine/render/picture/galaxy';
import { RegionPoints } from '../../../../../src/engine/render/picture/region-points';
import { VolumeShelf } from '../../../../../src/engine/render/picture/volume-shelf';
import { NEBULA_POINT_FLOATS, type NebulaPoints } from '../../../../../src/engine/render/volume/nebulae/points';
import { withoutRows, withRows } from '../../../../../src/engine/render/volume/nebulae/sent';
import type { LuminousSpace } from '../../../../../src/engine/render/volume/scene/radiance';
import { valueOf } from '../../../names/value';

const channels = valueOf(channelsOf(visibleBands)), rows = Float32Array.from({ length: 500 * NEBULA_POINT_FLOATS }, (_, i) => 1 + i);
const points = (dark: readonly number[]): NebulaPoints => ({ key: 'galaxy|' + dark.join(), base: 'galaxy', dark, count: 500, rows, takenW: [1, 1, 1] });

it('changes the row of a nebula alone when it gets a form or loses it, to what a list packed anew holds', () => {
  const held = new RegionPoints(), first = held.of(points([]), channels, 2, 1);
  let turn = first.edits!.turn;
  for (const dark of [[3], [3, 40, 41], [41], []]) {
    const now = held.of(points(dark), channels, 2, 1);
    expect(now.id).toBe(first.id);
    expect(now.data).toEqual(packNebulaPoints(points(dark), channels, 2, 1).data);
    expect(now.edits!.turn).toBe(++turn);
    expect(now.edits!.runs.filter(run => run.turn === turn).length).toBeLessThan(3);
    expect(held.of(points(dark), channels, 2, 1).edits!.turn).toBe(turn);
  }
});

it('hands the rows of a galaxy to the page once', () => {
  const worker = new VolumeShelf(), page = new VolumeShelf(), frame = universeFrame();
  for (const [answer, dark] of [[], [7]].entries()) {
    const space: LuminousSpace = { frame, cell: [0, 0, 0], light: { address: 'galaxy', watts: [1, 1, 1], parts: [], regions: points(dark) } };
    worker.begin();
    const [sent] = withoutRows([space], worker), news = worker.take([]);
    expect(sent!.light!.regions.rows).toHaveLength(0);
    expect(news.blocks).toHaveLength(answer ? 0 : 1);
    page.apply(news);
    expect(withRows(sent!, page).light!.regions).toEqual(points(dark));
  }
});
