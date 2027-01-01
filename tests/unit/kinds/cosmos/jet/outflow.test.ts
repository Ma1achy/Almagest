import { expect, it } from 'vitest';
import { rooted } from '../../../../../src/makers/cosmos/jets/pulses';
import { loadStoredFlow, loadYoungStarFlow, sampleStoredFlow, type StoredFlowName } from '../../../../../src/makers/cosmos/jets/stored-flow';
import { flowBricks } from '../../../../../src/kinds/cosmos/jet/outflow/bricks';
import { outflowHost, outflowPart, type FlowSpace } from '../../../../../src/kinds/cosmos/jet/outflow/part';
import { driftAt, flowRows } from '../../../../../src/kinds/cosmos/jet/outflow/rows';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { LightScene } from '../../../../../src/engine/render/picture/contract';
import { defaultViewRows } from '../../../../../src/engine/render/picture/pack';
import type { Outflow } from '../../../../../src/engine/simulate/worlds/scene';
import { steps } from '../../../../../src/universe/time/clock';
import { drawSplit } from '../../../engine/render/picture/split';
import { able } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

it('keeps every cell of the stored flow in its bricks, and its light whole', { timeout: 60_000 }, async () => {
  const piece = await loadYoungStarFlow();
  if (!piece.ok) throw new Error('The stored flow is not here');
  const { header, levels } = piece.value, { data, tables, bricks } = flowBricks(piece.value), words = new Uint32Array(data.buffer);
  const codeAt = (level: number, x: number, y: number, z: number) => {
    const [bx, by] = levels[level]!.dims.map(n => Math.ceil(n / 8)) as [number, number], word = words[tables[level]! + ((z >> 3) * by + (y >> 3)) * bx + (x >> 3)]!;
    return word & 0x80000000 ? words[bricks + 729 * (word & 0x7fffffff) + ((z & 7) * 9 + (y & 7)) * 9 + (x & 7)]! : 0;
  };
  for (const [level, { dims: [nx, ny, nz], texels }] of levels.entries()) {
    const all = new Uint32Array(texels.buffer);
    let wrong = 0;
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) wrong += Number(codeAt(level, x, y, z) !== all[i]);
    expect(wrong, 'level ' + level).toBe(0);
  }
  // source: cloud/live-jets live-jets/bake.py `total`, the light is measured as it is read, between the cells too
  const sums = [0, 0, 0], [nx, ny, nz] = levels[3]!.dims;
  for (let z = .25; z < nz; z += .5) for (let y = .25; y < ny; y += .5) for (let x = .25; x < nx; x += .5) {
    const seen = sampleStoredFlow(piece.value, 8 * x, 8 * y, 8 * z, 3);
    for (let c = 0; c < 3; c++) sums[c]! += 64 * seen[c]!;
  }
  header.lines.forEach((share, c) => { expect(sums[c]! / share).toBeCloseTo(1, 1); });
});

it('tells how far the next filled brick is', async () => {
  const piece = await loadYoungStarFlow();
  if (!piece.ok) throw new Error('The stored flow is not here');
  const { data, tables } = flowBricks(piece.value), words = new Uint32Array(data.buffer), [bx, by, bz] = [96, 16, 16];
  const word = (x: number, y: number, z: number) => words[tables[0]! + (z * by + y) * bx + x]!;
  for (let at = 0; at < bx * by * bz; at += 97) {
    const [x, y, z] = [at % bx, Math.floor(at / bx) % by, Math.floor(at / (bx * by))], clear = word(x, y, z);
    if (clear & 0x80000000) continue;
    let nearest = 255;
    for (let k = 0; k < bz; k++) for (let j = 0; j < by; j++) for (let i = 0; i < bx; i++) if (word(i, j, k) & 0x80000000) nearest = Math.min(nearest, Math.max(Math.abs(i - x), Math.abs(j - y), Math.abs(k - z)));
    expect(clear).toBe(nearest);
  }
});

const flow: Outflow = { piece: 'young-star', spectrum: 'shock', seed: 1, axis: [1, 0, 0], lengthUnit: 768, unitM: 1e12, lineLuminosityW: 1e25, dustScale: 1, veiledTauV: 0, starLuminosityW: 1e26, starTemperatureK: 4000, speedMs: 3e5 };

it('takes a flow outward at its own speed, and never lets what starts anew be seen', () => {
  const lastsS = .1 * 384 * 1e12 / 3e5, at = (share: number) => driftAt(flow, steps(share * lastsS));
  for (const from of [.05, .3, .55, .8]) {
    const [a, b, weight] = at(from), [a2, b2] = at(from + .1);
    if (from + .1 < 1) expect((a2 - a) * 768 * 1e12 / (.1 * lastsS) / 3e5).toBeCloseTo(1, 6);
    if (from > .5) expect(b2 - b).toBeCloseTo(a2 - a, 9);
    expect(weight).toBeCloseTo(1 - Math.abs(2 * from - 1), 9);
  }
  expect(at(.999)[2]).toBeLessThan(.003);
  expect(at(.499)[2]).toBeGreaterThan(.997);
  expect(driftAt({ ...flow, speedMs: undefined }, steps(1e9))).toEqual([0, 0, 1]);
});

it('passes from its solved root into the long flow with no step in light, width or speed', { timeout: 60_000 }, async () => {
  const AU_M = 1.495978707e11, BIN_AU = 60, long = { ...flow, unitM: AU_M, lengthUnit: 45456, lineLuminosityW: 1 }, whole = rooted(long), root = { ...whole, ...whole.root }, bins = new Map<number, [root: number, long: number, spread: number]>();
  expect(whole.lineLuminosityW + root.lineLuminosityW).toBeCloseTo(1, 9);
  let within = 0;
  for (const [which, piece] of [root, whole].entries()) {
    const read = valueOf(await loadStoredFlow(piece.piece as StoredFlowName)), { dims: [nx, ny, nz], star } = read.header, cellAu = piece.lengthUnit / nx, mip = which ? 0 : 1, step = 2 ** mip / 2;
    for (let x = step / 2; x < nx; x += step) {
      const au = (x - star[0]) * cellAu, bin = Math.floor(au / BIN_AU), had = bins.get(bin) ?? [0, 0, 0];
      if (Math.abs(au) > 900) continue;
      for (let y = step / 2; y < ny; y += step) for (let z = step / 2; z < nz; z += step) {
        const [a, b, c] = sampleStoredFlow(read, x, y, z, mip), shone = piece.lineLuminosityW * (a + b + c) * step ** 3;
        had[which as 0 | 1] += shone; had[2] += shone * ((y - star[1]) ** 2 + (z - star[2]) ** 2) * cellAu ** 2;
        if (!which && Math.abs(au) < 300) within += shone;
      }
      bins.set(bin, had);
    }
  }
  // source: makers/cosmos/jets/pulses.ts WITHIN_300_AU
  expect(within).toBeCloseTo(.25, 2);
  for (const way of [1, -1]) {
    const at = (au: number) => bins.get(Math.floor(way * (au + BIN_AU / 2) / BIN_AU))!, light = (au: number) => at(au)[0] + at(au)[1], wide = (au: number) => Math.sqrt(at(au)[2] / light(au));
    expect(at(540)[0]).toBeLessThan(.5 * at(540)[1]);
    for (let au = 420; au < 720; au += BIN_AU) {
      expect(light(au) / light(au + BIN_AU), `light at ${way * au} au`).toBeLessThan(2.7);
      expect(light(au) / light(au + BIN_AU), `light at ${way * au} au`).toBeGreaterThan(.7);
      expect(Math.abs(Math.log(wide(au) / wide(au + BIN_AU))), `width at ${way * au} au`).toBeLessThan(.3);
    }
  }
  const went = (piece: Outflow) => { const [a, b] = [0, 1].map(years => driftAt(piece, steps(years * 86400 * 20))[0] * piece.lengthUnit); return b! - a!; };
  expect(went(root) / went(whole)).toBeCloseTo(1, 6);
});

it.runIf(able)('draws the same knots farther out a while later', async () => {
  const W = 384, H = 64, bricks = flowBricks(valueOf(await loadYoungStarFlow())), frame = childFrame(universeFrame(), { id: 'flow', kind: 'system', unitPc: PC_PER_KM / 1000 }), channels = valueOf(channelsOf(visibleBands)), lastsS = .1 * 384 * 1e12 / 3e5;
  const profile = (moment: bigint, speedMs?: number) => {
    const flat = new FlatScene(), space = flat.spaces[flat.space(frame)]! as FlowSpace, block = { key: 'flow', revision: 1, data: bricks.data }, awayM = 1e16, focalPx = awayM / 2e12, scene = new LightScene({ width: W, height: H, focalPx }, visibleBands, channels), row = Float32Array.from(defaultViewRows(scene.view)), eyeM: [number, number, number] = [0, 0, awayM];
    flat.volumes.hold(block);
    space.outflows = [{ address: 'flow', centre: [0, 0, 0], halfUnits: 4.1e14, rows: { key: 'rows', revision: 1, ...flowRows({ ...flow, speedMs }, bricks, block, [0, 0, 0], flow.unitM, visibleBands, moment) } }];
    valueOf(outflowHost().giveLight!({ scene: flat } as never, scene, channels));
    row.set(eyeM); row.set([1, 0, 0], 8); row.set([0, -1, 0], 12); row.set([0, 0, 1], 16);
    const out = drawSplit(scene, { rows: { floats: row, count: 1, stride: 24 }, eye: () => eyeM } as never, { deep: [], body: [outflowPart], runs: 1 });
    return Array.from({ length: W }, (_, x) => { let sum = 0; for (let y = 0; y < H; y++) sum += out[12 * (y * W + x)]!; return sum; });
  };
  // source: outflow/rows.ts, half a turn in, one drift alone is seen and stands at a fortieth of the length
  const still = profile(0n), later = profile(steps(lastsS / 2), 3e5), middle = 387 / 2, gone = 768 * .025 / 2;
  let off = 0, unmoved = 0, all = 0;
  for (let x = 1; x < W - 1; x++) {
    const down = x - middle, from = x - Math.sign(down) * gone, k = Math.floor(from), was = Math.abs(down) < gone + 1 || k < 0 || k + 1 >= W ? 0 : still[k]! * (1 - from + k) + still[k + 1]! * (from - k);
    if (Math.abs(down) < gone + 4) continue;
    off += Math.abs(later[x]! - was); unmoved += Math.abs(later[x]! - still[x]!); all += later[x]!;
  }
  expect(all).toBeGreaterThan(0);
  expect(off).toBeLessThan(.5 * unmoved);
}, 300_000);
