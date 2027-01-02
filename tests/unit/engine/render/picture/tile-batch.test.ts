import { describe, expect, it } from 'vitest';
import { weightOf } from '../../../../../src/engine/render/picture/tile-lists.gpu';
import { BATCH_LATE_MS, DEARER, finenessOf, FIRST_RAYS, liveRaysPerFrame, passesOf, raySweeps, raysPerTile, TileBatch, tileSpread, type SentTiles } from '../../../../../src/engine/render/picture/work-bounds';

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

/** The frames a standing eye waits until each pixel has its ray, and the longest of them. */
function standing(chip: Chip, worlds = false, volumes = true, late = 3, { across, down }: Size = large) {
  const batch = new TileBatch(true), tiles = across * down, spread = tileSpread(tiles, across), waiting: { told: SentTiles; ms: number }[] = [];
  batch.open('here', volumes, worlds);
  const cost = (i: number) => { const tile = i * spread % tiles; return chip.tileMs((tile % across + .5) / across, (Math.floor(tile / across) + .5) / down) / 16; };
  const batchMs: number[] = [];
  const sweeps = raySweeps(tiles, TILE_PX, 4, perTile => batch.room(perTile, ESTIMATE));
  let rays = 0;
  for (let phase = 0, first = 0; phase < sweeps.length;) {
    const sent: SentTiles[] = [];
    let ms = chip.baseMs, more = true;
    while (more && phase < sweeps.length) {
      const used = sent.reduce((sum, one) => sum + one.rays, 0);
      batch.comes({ fineness: finenessOf(sweeps[phase]!, 0), tiles, stands: true });
      if (sent.length && batch.leaves(16, ESTIMATE, sent) < used / 4) break;
      const { stride, share } = sweeps[phase]!, perTile = raysPerTile(TILE_PX, stride), one = batch.next(first, tiles - first, perTile, ESTIMATE, undefined, sent);
      sent.push(one);
      for (let i = first; i < first + one.count; i++) ms += cost(i) * perTile;
      rays += one.count * perTile * share;
      first += one.count;
      more = first === tiles && batch.timed;
      if (first === tiles) { first = 0; phase++; }
    }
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
      const { rays, batchMs } = standing(chip, worlds);
      expect(rays).toBe(2280 * 256);
      expect(Math.max(...batchMs)).toBeLessThanOrEqual(BATCH_LATE_MS + 5);
    }
  });
  it('has them within eighty frames beside a world where rays are cheap, though a pass waits for its slowest ray, and within twelve in an empty sky', () => {
    expect(standing(sky, false, false).batchMs.length).toBeLessThanOrEqual(12);
    expect(standing(wait, true).batchMs.length).toBeLessThanOrEqual(80);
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
      const each = sent.passes.map(pass => { let sum = wait; for (let i = pass.first; i < pass.first + pass.count; i++) sum += tileMs(i) * perTile / 16; return sum; });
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

it('sends no pass of more than thirty milliseconds beside a world, where a ray may take two', () => {
  const batch = new TileBatch(true), rayMs = 110 / 64, waiting: { sent: SentTiles; each: number[] }[] = [];
  batch.open('beside the giant', true, true);
  for (let first = 0; first < 510;) {
    const sent = batch.next(first, 510 - first, 1, ESTIMATE), each = sent.passes.map(({ count }) => count * rayMs);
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
    expect(batch.next(0, tiles, 1, ESTIMATE).rays, 'another program begins small').toBeLessThanOrEqual(16);
  }
});

it('begins small at a place beside a world of which nothing has been timed yet', () => {
  const batch = new TileBatch(true);
  batch.open('Earth', true, true);
  batch.open('Earth/place 1', true, true);
  batch.comes({ fineness: 0, tiles: 40, stands: true });
  expect(batch.next(0, 40, 1, ESTIMATE).rays).toBeLessThanOrEqual(16);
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
    const batch = new TileBatch(true), tiles = 2280, perTile = 16, steps: number[] = [], waiting: { sent: SentTiles; ms: number }[] = [];
    batch.open('the same bodies', true, worlds);
    batch.comes({ fineness: 3, tiles, stands });
    for (let n = 0, first = 0; n < 1200; n++) {
      if (n === 600 && tells) batch.changes();
      const one = batch.next(first, tiles - first, perTile, ESTIMATE), took = one.count * perTile * (n < 600 ? MOST_STEPS / dearer : MOST_STEPS);
      first = (first + one.count) % tiles;
      steps.push(took);
      waiting.push({ sent: one, ms: took * STEP_MS });
      if (waiting.length > 3) { const done = waiting.shift()!; batch.told(done.sent, done.sent.passes.map(({ count }) => done.ms * count / done.sent.count)); }
    }
    return { share: Math.max(...steps.slice(600)) / GUARD_STEPS, before: steps[599]! / GUARD_STEPS, after: steps.at(-1)! / GUARD_STEPS };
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

it.each([[24, 14], [33, 21], [47, 30], [80, 45], [100, 57]])('sends no frame of rays late beside a world at %i by %i tiles, where dear tiles add up', (across, down) => {
  for (const chip of [giant, farGiant, ground]) expect(Math.max(...standing(chip, true, true, 3, { across, down }).batchMs)).toBeLessThanOrEqual(BATCH_LATE_MS + 5);
});
