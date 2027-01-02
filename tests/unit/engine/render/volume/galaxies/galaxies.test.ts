import { describe, expect, it } from 'vitest';
import { withRows } from '../../../../../../src/core/memory/table';
import { valueOf } from '../../../../names/value';
import { able } from '../../../../helpers/native';
import { GalaxyColour, GalaxyHead } from '../../../../../../src/engine/render/volume/galaxies/layout';
import { TreeOnChip } from '../../../../../../src/engine/render/volume/tree/chip';
import type { Shell } from '../../../../../../src/makers/cosmos/galaxy/physics/remnant/shells';
import type { DrawnNebula } from '../../../../../../src/engine/render/volume/nebulae/contract';
import { farthest } from '../../../../../../src/engine/render/volume/nebulae/reach';
import { nebulaRows } from '../../../../../../src/engine/render/volume/nebulae/rows';
import { GalaxyCells } from '../../../../../../src/engine/render/volume/galaxies/cells';
import { marchedParts } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { TreeChip } from '../../../../../../src/engine/render/volume/tree/chip';
import record from '../../../../../../src/engine/render/volume/galaxies/shaders/record.wgsl?raw';
import walk from '../../../../../../src/engine/render/volume/tree/walk.wgsl?raw';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { madeGalaxy } from '../../../../../../src/engine/render/web/galaxy-work';
import { withGenerator } from '../../../../../../src/makers/cosmos/galaxy/presets/index';
import { BASE_GALAXY_RECORDS, MILKY_WAY_RECORD, recordFromProceduralParams } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { SUN_POSITION } from '../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { PRESETS } from '../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { fastField } from '../../../../../../src/makers/cosmos/galaxy/physics/dust/fast-field';
import { sceneDust } from '../../../../../../src/makers/cosmos/galaxy/physics/gas/birthplace';
import { NONE } from '../../../../../../src/universe/common';
import { askPoints, constant, draw, escapeOf, evenSteps, litGalaxy, openGalaxy, store, type Open, type Picture, type Shot } from './run';

const ADDRESS = '10/273/448/247/0';
const SHOTS: Readonly<Record<'opening' | 'edge' | 'inside', Shot>> = {
  opening: { eye: [0, -11.5, 9.6], at: [0, 0, 0], fov: 40 },
  edge: { eye: [0, -9, 0.15], at: [0, 0, 0], fov: 50 },
  inside: { eye: [0.95, 0, 0.004], at: [0, 0, 0], fov: 60 },
};
const W = 160, H = 90;

let first: Promise<Open> | undefined;
const seedOne = () => first ??= catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address: ADDRESS, moment: 0n })
  .then(laws => openGalaxy(marchedParts(valueOf(laws).structure)[0]!, 256));
let solar: Open | undefined;
const milkyWay = () => solar ??= openGalaxy(marchedParts(openGalaxyLaws(MILKY_WAY_RECORD).structure)[0]!, 512);

function difference(a: Picture, b: Picture, block: number): number {
  let sum = 0, n = 0;
  const floor = 1e-3 * Math.max(...Array.from({ length: W * H }, (_, i) => b.rows[16 * i + 1]!)) * block * block;
  for (let y = 0; y + block <= H; y += block) for (let x = 0; x + block <= W; x += block) {
    let p = floor, q = floor;
    for (let j = 0; j < block; j++) for (let i = 0; i < block; i++) { p += a.light(x + i, y + j)[1]; q += b.light(x + i, y + j)[1]; }
    sum += Math.log(p / q) ** 2;
    n++;
  }
  return Math.sqrt(sum / n);
}

describe('a galaxy marched through the tree', () => {
  it('keeps the rows of its records and of the tree in the shaders', () => {
    expect([GalaxyHead, GalaxyColour].reduce(withRows, record)).toBe(record);
    expect(withRows(walk, TreeChip)).toBe(walk);
  });

  it('shares the whole light of each band among its stars and gas, for every kind of record', () => {
    for (const given of [...BASE_GALAXY_RECORDS, recordFromProceduralParams(PRESETS.antennae_merger, 'test/merger')]) {
      for (const ctx of marchedParts(openGalaxyLaws(given).structure)) {
        const { colour, matter } = openGalaxy(ctx, 64);
        for (let c = 0; c < 3; c++) {
          let sum = colour[GalaxyColour.float('hii') + c]! + colour[GalaxyColour.float('dig') + c]!;
          for (let i = 0; i < 8; i++) sum += colour[GalaxyColour.float('populations') + 4 * i + c]!;
          expect(sum).toBeCloseTo(1, 5);
        }
        expect(matter.rows.every(Number.isFinite)).toBe(true);
      }
    }
  }, 120000);

  it.runIf(able)('reads the threads of the 23 December march at the wall of the local cavity', () => {
    const points = new Float32Array([
      SUN_POSITION[0] - 0.036, 0.002, 0.006, 0.0008, SUN_POSITION[0] - 0.048, -0.005, 0.012, 0.0010, 0.12, -0.05, 0, 0.0030,
    ]);
    const drawn = withGenerator(MILKY_WAY_RECORD.drawn!, 'accepted'), turned = madeGalaxy({ ...drawn, hand: 1, winding: -1, barAngleDeg: -drawn.barAngleDeg, warpAngleDeg: -drawn.warpAngleDeg! }).data.structureCtx;
    const read = askPoints(openGalaxy(turned, 64), '  let t = galThreads(base, q.xyz, q.w, max(q.w, galCavity(base, q.xyz).wall));\n  told[id.x] = vec4f(t.fine, t.coarse, t.first, 0.0);', points);
    // source: 23 December good march, dust-field.wgsl at the same points, for a disc that turned the other way, NOTES.md section 5
    for (const [i, value] of [[0, 0.0606], [1, 0.0680], [4, 0.0411], [5, 0.0690], [8, 1.4905]] as const) expect(read[i]!).toBeCloseTo(value, 2);
  }, 120000);

  it.runIf(able)('draws the lanes of a barred spiral as the generator places its clouds in them', () => {
    const ctx = marchedParts(openGalaxyLaws(BASE_GALAXY_RECORDS[2]!).structure)[0]!, n = 64;
    const points = new Float32Array(Array.from({ length: n }, (_, i) => [2.4 * Math.cos(i) * ((i * .618) % 1), 2.4 * Math.sin(i) * ((i * .618) % 1), .02 * Math.sin(2.3 * i), 10 ** (-3.5 + 2 * ((i * .7548) % 1))]).flat());
    const read = askPoints(openGalaxy(ctx, 64), '  let t = galThreads(base, q.xyz, q.w, q.w);\n  told[id.x] = vec4f(t.fine, t.coarse, t.first, 0.0);', points);
    const laid = fastField({ ...sceneDust(ctx), plane: () => 0 });
    let worst = 0, spread = 0;
    for (let i = 0; i < n; i++) {
      const want = laid(points[4 * i]!, points[4 * i + 1]!, points[4 * i + 2]!, points[4 * i + 3]!);
      worst = Math.max(worst, Math.abs(Math.log(read[4 * i]! / want)));
      spread = Math.max(spread, Math.abs(Math.log(want)));
    }
    expect(spread).toBeGreaterThan(.5);
    expect(worst).toBeLessThan(.03);
  }, 120000);

  it.runIf(able)('gives off the whole light of the record when no dust stands in it, within two in a hundred', async () => {
    for (const open of [await seedOne(), milkyWay()]) {
      const clear = { ...open, colour: open.colour.slice() };
      clear.colour.fill(0, 0, 4);
      clear.colour[GalaxyColour.float('albedo', 'scattered')] = 0;
      const shot: Shot = { eye: [0, -400, 300], at: [0, 0, 0], fov: 1.9 }, side = 300, { mean } = draw(clear, shot, side, side);
      const pixel = 2 * Math.tan(shot.fov * Math.PI / 360) / side, away2 = 400 ** 2 + 300 ** 2;
      for (const x of mean) expect(Math.abs(x * side * side * pixel * pixel * away2 - 1), 'share of the light').toBeLessThan(0.02);
    }
  }, 240000);

  it.runIf(able)('knows the share of its light that leaves through its dust, all ways round, within three in a hundred', async () => {
    const open = await seedOne(), told = escapeOf(open), side = 160, fov = 1.9, turns = 8, seen = [0, 0, 0];
    const pixel = 2 * Math.tan(fov * Math.PI / 360) / side;
    for (let i = 0; i < turns; i++) {
      const up = (i + 0.5) / turns, { mean } = draw(open, { eye: [0, -500 * Math.sqrt(1 - up * up), 500 * up], at: [0, 0, 0], fov }, side, side);
      for (let c = 0; c < 3; c++) seen[c]! += mean[c]! * (side * pixel * 500) ** 2 / turns;
    }
    const guess = [0, 1, 2].map(c => open.colour[GalaxyColour.float('escape') + c]!);
    console.log('escape', told, seen, 'guessed', guess);
    for (let c = 0; c < 3; c++) expect(Math.abs(guess[c]! / seen[c]! - 1)).toBeLessThan(0.3);
    for (let c = 0; c < 3; c++) expect(Math.abs(told[c]! / seen[c]! - 1)).toBeLessThan(0.03);
  }, 240000);

  it('never holds more smooth dust in a cell than its bound', async () => {
    if (!able) return;
    for (const open of [await seedOne(), milkyWay()]) {
      const cells = new GalaxyCells(open.matter.peaks), n = 4000, points = new Float32Array(4 * n), bound = new Float32Array(2 * n);
      let turn = 1;
      const next = () => (turn = turn * 48271 % 2147483647) / 2147483647;
      for (let i = 0; i < n; i++) {
        const edge = 0.8 / 2 ** Math.floor(6 * next()), r = 4.5 * next() ** 2, a = 2 * Math.PI * next(), z = 0.15 * (next() - 0.5);
        const p = [r * Math.cos(a), r * Math.sin(a), z], lo = p.map(x => Math.floor(x / edge) * edge);
        cells.most(lo, edge, bound, 2 * i);
        points.set([...p, 0], 4 * i);
      }
      const read = askPoints(open, `  let h = galHeights(base, q.xyz).h;
  let at = galPlace(base, q.xy, 0.0);
  let gas = galGasMap(base, galHeadU(base, GALAXY_HEAD_MAPS).x, at);
  let aux = galGasMap(base, galHeadU(base, GALAXY_HEAD_MAPS).y, at);
  let d = q.z - aux.x;
  let even = (gas.x + aux.w) * galSech2(d, h.x) + gas.y * galSech2(d, h.y) + gas.z * galSech2(d, h.z) + gas.w * galExpP(d, h.w);
  told[id.x] = vec4f(even * at.edge, aux.z * galExpP(d, galHead(base, GALAXY_HEAD_GAS_MISC).y) * at.edge, 0.0, 0.0);`, points);
      let over = 0;
      for (let i = 0; i < n; i++) if (read[4 * i]! > 1.02 * bound[2 * i]! + 1e-6) over++;
      expect(over).toBe(0);
    }
  }, 120000);

  it.runIf(able)('draws the same picture as even tiny steps, below its grain, with fewer steps and reads for the tree', async () => {
    const open = await seedOne(), told: Record<string, unknown> = {};
    for (const [name, shot] of Object.entries(SHOTS)) {
      const truth = draw(open, shot, W, H, evenSteps(0.12)), drawn = draw(open, shot, W, H);
      const blind = draw(open, shot, W, H, code => constant(code, 'GAL_THIN', '-1.0'));
      let rounds = 0;
      for (let c = 0; c < 8; c++) rounds += draw(open, shot, W, H, undefined, c / 8).mean[1] / 8;
      told[name] = { grain: difference(drawn, truth, 1).toFixed(4), fourByFour: difference(drawn, truth, 4).toFixed(4), tree: difference(drawn, blind, 4).toFixed(4), light: (rounds / truth.mean[1]).toFixed(4),
        steps: [drawn, blind, truth].map(p => (p.long + p.short).toFixed(1)), noise: [drawn, blind, truth].map(p => p.noise.toFixed(1)) };
      expect(difference(drawn, truth, 4), name).toBeLessThan(name === 'inside' ? 0.16 : 0.01);
      expect(difference(drawn, blind, 4), name + ' with and without the tree').toBeLessThan(name === 'inside' ? 0.12 : 0.01);
      expect(drawn.short).toBeLessThan(blind.short);
    }
    const sun: Shot = { eye: [SUN_POSITION[0], 0, 0.0044], at: [0, 0, 0], fov: 60 }, near = draw(milkyWay(), sun, W, H);
    told['clouds a ray'] = { read: near.screens.toFixed(2), held: milkyWay().matter.peaks.cloudHalves.length / 3 };
    console.log(JSON.stringify(told, null, 1));
    expect(near.screens).toBeLessThan(milkyWay().matter.peaks.cloudHalves.length / 3);
  }, 400000);

  it.runIf(able)('shows no border where one cell of the tree meets the next', async () => {
    const open = await seedOne(), picture = draw(open, { eye: [0.02, 0.03, 9], at: [0.02, 0.0301, 0], fov: 30 }, W, H);
    open.chip.sync();
    const crossed: number[] = [], within: number[] = [];
    const cellOf = (x: number, y: number) => { const i = 16 * (y * W + x); return `${picture.rows[i + 12]}:${picture.rows[i + 14]}`; };
    for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) {
      const a = picture.light(x - 1, y)[1], b = picture.light(x, y)[1];
      if (a > 1e-5 && b > 1e-5) (cellOf(x, y) === cellOf(x - 1, y) ? within : crossed).push(Math.abs(Math.log(a / b)));
    }
    const middle = (list: number[]) => list.sort((p, q) => p - q)[list.length >> 1]!;
    expect(crossed.length).toBeGreaterThan(50);
    expect(middle(crossed)).toBeLessThan(1.35 * middle(within));
  }, 120000);

  it.runIf(able)('lights its dust by all its stars after the mean dust, as strongly as their distance and the dust between leave', async () => {
    const open = await seedOne(), lit = litGalaxy(open, 3), points = new Float32Array([4, 0, 1, 0, 0, -4, 1.2, 0, 0.6, 0.2, 0, 0, 0.6, 0.2, 0.3, 0]);
    const read = askPoints(lit, `  let lit = galLitDust(base, ${store(lit).at[1]}u, q.xyz, vec3f(1.0, 0.0, 0.0), vec3f(0.0));
  told[id.x] = vec4f(lit.seen, lit.absorbed);`, points);
    for (const i of [0, 1]) {
      const alone = 1 / (points[4 * i]! ** 2 + points[4 * i + 1]! ** 2 + points[4 * i + 2]! ** 2);
      expect(read[4 * i + 1]! / alone, 'far off, less what the dust takes').toBeGreaterThan(0.45);
      expect(read[4 * i + 1]! / alone).toBeLessThan(1.3);
    }
    expect(read[4 * 2 + 2]! / read[4 * 2]!, 'bluer light is held back more within the plane').toBeLessThan(read[4 * 3 + 2]! / read[4 * 3]!);
    const bare = draw(open, SHOTS.inside, W, H).mean, seen = draw(lit, SHOTS.inside, W, H).mean;
    for (let c = 0; c < 3; c++) { expect(seen[c]! / bare[c]!).toBeGreaterThan(1.005); expect(seen[c]! / bare[c]!).toBeLessThan(1.3); }
  }, 400000);

  it.runIf(able)('meets each nebula once on its way through the tree, and gives its whole light', async () => {
    const open = await seedOne(), radius = 0.02, at: [number, number, number] = [0.31, 0.12, 0.004], far = 9;
    const nebula: DrawnNebula = { address: 'one', at, radius, radiusPc: 90, phase: [0, 0, 0], dustToGas: 0, groupsW: [[0, 0, 0], [1, 2, 3], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]],
      sheet: { shell: { id: 'one', kind: 0, slope: 0.05, field: [0, 0, 1], along: 1 } as Shell } };
    const list = [nebula, { ...nebula, address: 'two', at: [-0.4, 0.3, 0.01] as [number, number, number] }];
    const cells = new GalaxyCells(open.matter.peaks), clear = { ...open, colour: new Float32Array(open.colour.length), cells, chip: new TreeOnChip(open.tree.tree, 0, cells, 'nebulae') };
    cells.hold({ key: 'two', count: 2, rows: Float64Array.from(list.flatMap(one => [...one.at, farthest(one)])) });
    const lit = { ...clear, nebulae: [nebulaRows({ key: 'two', list }, clear.colour, 1, { first: () => undefined, sheet: () => undefined })] };
    const fov = 14, side = 240, pixel = 2 * Math.tan(fov * Math.PI / 360) / side, { mean } = draw(lit, { eye: [0.05, 0.2, far], at: [0.05, 0.21, 0], fov }, side, side);
    const { mean: none } = draw({ ...lit, nebulae: undefined }, { eye: [0.05, 0.2, far], at: [0.05, 0.21, 0], fov }, side, side);
    expect(Math.max(...none)).toBe(0);
    mean.forEach((x, c) => expect(Math.abs(x * (side * pixel * far) ** 2 / (2 * (c + 1)) - 1)).toBeLessThan(0.05));
  }, 120000);

  // the eye of a flight that goes to the giant beside the middle, ten parsecs from it, and one low over the disc
  it.runIf(able).each<[string, Shot]>([
    ['ten parsecs from the middle', { eye: [0.00066014, 0.00057869, 0.00070245], at: [-0.26131, -0.71928, -0.64208], fov: 50 }],
    ['in the disc', { eye: [2.1, 0.3, 0.006], at: [1.12, 0.13, 0.026], fov: 50 }],
  ])('ends every ray within its steps %s, with the light of fine even steps', async (_, shot) => {
    const w = 64, h = 40, open = await seedOne(), cone = 1 / 643, now = draw(open, { ...shot, cone }, w, h), fine = draw(open, { ...shot, cone }, w, h, evenSteps(0.5), 0.4);
    const steps = Array.from({ length: w * h }, (_, i) => now.rows[16 * i + 8]! + now.rows[16 * i + 9]!).sort((a, b) => a - b);
    expect(steps.at(-1)).toBeLessThan(1024);
    expect(steps[steps.length >> 1]).toBeLessThan(600);
    now.mean.forEach((light, c) => expect(Math.abs(light / fine.mean[c]! - 1)).toBeLessThan(0.02));
  }, 120000);

  it.runIf(able)('brings every ray to its end where its steps run out, with the light of what is left at its mean', async () => {
    const w = 64, h = 40, open = await seedOne(), shot: Shot = { eye: [2.1, 0.3, 0.006], at: [1.12, 0.13, 0.026], fov: 50, cone: 1 / 643 };
    const scarce = (code: string) => constant(constant(code, 'RAY_MOST_STEPS', '80u'), 'RAY_PLAIN_STEPS', '48.0').replace('told[i + 3u] = vec4f(f32(ray.cells)', 'told[i + 3u] = vec4f(f32(u32(ray_cut) + 2u * u32(ray_meant) + 4u * u32(ray.at < stop && ray.depth < 1.0))');
    const whole = draw(open, shot, w, h), short = draw(open, shot, w, h, scarce), ends = Array.from({ length: w * h }, (_, i) => short.rows[16 * i + 12]!);
    expect(ends.filter(end => end & 2).length, 'rays that close').toBeGreaterThan(w * h / 20);
    expect(ends.filter(end => end & 1 || end & 4 && !(end & 2)).length, 'rays that are cut').toBe(0);
    short.mean.forEach((light, c) => expect(Math.abs(light / whole.mean[c]! - 1)).toBeLessThan(0.1));
  }, 120000);

  it.runIf(able)('keeps the dust of every cloud that a ray meets, however many stand in one cell', () => {
    const open = milkyWay(), points = new Float32Array(Array.from({ length: 64 }, (_, i) => { const z = .3 * Math.sin(1.7 * i), a = 2.4 * i, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z, 0]; }).flat()), { at } = store(open);
    const read = askPoints(open, `  let o = vec3f(${SUN_POSITION.map(x => x.toFixed(9)).join()});
  galOpen(0u, base, ${at[1]}u, ${at[2]}u, o, q.xyz, 0.0, 1.0, 1e-3, 0.5);
  gal_rays[0].nebulae = 0u;
  gal_rays[0].darkClouds = 0u;
  var kept = 0.0;
  var most = 0.0;
  for (var cell = 0u; cell < 400u && gal_rays[0].at < 1.0; cell++) {
    galEnter(0u);
    for (var k = 0u; k < gal_rays[0].cloudCount; k++) { kept += gal_rays[0].clouds[k].depth; }
    most = max(most, f32(gal_rays[0].cloudCount));
    gal_rays[0].at = gal_rays[0].leaveAt;
  }
  var met = 0.0;
  var count = 0.0;
  for (var c = 0u; c < galHeadU(base, GALAXY_HEAD_GAS_MISC).w; c++) {
    let one = galCloudScreen(base, base + galHeadU(base, GALAXY_HEAD_PARTS).y + GAL_CLOUD_ROWS * c, o, q.xyz, 0.0, 0.0, gal_rays[0].at, 1e-3);
    if (one.at >= 0.0) { met += one.depth; count += 1.0; }
  }
  told[id.x] = vec4f(kept, met, most, count);`, points);
    const rows = Array.from({ length: 64 }, (_, i) => [...read.slice(4 * i, 4 * i + 4)] as [number, number, number, number]);
    expect(Math.max(...rows.map(([, , most]) => most)), 'a cell with a full list').toBe(12);
    for (const [kept, met, , count] of rows) { expect(count).toBeGreaterThan(0); expect(Math.abs(kept / met - 1)).toBeLessThan(1e-4); }
  }, 120000);

  // source: WGSL 15.7.4.1, a log of a number from .5 to 2 may be wrong by 2^-21
  it.runIf(able)('gives every ray a number with the roughest logarithm that a chip may have', async () => {
    const rough = (code: string) => code.replace(/\blog\(vec3f/g, 'rough_log3(vec3f').replace(/\blog\(/g, 'rough_log(') + `
fn rough_log(x: f32) -> f32 { return log(x) - select(0.0, 4.76837158e-7, x >= 0.5 && x <= 2.0); }
fn rough_log3(x: vec3f) -> vec3f { return vec3f(rough_log(x.x), rough_log(x.y), rough_log(x.z)); }`;
    const w = 64, h = 40, open = await seedOne(), lost = ({ light }: Picture) => Array.from({ length: w * h }, (_, i) => light(i % w, Math.floor(i / w))).filter(seen => !seen.every(Number.isFinite)).length;
    expect(lost(draw(open, SHOTS.inside, w, h, code => rough(code.replace('log_one_plus3(spread /', 'log(vec3f(1.0) + spread /')))), 'a plain log of one and a little more').toBeGreaterThan(0);
    for (const shot of Object.values(SHOTS)) expect(lost(draw(open, shot, w, h, rough))).toBe(0);
  }, 120000);

  it.runIf(able)('breaks when one line of its shader is broken', async () => {
    const open = await seedOne(), right = draw(open, SHOTS.edge, W, H);
    const wrong = draw(open, SHOTS.edge, W, H, code => code.replace('gal_rays[slot].at = upTo;', 'gal_rays[slot].at = end;'));
    expect(difference(wrong, right, 4)).toBeGreaterThan(0.02);
  }, 120000);
});
