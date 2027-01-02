import { describe, expect, it } from 'vitest';
import { passName } from '../../../../../src/core/tape/pass-name';
import { matterKind } from '../../../../../src/engine/render/picture/bodies';
import { weightOf } from '../../../../../src/engine/render/picture/tile-lists.gpu';
import { batchLabel, BATCH_LATE_MS, DEARER, finenessOf, FIRST_RAYS, liveRaysPerFrame, passesOf, raySweeps, raysPerTile, TileBatch, tileSpread, type SentTiles } from '../../../../../src/engine/render/picture/work-bounds';

const TILE_PX = 16, GUARD_MS = 100, ESTIMATE = liveRaysPerFrame(0, 4, 2);
interface Size { readonly across: number; readonly down: number }
const small: Size = { across: 30, down: 17 }, large: Size = { across: 60, down: 38 };
/** What sixteen rays cost in the tile at these shares of the frame, in milliseconds, and what a dispatch waits for its slowest ray. */
interface Chip { readonly tileMs: (u: number, v: number) => number; readonly baseMs: number }

const sky: Chip = { tileMs: () => .003, baseMs: 0 };
const giant: Chip = { tileMs: (u, v) => Math.hypot(u - .5, v - .5) < .3 ? 10 : .003, baseMs: 0 };
const giantAllOver: Chip = { tileMs: () => 10, baseMs: 0 };
const farGiant: Chip = { tileMs: (u, v) => Math.hypot(u - .5, v - .5) < .06 ? 10 : .003, baseMs: 0 };
// source: MEASURED before the home galaxy (30 December 2026)
const galaxy: Chip = { tileMs: (u, v) => Math.hypot(u - .5, v - .5) < .35 ? .45 : .003, baseMs: 15 };
const ground: Chip = { tileMs: (_, v) => v > .5 ? 4 : .5, baseMs: 5 };

interface Flown { readonly sent: SentTiles; readonly ms: number; readonly each: readonly number[]; readonly sweep: number }

function look(batch: TileBatch, chip: Chip, { across, down }: Size, waiting: Flown[] = [], late = 3) {
  const tiles = across * down, spread = tileSpread(tiles, across), flown: Flown[] = [];
  const cost = (i: number) => { const tile = i * spread % tiles; return chip.tileMs((tile % across + .5) / across, (Math.floor(tile / across) + .5) / down) / 16; };
  raySweeps(tiles, TILE_PX, 4, perTile => batch.room(perTile, ESTIMATE)).forEach(({ stride, share }, sweep) => {
    const perTile = raysPerTile(TILE_PX, stride) * share;
    for (let first = 0; first < tiles;) {
      const sent = batch.next(first, tiles - first, perTile, ESTIMATE);
      const each = sent.passes.map(pass => { let ms = chip.baseMs; for (let i = pass.first; i < pass.first + pass.count; i++) ms += cost(i) * perTile; return ms; });
      const one = { sent, ms: each.reduce((a, b) => a + b, 0), each, sweep };
      flown.push(one);
      waiting.push(one);
      if (waiting.length > late) { const done = waiting.shift()!; batch.told(done.sent, done.each); }
      first += sent.count;
    }
  });
  return flown;
}
const opened = (stamped = true) => { const batch = new TileBatch(stamped); batch.open('here', true); return batch; };
const most = (flown: readonly Flown[]) => Math.max(...flown.map(({ ms }) => ms));

it('sends what is estimated without a clock', () => {
  const batch = opened(false), count = Math.min(2280, Math.floor(ESTIMATE / 16));
  expect(batch.next(0, 2280, 16, ESTIMATE).count).toBe(count);
  batch.told(batch.next(0, 2280, 16, ESTIMATE), [200]);
  expect(batch.next(0, 2280, 16, ESTIMATE).count).toBe(count);
});

describe.each([['480 x 270', small], ['960 x 600', large]] as const)('at %s', (_, size) => {
  const views = { giant, giantAllOver, farGiant, galaxy, ground, sky };

  it.each(Object.entries(views))('no submission is late before %s, whatever stood there before', (name, now) => {
    for (const before of [sky, galaxy]) {
      const batch = opened(), waiting: Flown[] = [];
      look(batch, before, size, waiting);
      batch.open('the eye has jumped', true);
      const flown = look(batch, now, size, waiting);
      expect(flown[0]!.sent.rays).toBeLessThanOrEqual(FIRST_RAYS);
      expect(most(flown), name).toBeLessThanOrEqual(BATCH_LATE_MS);
    }
  });

  it('has rays all over the frame soon', () => {
    const rays = (chip: Chip) => look(opened(), chip, size).filter(({ sweep }) => sweep === 0).length;
    expect(rays(sky)).toBeLessThanOrEqual(15);
    expect(rays(galaxy)).toBeLessThanOrEqual(15);
  });

  it('stays under the guard where the cost of a ray grows by a fifth from frame to frame without a new view', () => {
    const batch = opened(), waiting: Flown[] = [];
    look(batch, sky, size, waiting);
    let worst = 0;
    for (let ms = .003; ms <= 10; ms *= 1.2) {
      const tiles = size.across * size.down, sweep = raySweeps(tiles, TILE_PX, 4, perTile => batch.room(perTile, ESTIMATE))[0]!, perTile = raysPerTile(TILE_PX, sweep.stride), sent = batch.next(0, tiles, perTile, ESTIMATE);
      const each = sent.passes.map(({ count }) => count * perTile * ms / 16), one = { sent, each, sweep: 0, ms: each.reduce((a, b) => a + b, 0) };
      worst = Math.max(worst, one.ms);
      waiting.push(one);
      if (waiting.length > 3) { const done = waiting.shift()!; batch.told(done.sent, done.each); }
    }
    expect(worst).toBeLessThanOrEqual(GUARD_MS);
  });
});

it('takes a finer first sweep when the whole frame fits in one batch, as when the eye moves on', () => {
  const batch = opened(), first = () => raySweeps(small.across * small.down, TILE_PX, 4, perTile => batch.room(perTile, ESTIMATE))[0]!.stride;
  expect(first()).toBe(16);
  look(batch, sky, small);
  expect(first()).toBe(4);
});

it('gives each pixel one ray in its sweeps, and never a tile more than sixteen at once unless the whole frame fits', () => {
  for (const [tiles, finest, rays] of [[2280, 4, 64], [2280, 4, 1e6], [510, 4, 9000], [200, 2, 64], [200, 2, 1e6], [40, 1, 64], [40, 1, 1e6]] as const) {
    const sweeps = raySweeps(tiles, TILE_PX, finest, () => rays);
    expect(sweeps.reduce((sum, { stride, share }) => sum + raysPerTile(TILE_PX, stride) * share, 0)).toBe(TILE_PX ** 2);
    if (tiles * 64 > rays) for (const { stride, share } of sweeps) expect(raysPerTile(TILE_PX, stride) * share).toBeLessThanOrEqual(16);
  }
});

it('sends a tile with thousands of entries alone, and tells its weight', () => {
  const batch = opened(), heavy = weightOf(13000), weight = (place: number) => place === 2 ? heavy : 1;
  batch.told(batch.next(0, 400, 16, ESTIMATE), [1]);
  expect(batch.next(0, 400, 16, ESTIMATE, weight)).toMatchObject({ count: 2, rays: 32 });
  const alone = batch.next(2, 398, 16, ESTIMATE, weight);
  expect(alone).toMatchObject({ first: 2, count: 1 });
  expect(alone.rays).toBeCloseTo(16 * heavy);
  expect(batch.next(3, 397, 16, ESTIMATE, weight).count).toBeGreaterThan(1);
  expect(passesOf({ first: 0, count: 5 }, 16, weight).map(({ count }) => count)).toEqual([2, 1, 2]);
  expect(batch.next(0, 400, 16, ESTIMATE, () => Infinity).count).toBe(1);
});

it('stays under the guard where each finer sweep is up to twice as dear, and the rounds twice as dear again', () => {
  for (const stands of [false, true]) {
    const batch = opened(), waiting: { sent: SentTiles; ms: number }[] = [];
    let worst = 0;
    for (const [round, stride, rays, rayMs] of [[0, 16, 'missing', .12], [0, 8, 'missing', .2], [0, 4, 'missing', .38], [0, 4, 'next', .4], [1, 4, 'next', .8]] as const) {
      const perTile = raysPerTile(TILE_PX, stride);
      for (let first = 0; first < 2280;) {
        batch.comes({ fineness: finenessOf({ stride, rays }, round), tiles: 2280, stands });
        const sent = batch.next(first, 2280 - first, perTile, ESTIMATE), ms = 4 + rayMs * sent.count * perTile;
        worst = Math.max(worst, ms);
        waiting.push({ sent, ms });
        if (waiting.length > 3) { const done = waiting.shift()!; batch.told(done.sent, [done.ms]); }
        first += sent.count;
      }
    }
    expect(worst).toBeLessThan(BATCH_LATE_MS + 15);
  }
});

// source: MEASURED, low Earth on the chip (2 January 2027), 24 rays held it for 17 ms and 129 rays for hardly more: beside a world a dear tile is one whose rays are long, and a chip marches a thousand of them side by side
const LANES = 1024;
const besideWorld = (chip: Chip): Chip & { readonly long: true } => ({ ...chip, long: true });

/** The frames a standing eye waits until each pixel has its ray, and the longest of them. */
function standing(chip: Chip & { readonly long?: true }, worlds = false, volumes = true, late = 3, { across, down }: Size = large) {
  const batch = new TileBatch(true), tiles = across * down, spread = tileSpread(tiles, across), waiting: { told: SentTiles; ms: number }[] = [];
  batch.open('here', volumes, worlds);
  const cost = (i: number) => { const tile = i * spread % tiles; return chip.tileMs((tile % across + .5) / across, (Math.floor(tile / across) + .5) / down) / 16; };
  const batchMs: number[] = [];
  const sweeps = raySweeps(tiles, TILE_PX, 4, perTile => batch.room(perTile, ESTIMATE));
  let rays = 0;
  for (let phase = 0, first = 0; phase < sweeps.length;) {
    const sent: SentTiles[] = [];
    let ms = chip.baseMs, longest = 0, more = true;
    while (more && phase < sweeps.length) {
      const used = sent.reduce((sum, one) => sum + one.rays, 0);
      batch.comes({ fineness: finenessOf(sweeps[phase]!, 0), tiles, stands: true });
      if (sent.length && batch.leaves(16, ESTIMATE, sent) < used / 4) break;
      const { stride, share } = sweeps[phase]!, perTile = raysPerTile(TILE_PX, stride), one = batch.next(first, tiles - first, perTile, ESTIMATE, undefined, sent);
      sent.push(one);
      for (let i = first; i < first + one.count; i++) { longest = Math.max(longest, cost(i) * 16); ms += cost(i) * (chip.long ? 16 / LANES : 1) * perTile; }
      rays += one.count * perTile * share;
      first += one.count;
      more = first === tiles && batch.timed;
      if (first === tiles) { first = 0; phase++; }
    }
    if (chip.long) ms += longest;
    batchMs.push(ms);
    waiting.push({ told: { ...sent[0]!, rays: sent.reduce((sum, one) => sum + one.rays, 0), count: sent.reduce((sum, one) => sum + one.count, 0) }, ms });
    if (waiting.length > late) { const done = waiting.shift()!; batch.told(done.told, [done.ms]); }
  }
  return { rays, batchMs };
}

describe('a standing eye', () => {
  const wait = { tileMs: () => .02, baseMs: 7 };
  it.each(Object.entries({ sky, giant, giantAllOver, farGiant, galaxy, ground, wait }))('gets a ray in every pixel before %s, and no frame of rays is late', (_, chip) => {
    for (const worlds of [false, true]) {
      const { rays, batchMs } = standing(worlds ? besideWorld(chip) : chip, worlds);
      expect(rays).toBe(2280 * 256);
      expect(Math.max(...batchMs)).toBeLessThanOrEqual(BATCH_LATE_MS + 5);
    }
  });
  it('has them within eighty frames beside a world where rays are cheap, though a pass waits for its slowest ray, and within twelve in an empty sky', () => {
    expect(standing(sky, false, false).batchMs.length).toBeLessThanOrEqual(12);
    expect(standing(besideWorld(wait), true).batchMs.length).toBeLessThanOrEqual(80);
  });
});

describe('beside a world, where every pass waits for its slowest ray', () => {
  /** Whole frames of 480 x 300, one ray in each pixel: the chip's milliseconds of each batch, and of its longest pass. */
  const swept = (tileMs: (place: number) => number, waitMs: (batch: number) => number, most: number) => {
    const batch = new TileBatch(true), tiles = 570, waiting: { sent: SentTiles; each: number[] }[] = [], ms: number[] = [];
    batch.open('above the sea', true, true);
    const sweeps = raySweeps(tiles, TILE_PX, 4, perTile => batch.room(perTile, ESTIMATE));
    let phase = 0;
    for (let first = 0; phase < sweeps.length && ms.length < most;) {
      const perTile = raysPerTile(TILE_PX, sweeps[phase]!.stride);
      batch.comes({ fineness: finenessOf(sweeps[phase]!, 0), tiles, stands: true });
      const sent = batch.next(first, tiles - first, perTile, ESTIMATE), wait = waitMs(ms.length);
      const each = sent.passes.map(pass => { let sum = wait, longest = 0; for (let i = pass.first; i < pass.first + pass.count; i++) { sum += tileMs(i) * perTile / LANES; longest = Math.max(longest, tileMs(i)); } return sum + longest; });
      ms.push(each.reduce((a, b) => a + b, 0));
      waiting.push({ sent, each });
      if (waiting.length > 2) { const done = waiting.shift()!; batch.told(done.sent, done.each); }
      first += sent.count;
      if (first === tiles) { first = 0; phase++; }
    }
    return { ms, whole: phase === sweeps.length };
  };
  // source: MEASURED at 480 x 300 above a sea world (31 December 2026), 8 to 15 ms however few the rays
  const waits = (batch: number) => 8 + 7 * (batch * .618 % 1);

  it('has a ray in every pixel within 1,300 batches, where a tile at a time for ever would take 9,000', () => {
    const { ms, whole } = swept(() => .16, waits, 1300);
    expect(whole).toBe(true);
    expect(Math.max(...ms)).toBeLessThanOrEqual(BATCH_LATE_MS);
  });

  it('stays under the guard before dear tiles, few or many, and where each pass waits forty milliseconds', () => {
    for (const [tile, wait] of [[() => 27, () => 0], [(i: number) => i % 4 ? .01 : 27, () => 0], [(i: number) => i % 90 ? .01 : 27, () => 0], [() => .16, (n: number) => 3 * waits(n)]] as const)
      expect(Math.max(...swept(tile, wait, 1500).ms)).toBeLessThanOrEqual(GUARD_MS * .9);
  });
});

it('does not hear of a view that is gone', () => {
  const batch = opened();
  look(batch, sky, large);
  const old = batch.next(0, 2280, 16, ESTIMATE);
  batch.open('another', true);
  const { count } = batch.next(0, 2280, 16, ESTIMATE);
  batch.told(old, old.passes.map(() => .1));
  expect(batch.next(0, 2280, 16, ESTIMATE).count).toBe(count);
});

it('sends no pass of more than thirty milliseconds beside a world, where each ray takes two', () => {
  const batch = new TileBatch(true), rayMs = 110 / 64, waiting: { sent: SentTiles; each: number[] }[] = [];
  batch.open('beside the giant', true, true);
  for (let first = 0; first < 510;) {
    const sent = batch.next(first, 510 - first, 1, ESTIMATE), each = sent.passes.map(({ count }) => rayMs * (1 + count / LANES));
    expect(Math.max(...each)).toBeLessThanOrEqual(30);
    expect(each.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(GUARD_MS);
    waiting.push({ sent, each });
    if (waiting.length > 3) { const done = waiting.shift()!; batch.told(done.sent, done.each); }
    first += sent.count;
  }
});

it('begins small at a place of new matter, and goes on where it was when the work comes back', () => {
  const batch = opened();
  look(batch, sky, large);
  const usual = batch.next(0, 2280, 16, ESTIMATE).rays;
  batch.open('here/place 1', true);
  expect(batch.next(0, 40, 16, ESTIMATE).rays).toBeLessThanOrEqual(FIRST_RAYS);
  batch.open('here', true);
  expect(batch.next(0, 2280, 16, ESTIMATE).rays).toBe(usual);
});

// source: MEASURED, the opening on the chip (2 January 2027): waters came eight times in a minute at four frames a second, each place began with sixteen rays, and batchRays stood at 7
it('begins at a place of new matter beside a world where the picture round it stands, under the guard though its rays be twenty times as dear', () => {
  const waitMs = 9, rayMs = .0004, tiles = 8160;
  for (const dearer of [1, DEARER]) {
    const batch = new TileBatch(true), waiting: { sent: SentTiles; each: number[] }[] = [], fly = (frames: number, dear: number) => {
      let rays = 0, worst = 0;
      for (let frame = 0, first = 0; frame < frames; frame++) {
        batch.comes({ fineness: 0, tiles, stands: true });
        const sent = batch.next(first, tiles - first, 1, ESTIMATE), each = sent.passes.map(({ count }) => (dear > 1 ? 2 : 1) * waitMs + dear * rayMs * count);
        rays += sent.count; first = (first + sent.count) % tiles;
        worst = Math.max(worst, each.reduce((a, b) => a + b, 0));
        waiting.push({ sent, each });
        if (waiting.length > 3) { const old = waiting.shift()!; batch.told(old.sent, old.each); }
      }
      return { rays, worst };
    };
    batch.open('Earth', true, true);
    fly(80, 1);
    batch.open('Earth/place 1', true, true);
    const { rays, worst } = fly(12, dearer);
    expect(worst).toBeLessThanOrEqual(BATCH_LATE_MS);
    expect(rays).toBeGreaterThan(20 * 16);
    batch.open('Mars', true, true);
    expect(batch.next(0, tiles, 1, ESTIMATE).rays, 'another program begins small').toBeLessThanOrEqual(256);
  }
});

it('begins small at a place beside a world of which nothing has been timed yet', () => {
  const batch = new TileBatch(true);
  batch.open('Earth', true, true);
  batch.open('Earth/place 1', true, true);
  batch.comes({ fineness: 0, tiles: 4000, stands: true });
  const { rays, passes } = batch.next(0, 4000, 1, ESTIMATE);
  expect([rays, passes.map(({ count }) => count)]).toEqual([256, [64, 192]]);
});

it('holds each tile once in its passes', () => {
  for (const count of [1, 57, 400, 2280]) for (const perTile of [1, 3, 16]) {
    const passes = passesOf({ first: 7, count }, perTile);
    expect(passes.flatMap(pass => Array.from({ length: pass.count }, (_, i) => pass.first + i))).toEqual(Array.from({ length: count }, (_, i) => 7 + i));
  }
});

it('visits every tile once, and any eighth of a sweep lies in all sixteen parts of the frame', () => {
  for (const [across, down] of [[60, 38], [30, 17], [68, 39], [100, 63], [120, 68], [240, 135], [1, 1], [4, 4]] as const) {
    const tiles = across * down, spread = tileSpread(tiles, across), order = Array.from({ length: tiles }, (_, i) => i * spread % tiles);
    expect(new Set(order).size).toBe(tiles);
    if (tiles < 500) continue;
    const share = Math.ceil(tiles / 8);
    for (let from = 0; from + share <= tiles; from += share) {
      const parts = new Set(order.slice(from, from + share).map(tile => 4 * Math.floor(4 * Math.floor(tile / across) / down) + Math.floor(4 * (tile % across) / across)));
      expect(parts.size, `${across} x ${down} from ${from}`).toBe(16);
    }
  }
});

it.each([[120, 68], [60, 38], [30, 17]])('spreads the first tiles of a frame of %i by %i evenly, however few have come', (across, down) => {
  const tiles = across * down, spread = tileSpread(tiles, across);
  for (const came of [8, 16, 32, 64, 128, 256, 512, 1024, 2048].filter(n => n <= tiles / 3)) {
    const at = Array.from({ length: came }, (_, i) => { const tile = i * spread % tiles; return [tile % across, Math.floor(tile / across)] as const; });
    let nearest = Infinity;
    at.forEach(([x, y], i) => { for (const [u, v] of at.slice(0, i)) nearest = Math.min(nearest, Math.hypot(x - u, y - v)); });
    expect(nearest / Math.sqrt(2 * tiles / Math.sqrt(3) / came), `${came} tiles`).toBeGreaterThan(.45);
  }
});

describe('when other tables of the same bodies make every ray dearer', () => {
  // source: core/math/integration/ray-work.wgsl, the most steps of a ray; MEASURED beside the giant (31 December 2026), such a ray took 110 / 64 ms
  const MOST_STEPS = 1024, STEP_MS = 110 / 64 / MOST_STEPS, GUARD_STEPS = GUARD_MS / STEP_MS;
  const sent = (worlds: boolean, stands: boolean, tells = true, dearer = DEARER) => {
    const batch = new TileBatch(true), tiles = 2280, perTile = 16, steps: number[] = [], counts: number[] = [], waiting: { sent: SentTiles; ms: number }[] = [];
    batch.open('the same bodies', true, worlds);
    batch.comes({ fineness: 3, tiles, stands });
    for (let n = 0, first = 0; n < 1200; n++) {
      if (n === 600 && tells) batch.changes();
      const one = batch.next(first, tiles - first, perTile, ESTIMATE), steps1 = n < 600 ? MOST_STEPS / dearer : MOST_STEPS, took = worlds ? steps1 * (1 + one.count * perTile / LANES) : one.count * perTile * steps1;
      first = (first + one.count) % tiles;
      steps.push(took);
      counts.push(one.count);
      waiting.push({ sent: one, ms: took * STEP_MS });
      if (waiting.length > 3) { const done = waiting.shift()!; batch.told(done.sent, done.sent.passes.map(({ count }) => done.ms * count / done.sent.count)); }
    }
    // source: OURS, a batch that holds the whole frame, or as many rays as a moving eye may have, can be no larger
    const paced = (at: number) => Math.max(...counts.slice(at - 9, at + 1)) >= .9 * Math.min(tiles, stands ? Infinity : ESTIMATE / perTile) ? Infinity : steps[at]! / GUARD_STEPS;
    return { share: Math.max(...steps.slice(600)) / GUARD_STEPS, before: paced(599), after: paced(1199) };
  };
  it.each([['a galaxy', false, true], ['a galaxy and an eye that moves', false, false], ['a world', true, true], ['a world and an eye that moves', true, false]])('no batch before %s holds more steps than three fifths of what the guard allows, and the pace comes back', (_, worlds, stands) => {
    for (const dearer of [2, 5, 10, DEARER]) {
      const { share, before, after } = sent(worlds, stands, true, dearer);
      expect(before, `${dearer} times`).toBeGreaterThan(.05);
      expect(share, `${dearer} times`).toBeLessThanOrEqual(.6);
      expect(after, `${dearer} times`).toBeGreaterThan(.1);
    }
  });
  it('breaks where nobody tells of the change', () => { expect(sent(false, true, false).share).toBeGreaterThan(1); });
});

describe('where a batch waits for one long ray and a thousand take as long', () => {
  // source: MEASURED, Earth from space at 1920 x 1080 (2 January 2027), 15 rays took 27 ms for a minute and a half
  const tiles = 8160, waitMs = 27, rayMs = .0004;
  const fly = (batch: TileBatch, frames: number, waiting: { sent: SentTiles; each: number[] }[] = [], dearer = 1) => {
    let first = 0, rays = 0, worst = 0;
    for (let frame = 0; frame < frames; frame++) {
      batch.comes({ fineness: 0, tiles, stands: true });
      const sent = batch.next(first, tiles - first, 1, ESTIMATE), each = sent.passes.map(({ count }) => waitMs + dearer * rayMs * count);
      worst = Math.max(worst, each.reduce((a, b) => a + b, 0));
      rays += sent.count;
      first = (first + sent.count) % tiles;
      waiting.push({ sent, each });
      if (waiting.length > 3) { const done = waiting.shift()!; batch.told(done.sent, done.each); }
    }
    return { rays, worst };
  };
  const beside = () => { const batch = new TileBatch(true); batch.open('Earth', true, true); return batch; };

  it('has a ray in each tile within sixty frames', () => {
    const { rays, worst } = fly(beside(), 60);
    expect(rays).toBeGreaterThan(tiles);
    expect(worst).toBeLessThanOrEqual(BATCH_LATE_MS);
  });

  it('begins where its wait allows after a change of tables, and no longer at the floor', () => {
    const batch = beside(), waiting: { sent: SentTiles; each: number[] }[] = [];
    fly(batch, 120, waiting);
    batch.changes();
    const { rays, worst } = fly(batch, 12, waiting, DEARER);
    expect(rays).toBeGreaterThan(tiles / 4);
    expect(worst).toBeLessThanOrEqual(BATCH_LATE_MS);
  });
});

describe('where one tile of sixteen rays waits for its longest', () => {
  // source: MEASURED, Mars from space at 1920 x 1080 (2 January 2027), a tile at stride 4 took 9 ms, and for 400 frames one tile went out at a time; OURS, one tile in forty waits three times as long
  const tiles = 8160, perTile = 16, rayMs = .0004;
  const fly = (frames: number, tileMs: (place: number) => number) => {
    const batch = new TileBatch(true), waiting: { sent: SentTiles; each: number[] }[] = [];
    batch.open('Mars', true, true);
    let first = 0, done = 0, worst = 0;
    for (let frame = 0; frame < frames; frame++) {
      batch.comes({ fineness: 2, tiles, stands: true });
      const sent = batch.next(first, tiles - first, perTile, ESTIMATE);
      const each = sent.passes.map(pass => Math.max(...Array.from({ length: pass.count }, (_, i) => tileMs(pass.first + i))) + rayMs * perTile * pass.count);
      worst = Math.max(worst, each.reduce((a, b) => a + b, 0));
      done += sent.count;
      first = (first + sent.count) % tiles;
      waiting.push({ sent, each });
      if (waiting.length > 3) { const old = waiting.shift()!; batch.told(old.sent, old.each); }
    }
    return { done, worst };
  };

  it('has sent every tile within two hundred frames, where one at a time takes eight thousand', () => {
    const { done, worst } = fly(200, () => 9);
    expect(done).toBeGreaterThan(tiles);
    expect(worst).toBeLessThanOrEqual(BATCH_LATE_MS);
  });
  it('and where some tiles wait three times as long', () => {
    const { done, worst } = fly(200, place => place % 40 === 7 ? 27 : 9);
    expect(done).toBeGreaterThan(tiles);
    expect(worst).toBeLessThanOrEqual(BATCH_LATE_MS);
  });
});

// source: OURS, the coordinator's ask of 2 January 2027: no state may be left from which the law tries no other size
describe.each([1, 16])('from every start, at %i rays a tile', perTile => {
  const tiles = 8160, starts = [1, 15, 16, 64, 1024], waits = [0, 9, 27, 60], rayMs = [.0004, .05, .5];
  const cases = starts.flatMap(start => waits.flatMap(waitMs => rayMs.flatMap(each => [false, true].map(changes => [start, waitMs, each, changes] as const))));
  it.each(cases)('%i rays, a wait of %d ms and %d ms a ray, other tables: %s', (start, waitMs, ray, changes) => {
    const batch = new TileBatch(true), waiting: { sent: SentTiles; each: number[] }[] = [], sizes: number[] = [], took: number[] = [];
    const took1 = (count: number) => waitMs + ray * perTile * count;
    batch.open('here', true, true);
    batch.comes({ fineness: 2, tiles, stands: true });
    for (let i = 0; i < 20; i++) {
      const count = Math.max(1, Math.round(start / perTile));
      batch.told({ ...batch.next(0, count, perTile, ESTIMATE), count, rays: count * perTile }, [took1(count)]);
    }
    if (changes) batch.changes();
    let first = 0;
    for (let frame = 0; frame < 60; frame++) {
      batch.comes({ fineness: 2, tiles, stands: true });
      const sent = batch.next(first, tiles - first, perTile, ESTIMATE), each = sent.passes.map(({ count }) => took1(count));
      sizes.push(sent.count);
      took.push(each.reduce((a, b) => a + b, 0));
      first = (first + sent.count) % tiles;
      waiting.push({ sent, each });
      if (waiting.length > 3) { const old = waiting.shift()!; batch.told(old.sent, old.each); }
    }
    const held = batch.heldMs(perTile), late = Math.max(...took.slice(8)), most = Math.max(...sizes.slice(0, 20)), last = Math.max(...sizes.slice(40));
    if (held) { expect(2.1 * took1(Math.max(1, Math.min(...sizes.slice(-3))))).toBeGreaterThan(BATCH_LATE_MS); return; }
    expect(late).toBeLessThanOrEqual(BATCH_LATE_MS);
    expect(last === tiles || Math.max(...took.slice(40)) >= BATCH_LATE_MS / 10 && (last >= 8 * most || took1(2 * last) > BATCH_LATE_MS / 5), `${most} then ${last} tiles, ${Math.max(...took.slice(40))} ms`).toBe(true);
  });
});

// source: MEASURED, Earth from space on the chip (2 January 2027): a batch waited 22 ms for its longest ray, 15 rays went out at a time and each took 384 us; waters came fifteen times in two and a half minutes
describe('where a batch waits twenty milliseconds and a ray costs half a thousandth of one', () => {
  const waitMs = 20, rayMs = .0005, tiles = 8160, perTile = 16;
  const beside = () => { const batch = new TileBatch(true); batch.open('Earth', true, true); return batch; };
  const fly = (batch: TileBatch, batches: number, of = tiles) => {
    const waiting: { sent: SentTiles; each: number[] }[] = [], sizes: number[] = [];
    let first = 0, rays = 0, worst = 0;
    for (let n = 0; n < batches; n++) {
      batch.comes({ fineness: 2, tiles: of, stands: true });
      const sent = batch.next(first, of - first, perTile, ESTIMATE), each = sent.passes.map(({ count }) => waitMs + rayMs * perTile * count);
      worst = Math.max(worst, each.reduce((a, b) => a + b, 0));
      rays += sent.count * perTile; sizes.push(sent.count * perTile);
      first = (first + sent.count) % of;
      waiting.push({ sent, each });
      if (waiting.length > 3) { const old = waiting.shift()!; batch.told(old.sent, old.each); }
    }
    return { rays, worst, sizes };
  };
  it('has a ray in each of two million pixels within a hundred batches', () => {
    const { rays, worst } = fly(beside(), 100);
    expect(rays).toBeGreaterThan(1920 * 1080);
    expect(worst).toBeLessThanOrEqual(BATCH_LATE_MS);
  });
  it('begins no renewal small again, though many small places came before it', () => {
    const batch = beside();
    fly(batch, 100);
    for (let place = 1; place <= 15; place++) { batch.changes(); batch.open(`Earth/place ${place}`, true, true); fly(batch, 6, 2); batch.open('Earth', true, true); }
    batch.changes();
    batch.open('Earth/place 16', true, true);
    const { sizes, worst } = fly(batch, 12);
    expect(sizes[0]).toBeGreaterThan(1000);
    expect(sizes.at(-1)).toBeGreaterThan(10_000);
    expect(worst).toBeLessThanOrEqual(BATCH_LATE_MS);
  });
});

it.each([[24, 14], [33, 21], [47, 30], [80, 45], [100, 57]])('sends no frame of rays late beside a world at %i by %i tiles, where the rays of some tiles are long', (across, down) => {
  for (const chip of [giant, farGiant, ground]) expect(Math.max(...standing(besideWorld(chip), true, true, 3, { across, down }).batchMs)).toBeLessThanOrEqual(BATCH_LATE_MS + 5);
});

// source: MEASURED on the chip (2 January 2027), Mars with its air: 7,240 rays in 2,618 ms over 109 pictures, 20 to 500 a batch, where a batch of a few thousand had taken 24 ms; other tables came every thirty pictures, some as a place of their own, and a time came some three pictures after its batch. OURS, a ray in a hundred is twice as long as the rest, by chance: the law as it was flown read that as dear tiles and fell to 300 rays
describe('where a ray in a hundred is long by chance, in the order of the pictures of a flight', () => {
  const flight = (tiles: number, renamed: boolean, ownMs: number) => {
    const batch = new TileBatch(true), waiting: { sent: SentTiles; each: number[] }[] = [], sizes: number[] = [], took: number[] = [];
    let first = 0, seed = 7, name = 'Mars';
    const draw = () => (seed = seed * 48271 % 2147483647) / 2147483647, longest = (rays: number) => { let most = 0; for (let i = 0; i < rays; i++) most = Math.max(most, 6 + 9 * draw() ** 2 + (draw() < .01 ? 10 * draw() : 0)); return most; };
    const fly = (pictures: number, air: boolean) => {
      for (let n = 1; n <= pictures; n++) {
        if (air && n % 30 === 0) { batch.changes(); batch.open(n % 60 ? name : `${name}/place ${n}`, true, true); first = 0; }
        batch.comes({ fineness: 0, tiles, stands: true });
        const sent = batch.next(first, tiles - first, 1, ESTIMATE), each = sent.passes.map(({ count }) => air ? longest(count) + ownMs * count : .3 + .0003 * count);
        first = (first + sent.count) % tiles;
        sizes.push(sent.count);
        took.push(each.reduce((a, b) => a + b, 0));
        waiting.push({ sent, each });
        if (waiting.length > 3) { const old = waiting.shift()!; batch.told(old.sent, old.each); }
      }
    };
    batch.open(name, true, true);
    fly(40, false);
    sizes.length = took.length = 0;
    if (renamed) { name = 'Mars with air'; batch.open(name, true, true); waiting.length = 0; }
    fly(100, true);
    return { sizes, took, batch };
  };
  it.each([['under the same name', false], ['as another kind', true]] as const)('sends hundreds of thousands of rays within a hundred pictures, %s', (_, renamed) => {
    for (const ownMs of [.0005, .006]) {
      const { sizes, took } = flight(8160, renamed, ownMs);
      expect(sizes.reduce((a, b) => a + b, 0), `${ownMs} ms a ray`).toBeGreaterThan(250_000);
      expect(Math.max(...took.slice(4)), `${ownMs} ms a ray`).toBeLessThanOrEqual(GUARD_MS * .8);
    }
  });
  it('tells of the last twenty why each was of its size', () => {
    const { batch } = flight(8160, true, .0005);
    expect(batch.told20).toHaveLength(20);
    for (const { kind, rays, ms, why, counts } of batch.told20) expect([kind, why, counts].every(Boolean) && rays > 0 && ms > 0).toBe(true);
  });
});

it.each([1, 2, 5, 6, 10, 13, 20, 24, 25, 30, 45])('sends no more than fills the time and one long ray to a chip of a thousand lanes where every ray takes %i ms', longMs => {
  const tiles = 8160, batch = new TileBatch(true), waiting: { sent: SentTiles; each: number[] }[] = [], sizes: number[] = [];
  batch.open('Mars', true, true);
  for (let frame = 0, first = 0; frame < 60; frame++) {
    if (frame % 20 === 19) batch.changes();
    batch.comes({ fineness: 0, tiles, stands: true });
    const sent = batch.next(first, tiles - first, 1, ESTIMATE), each = sent.passes.map(({ count }) => longMs * Math.max(1, count / LANES));
    expect(each.reduce((a, b) => a + b, 0), `picture ${frame}, ${sent.count} rays`).toBeLessThanOrEqual(50 + longMs);
    sizes.push(sent.count);
    first = (first + sent.count) % tiles;
    waiting.push({ sent, each });
    if (waiting.length > 3) { const old = waiting.shift()!; batch.told(old.sent, old.each); }
  }
  expect(Math.max(...sizes)).toBeGreaterThanOrEqual(longMs <= 6 ? 8000 : longMs <= 25 ? 1024 : 256);
});

describe('what a kind of matter is', () => {
  const part = (id: string, hookId: number) => ({ id, hookId }), deep = [part('galaxies', 1), part('kept sky', 20)], drawn = (...parts: ReturnType<typeof part>[]) => [{ program: { parts } }];
  const galaxy = (n: number) => ({ hookId: 1, keys: [`galaxy/${n}/${'x'.repeat(4000)}`] }), air = { hookId: 2, keys: ['10/273>Mars>air', 'air-bands/1,2'] }, clouds = { hookId: 2, keys: [...air.keys, 'clouds/table/14', 'clouds/live/Mars'] }, water = { hookId: 3, keys: ['waters/corners'] };
  const programs = drawn(part('air', 2), part('waters', 3));
  it('is the same when a far galaxy changes its table or another comes, and short', () => {
    const one = matterKind([galaxy(1), clouds, water], deep, programs);
    expect(matterKind([galaxy(7), galaxy(8), water, clouds, clouds], deep, programs)).toBe(one);
    expect(one.length).toBeLessThan(80);
  });
  it('is another where air, its clouds or water come in, though their programs stood before them, and where a program becomes whole', () => {
    const kinds = [matterKind([galaxy(1)], deep, programs), matterKind([galaxy(1), air], deep, programs), matterKind([galaxy(1), clouds], deep, programs), matterKind([galaxy(1), clouds, water], deep, programs), matterKind([galaxy(1), clouds, water], deep, drawn(part('air without clouds', 2), part('waters', 3)))];
    expect(new Set(kinds).size).toBe(kinds.length);
  });
});

// source: MEASURED, the opening on the chip (2 January 2027): birth discs at .2 us a ray, then air and sea at 10 us under the same name, and the first batch of 8,160 rays took 104 ms; Mars: sweeps over pixels with and without rays by turns, and one batch of 130,560 took 139 ms
it('begins with 256 rays where air and sea come in, and sends no batch over its time though sweeps are cheap and dear by turns', () => {
  const batch = new TileBatch(true), waiting: { sent: SentTiles; each: number[] }[] = [], sizes: number[] = [], took: number[] = [], tiles = 8160;
  let first = 0;
  const fly = (pictures: number, price: (picture: number) => readonly [waitMs: number, rayMs: number], perTile = 1) => {
    for (let n = 0; n < pictures; n++) {
      batch.comes({ fineness: 0, tiles, stands: true });
      const sent = batch.next(first, tiles - first, perTile, ESTIMATE), [waitMs, rayMs] = price(n), each = sent.passes.map(({ count }) => waitMs + rayMs * count * perTile);
      first = (first + sent.count) % tiles;
      sizes.push(sent.rays);
      took.push(each.reduce((a, b) => a + b, 0));
      waiting.push({ sent, each });
      if (waiting.length > 3) { const old = waiting.shift()!; batch.told(old.sent, old.each); }
    }
  };
  batch.open('birth discs', true, true);
  fly(30, () => [.1, .0002]);
  batch.open('birth discs, air, waters/place 7', true, true);
  sizes.length = took.length = waiting.length = first = 0;
  fly(30, () => [5, .01]);
  expect(sizes[0]).toBe(256);
  expect(Math.max(...took)).toBeLessThanOrEqual(BATCH_LATE_MS);
  batch.open('Mars, air', true, true);
  sizes.length = took.length = waiting.length = first = 0;
  fly(200, n => n % 24 < 12 ? [8, .0015] : [1, .0002], 16);
  expect(Math.max(...took)).toBeLessThanOrEqual(BATCH_LATE_MS + 5);
  expect(Math.max(...sizes)).toBeGreaterThan(20_000);
  // another world of a kind that has been timed: what it learnt there is a guess here
  batch.open('birth discs', true, true);
  expect(batch.next(0, tiles, 16, ESTIMATE).rays).toBeLessThanOrEqual(130_560);
  batch.open('Mars, air', true, true);
  waiting.length = first = 0;
  took.length = 0;
  fly(30, () => [8, .01], 16);
  expect(Math.max(...took)).toBeLessThanOrEqual(BATCH_LATE_MS);
});

it('names a piece of work by its rays, its tiles and its matter, so that a guard that stops it says what it was', () => {
  const batch = new TileBatch(true);
  batch.open('earth', true, true, 'air, waters');
  const sent = batch.next(40, 400, 16, ESTIMATE), last = sent.passes.length - 1, { first, count } = sent.passes[last]!;
  const label = batchLabel('Compose light tiles', sent, last, 'planet-air/volume');
  expect(passName(label)).toBe('Compose light tiles');
  expect(['first light: plane', 'Resolve light radiance'].map(passName)).toEqual(['first light: plane', 'Resolve light radiance']);
  expect(label).toContain(`${16 * count} of ${sent.rays} rays, ${count} tiles from ${first}, 16 rays a tile`);
  expect(label).toContain('now planet-air/volume, of air, waters; the first of its kind');
});

describe('where a dear part of the picture comes back after many cheap batches', () => {
  const tiles = 8160, perTile = 4, waitMs = 9;
  const fly = (sweeps: readonly number[], stallMs = 0) => {
    const batch = new TileBatch(true), waiting: (readonly [SentTiles, readonly number[]])[] = [], took: number[][] = [];
    batch.open('earth', true, true);
    batch.comes({ fineness: 0, tiles, stands: true });
    let count = 0;
    for (const rayUs of sweeps) {
      const own: number[] = [];
      for (let first = 0; first < tiles;) {
        const sent = batch.next(first, tiles - first, perTile, ESTIMATE), each = sent.passes.map(({ count: some }) => waitMs + rayUs * perTile * some / 1000);
        own.push(...each);
        waiting.push([sent, count++ === 20 && stallMs ? each.map(ms => ms + stallMs) : each]);
        if (waiting.length > 3) batch.told(...waiting.shift()!);
        first += sent.count;
      }
      took.push(own);
    }
    return took;
  };
  const dear = 8, back = (cheap: number, sweeps: number) => fly([dear, dear, dear, ...Array<number>(sweeps).fill(cheap), dear, dear]);

  it.each([[2.6, 40], [.8, 40], [.8, 80], [2.6, 60]])('stays under the guard at %d us a ray for %i sweeps between', (cheap, sweeps) => {
    expect(Math.max(...back(cheap, sweeps).flat())).toBeLessThan(.9 * GUARD_MS);
  });

  it('takes no more than a third more batches for it', () => {
    expect(back(2.6, 40).flat().length).toBeLessThan(1.34 * fly([dear, dear, dear, ...Array<number>(40).fill(2.6)]).flat().length + 20);
  });

  it('does not stay dear for a batch that the machine held up', () => {
    const sweeps = Array<number>(30).fill(2.6);
    expect(fly(sweeps, 1000).slice(12).flat().length).toBeLessThan(1.1 * fly(sweeps).slice(12).flat().length + 1);
  });
});
