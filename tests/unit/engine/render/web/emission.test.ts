import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { emptyWebSelection } from '../../../../../src/engine/render/level/web';
import { makeWebBands } from '../../../../../src/engine/render/web/band-work';
import { WebEmission } from '../../../../../src/engine/render/web/emission';
import { WebSea } from '../../../../../src/engine/render/web/sea';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { stoodFor } from '../../../../../src/universe/web/stands';
import { valueOf } from '../../../names/value';

it('sends only changes in selected web light and keeps the band table across a rebase', () => {
  const tree = new WebTree(), sea = new WebSea(1, tree.unitMpc);
  sea.put({ level: 10, cell: [0, 0, 0] });
  const tile = [...sea.shown][0]!, selected = emptyWebSelection();
  selected.seaCells = [{ tile, octants: [0] }];
  const space = { frame: universeFrame(), cell: tree.originCell };
  const emission = new WebEmission(), out = new FlatScene(), page = new FlatScene();
  const samples = vi.spyOn(sea, 'standSamples');
  const choose = () => valueOf(emission.choose(out, { tree, sea, space }, selected, visibleBands));
  const update = choose()!;
  expect(update.count).toBeGreaterThan(0);
  expect(update.bands?.rows.byteLength).toBeGreaterThan(0);
  page.apply({ spaces: [...out.spaces], edits: [], webLight: update });
  expect(choose()).toBeUndefined();
  expect(samples).toHaveBeenCalledTimes(1);
  const before = [...page.webLight!.data.subarray(0, 4)], bands = page.webLight!.bands;
  const nextCell: [number, number, number] = [1, 2, 3];
  tree.rebase(nextCell);
  sea.rebase(nextCell);
  space.cell = tree.originCell;
  out.clear();
  const moved = choose()!;
  expect(moved.bands).toBeUndefined();
  page.apply({ spaces: [...out.spaces], edits: [], webLight: moved });
  expect(page.webLight!.bands).toBe(bands);
  for (const [axis, mpc] of nextCell.entries()) {
    expect(Math.abs(page.webLight!.data[axis]! - before[axis]! + mpc / tree.unitMpc)).toBeLessThan(1);
  }
  expect(page.webLight!.data[3]).toBe(before[3]);
  expect(choose()).toBeUndefined();

  const population = Array.from({ length: tile.level + 1 }, (_, level) => stoodFor(level));
  population[tile.level] = { ...population[tile.level]!, lightSun: population[tile.level]!.lightSun * 2 };
  sea.usePopulation(population);
  const census = choose()!;
  expect(census.bands).toBeUndefined();
  expect(census.runs?.[0]?.first).toBe(0);
  expect(census.rows?.[4]).toBe(2 * page.webLight!.data[4]!);
  page.apply({ spaces: [...out.spaces], edits: [], webLight: census });

  const redshifted = { ...visibleBands, z: 0.1 };
  const onlyBands = valueOf(emission.choose(out, { tree, sea, space }, selected, redshifted))!;
  expect(onlyBands.rows).toBeUndefined();
  expect(onlyBands.bands?.rows[0]).not.toBe(bands.rows[0]);
  const priorRows = page.webLight!.data;
  page.apply({ spaces: [...out.spaces], edits: [], webLight: onlyBands });
  expect(page.webLight!.data).toBe(priorRows);
});

it('makes the points of many new stands over several pictures, and then gives the same light as all at once', async () => {
  const tree = new WebTree(), sea = new WebSea(1, tree.unitMpc), space = { frame: universeFrame(), cell: tree.originCell };
  for (let x = 0; x < 4; x++) sea.put({ level: 10, cell: [x, 0, 0] });
  const selected = emptyWebSelection();
  selected.seaCells = [...sea.shown].map(tile => ({ tile, octants: [0, 1, 2, 3, 4, 5, 6, 7] }));
  const choose = (emission: WebEmission) => valueOf(emission.choose(new FlatScene(), { tree, sea, space }, selected, visibleBands));
  const whole = choose(new WebEmission())!, wake = vi.fn();
  const emission = new WebEmission({ jobs: { request: (_source: unknown, _name: unknown, ask: Parameters<typeof makeWebBands>[0]) => Promise.resolve(makeWebBands(ask)) } as never, wake });
  expect(choose(emission)).toBeUndefined();
  expect(emission.late).toBe('web spectra');
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  const own = sea.standSamples.bind(sea), made: number[] = [];
  let here = 0;
  // source: OURS, a stand of ten milliseconds is more than a picture gives, so each picture makes one
  vi.spyOn(sea, 'standSamples').mockImplementation(function* (tile, octant) { here++; for (const from = performance.now(); performance.now() - from < 10;); yield* own(tile, octant); });
  let light: ReturnType<typeof choose>;
  for (let picture = 0; picture < 100 && !light; picture++) { here = 0; light = choose(emission); made.push(here); if (!light) expect(emission.late).toBe('points of the web'); }
  expect(made.length).toBeGreaterThan(16);
  expect(Math.max(...made)).toBeLessThanOrEqual(1);
  expect(made.reduce((sum, n) => sum + n, 0)).toBe(32);
  expect(emission.late).toBeUndefined();
  expect(light!.rows).toEqual(whole.rows);
  expect(light!.generalCandidates).toBe(whole.generalCandidates);
});
