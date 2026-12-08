/**
 * The tidal dwarfs of `orbitAuto` (ADR 0124): compute/merger-sprites.wgsl on the GPU against its CPU
 * twin. Both engines read the dwarf stars from the same ids (`dwarfIds`, the `dw0`–`dw15` of the
 * view uniform); this checks that the GPU kernel gives those stars a dwarf's marks as the CPU one
 * does. Per star it compares how many of its 12 slots hold a mark (a dwarf has more than a field
 * star), for the stars that are dwarfs and for all of them.
 *
 * Gates: every dwarf star has the CPU's slot count on the GPU, and at least 99% of all stars do.
 */
import { presetParams } from '../../src/core/presets';
import type { Params } from '../../src/core/params';
import { CpuMerger } from '../../src/fallback/merger';
import { MERGER_SLOTS, runMergerSprites } from '../../src/fallback/kernels/merger-sprites';
import { BuiltAssets, type AtlasName } from '../../src/marks/atlas';
import { VECTOR_ATLASES, type VectorLibrary } from '../../src/marks/vector';
import { Cls } from '../../src/model/classes';
import { NO_DWARF, dwarfIds, mergerFraming, mergerViewUniform } from '../../src/model/merger';
import { drawingsMeta } from '../../src/model/scene';
import { readBuffer } from '../../src/gpu/readback';
import { GpuMerger } from '../../src/render/merger';
import { adapterName, device, run } from './harness';

const CASES: [string, Params][] = [
  [
    'long tails s7, orbitAuto',
    presetParams('Merger: long tails', 7, { orbitAuto: 1, mergeAuto: 1, mTime: 0.7 }),
  ],
  [
    'the Mice s4242, orbitAuto',
    presetParams('Merger: the Mice', 4242, { orbitAuto: 1, mergeAuto: 1, mTime: 0.7 }),
  ],
];

run('merger tidal dwarfs (GPU = CPU twin)', async () => {
  const { adapter, device: dev } = await device();
  const assets = await BuiltAssets.load('/');
  const names: AtlasName[] = ['dots', 'knots', 'stars', 'cores', 'fgstars', 'pieces', 'strokes'];
  const [atlases, sheets] = await Promise.all([
    Promise.all(names.map((n) => assets.atlas(n))),
    Promise.all(VECTOR_ATLASES.map((n) => assets.vector(n))),
  ]);
  const lib = Object.fromEntries(VECTOR_ATLASES.map((n, i) => [n, sheets[i]])) as VectorLibrary;
  const by = (n: string) => {
    const a = atlases.find((x) => x.name === n);
    if (!a) throw new Error(`atlas ${n} missing`);
    return a;
  };
  const meta = drawingsMeta(
    {
      dots: by('dots'),
      knots: by('knots'),
      stars: by('stars'),
      cores: by('cores'),
      fgstars: by('fgstars'),
      strokes: by('strokes'),
    },
    lib.penlines,
    lib,
  );
  const lines = [`adapter: ${adapterName(adapter)}`];
  let pass = true;
  for (const [name, P] of CASES) {
    const cpuM = new CpuMerger(P, meta);
    const gpuM = GpuMerger.create(dev);
    await gpuM.build(P, meta);
    gpuM.view(1);
    await dev.queue.onSubmittedWorkDone();
    const D = cpuM.scene.desc;
    const N = D.total;
    // the GPU's marks per star
    const db = (gpuM as unknown as { debris: { classes: GPUBuffer } }).debris;
    const g = new Uint32Array(await readBuffer(dev, db.classes, N * MERGER_SLOTS * 4));
    // the CPU's, from its own stars at the same framing
    const fr = mergerFraming(cpuM.scene, 1, cpuM.frames);
    const mv = mergerViewUniform(cpuM.scene, fr, 1);
    const cur = cpuM.stars.blend(fr.sel);
    const c = runMergerSprites(mv, cur, cpuM.stars.ic, cpuM.scene.pool, cpuM.scene.dotBase);
    const slots = (cls: Uint32Array, i: number) => {
      let k = 0;
      for (let s = 0; s < MERGER_SLOTS; s++) if (cls[i * MERGER_SLOTS + s] !== Cls.none) k++;
      return k;
    };
    const ids = dwarfIds(cpuM.scene.desc, cpuM.scene.hot).filter((i) => i !== NO_DWARF);
    let dwarfBad = 0;
    for (const i of ids) if (slots(g, i) !== slots(c.classes, i)) dwarfBad++;
    let allBad = 0;
    for (let i = 0; i < N; i++) if (slots(g, i) !== slots(c.classes, i)) allBad++;
    const okAll = allBad <= 0.01 * N;
    lines.push(
      `${name}: ${String(N)} stars, ${String(ids.length)} dwarf seeds: ${String(dwarfBad)} differ in slot count; ${String(allBad)} of all stars differ (${((100 * allBad) / N).toFixed(2)}%)`,
    );
    if (dwarfBad > 0 || !okAll || ids.length === 0) pass = false;
    gpuM.destroy();
  }
  return { pass, lines };
});
