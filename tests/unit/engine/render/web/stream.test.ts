import { succeeded } from '../../../../../src/core/result';
import { nextTurn } from '../../../../../src/core/workers/turn';
import { recording } from '../gpu/recording';
import { valueOf } from '../../../names/value';
import { describe, expect, it, vi } from 'vitest';
import { universeFrame, UNIVERSE_CELL_PC, type FramePosition } from '../../../../../src/core/physics/frames/coordinates';
import { WebMarks } from '../../../../../src/engine/render/web/marks.gpu';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { emptyWebSelection, webLevel } from '../../../../../src/engine/render/level/web';
import type { WebTile } from '../../../../../src/engine/simulate/web/work';
import { MARK_STRIDE } from '../../../../../src/engine/render/web/cell-marks';
import { WebTree } from '../../../../../src/engine/render/web/tree';
import { cameraPlace, defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { type FlightFrames } from '../../../../../src/core/physics/frames/flight';
import { openAddress } from '../../../../../src/session/workers/address';
import { awayMpc, REACH, reachMpc, tileName, tilesRound, widthMpc } from '../../../../../src/session/web/reach';
import { EndlessWeb, type WebRule } from '../../../../../src/session/web/stream';
import { addressRow, keyOf, NOW, openCatalogue, webTileOf } from '../../../../../src/universe/catalogue/index';
import { LEAST } from '../../../../../src/universe/catalogue/hosts';
import { pickRows } from '../../../../../src/universe/catalogue/entries';
import { ENTRY_BYTES, type FarEntries, type LatticeCell, type Vec3 } from '../../../../../src/universe/interface';
import { placeEntry } from '../../../../../src/universe/time/light';
import { standsPerOctant } from '../../../../../src/universe/web/stands';
import { testRows } from '../../simulate/web/tiles';

const eye = (x: number, y = 0, z = 0): FramePosition => {
  const cell: Vec3 = [Math.floor(x), Math.floor(y), Math.floor(z)];
  return { frame: universeFrame(), cell, offset: [x - cell[0], y - cell[1], z - cell[2]] };
};

function rig(rule: WebRule = {}) {
  const waiting: { tile: LatticeCell; urgency: () => number; done(made: WebTile): void; signal: AbortSignal }[] = [];
  let made = 0;
  const web = new EndlessWeb((tile, signal, urgency) => new Promise(done => { waiting.push({ tile, urgency, done: made => done(succeeded(made)), signal }); }), () => {}, rule);
  async function make(many = Infinity) {
    let n = 0;
    while (n < many && waiting.length) {
      waiting.sort((a, b) => b.urgency() - a.urgency());
      const one = waiting.shift()!;
      if (one.signal.aborted) continue;
      one.done({ rows: testRows(one.tile), places: new Float32Array(24 * standsPerOctant(one.tile.level)) });
      n++; made++;
    }
    await null;
  }
  async function settle(at: FramePosition) {
    for (let i = 0; ; i++) {
      web.look(at);
      if (!web.coming) return;
      if (i > 2000) throw Error(`${web.coming} tiles never came`);
      await make();
    }
  }
  return { web, make, settle, waiting, get made() { return made; } };
}

const SMALL: WebRule = { reach: [1.5, 1.5, 1.5, 1.5, 1.5, 1.5, 2], hands: 64, perLook: 1e6 };
const places = (tree: WebTree) => {
  tree.ensureBuilt();
  const all: string[] = [];
  for (const root of tree.roots) for (const g of tree.galaxiesOf(tree.cellOf(root))) all.push(
    [tree.xMpc[g]! + tree.originCell[0], tree.yMpc[g]! + tree.originCell[1], tree.zMpc[g]! + tree.originCell[2]].map(v => v.toFixed(2)).join());
  return all.sort();
};
const tile = (level: number, x: number, y = 0, z = 0): LatticeCell => ({ level, cell: [x, y, z] });

describe('a tree that gains and loses tiles', () => {
  const tiles = [tile(12, 0), tile(12, 1), tile(12, 2, 3, 1), tile(9, 0), tile(6, 0), tile(10, -1, -1, -1), tile(11, 5)];
  const sums = (tree: WebTree) => {
    tree.ensureBuilt();
    return tree.nodes.map(n => `${n.level} ${n.cell} ${n.moments.count} ${n.radiusMpc.toFixed(4)} ${n.errorMpc.toFixed(4)}`).sort();
  };

  it('is after taking out as if it had never had them, and gives their room to later ones', () => {
    const tree = new WebTree(), fresh = new WebTree();
    for (const t of tiles) tree.addTile(t, testRows(t, 300));
    tree.ensureBuilt();
    tree.dropTile(tiles[1]!);
    tree.dropTile(tiles[4]!);
    for (const [i, t] of tiles.entries()) if (i !== 1 && i !== 4) fresh.addTile(t, testRows(t, 300));
    expect(sums(tree)).toEqual(sums(fresh));
    expect(places(tree)).toEqual(places(fresh));
    expect(tree.count).toBe(1500);
    const size = tree.held;
    for (let turn = 0; turn < 40; turn++) {
      const t = tiles[turn % tiles.length]!;
      tree.dropTile(t);
      tree.ensureBuilt();
      tree.addTile(t, testRows(t, 300));
      tree.ensureBuilt();
    }
    expect(tree.held.numbers).toBeLessThanOrEqual(2100);
    expect(tree.held.capacity).toBeLessThanOrEqual(Math.max(size.capacity, 4200));
    expect(tree.held.indices).toBeLessThan(2 * tree.held.nodes + 16);
  });

  it('holds a tile once, however often it comes, and takes what a second part of it adds', () => {
    const tree = new WebTree(), t = tiles[0]!, rows = testRows(t, 300), sent = new Set<number>(), space = { frame: universeFrame(), cell: [0, 0, 0] as Vec3 };
    const draw = () => {
      const selection = emptyWebSelection(), level = webLevel({ tree, space, camera: defaultCamera(320, 240), selection, sent });
      const out = new FlatScene();
      for (const root of tree.roots) level.flat(tree.cellOf(root), undefined as never, out, 0, 0);
      return { ...selection.finish!()!, galaxies: selection.standsFor };
    };
    tree.addTile(t, pickRows(rows, [...Array(200).keys()]));
    tree.addTile(t, rows);
    expect(tree.count).toBe(300);
    const first = draw(), held = places(tree);
    tree.addTile(t, rows);
    expect([tree.count, tree.deliveries]).toEqual([300, 3]);
    expect(places(tree)).toEqual(held);
    const again = draw();
    expect([again.galaxies, again.spans, again.drawn]).toEqual([first.galaxies, undefined, first.drawn]);
    tree.dropTile(t);
    expect(tree.count).toBe(0);
  });

  it('knows each galaxy’s address after others went', () => {
    const tree = new WebTree();
    for (const t of tiles) tree.addTile(t, testRows(t, 50));
    tree.dropTile(tiles[0]!);
    tree.addTile(tile(8, 0), testRows(tile(8, 0), 20));
    tree.ensureBuilt();
    for (const root of tree.roots) for (const g of tree.galaxiesOf(tree.cellOf(root))) {
      const row = tree.addressOf(g)!;
      // source: web-tiles.ts, the address names the lattice cell the galaxy is in
      expect(Math.floor((tree.xMpc[g]! + tree.originCell[0]) * 2 ** row[0]! / 512 + 1e-4)).toBeGreaterThanOrEqual(row[1]!);
    }
  });

  it('keeps places exact when they are counted from far off', () => {
    const far = 100_000_000, t = tile(12, far / 8), tree = new WebTree();
    tree.addTile(t, testRows(t, 40));
    tree.rebase([far, 0, 0]);
    tree.ensureBuilt();
    const rows = testRows(t, 40), want = Array.from({ length: 40 }, (_, i) => new DataView(rows.gpu).getInt32(64 * i, true) - far + rows.offset[3 * i]!);
    const got = tree.roots.flatMap(root => Array.from(tree.galaxiesOf(tree.cellOf(root)), g => tree.xMpc[g]!));
    expect(got).toHaveLength(40);
    want.sort((a, b) => a - b);
    got.sort((a, b) => a - b).forEach((x, i) => expect(x).toBeCloseTo(want[i]!, 5));
  });

  it('keeps two marks a parsec apart before and after rebasing the web', () => {
    const farMpc = 1500, tree = new WebTree([0, 0, 0], UNIVERSE_CELL_PC);
    const key = tile(12, Math.floor(farMpc / 8)), rows = testRows(key, 2), packed = new DataView(rows.gpu);
    for (let i = 0; i < rows.count; i++) {
      const offset: Vec3 = [(i + 1) / UNIVERSE_CELL_PC, 0, 0];
      rows.offset.set(offset, 3 * i);
      valueOf(placeEntry(packed, i * ENTRY_BYTES, [farMpc, 0, 0], offset, 0, 1));
    }
    tree.addTile(key, rows);
    const markPositionsMpc = () => {
      tree.ensureBuilt();
      return tree.roots.flatMap(root => {
        const { words, markCount } = tree.marksFor(tree.cellOf(root), 0);
        const rows = new Float32Array(words.buffer);
        return Array.from({ length: markCount }, (_, i) => rows[i * MARK_STRIDE]! + rows[i * MARK_STRIDE + 4]!);
      }).sort((a, b) => a - b);
    };
    const [firstFar, secondFar] = markPositionsMpc();
    tree.rebase([farMpc, 0, 0]);
    const [firstNear, secondNear] = markPositionsMpc();
    expect((secondNear! - firstNear!) * UNIVERSE_CELL_PC).toBeCloseTo(1, 5);
    expect((secondFar! - firstFar!) * UNIVERSE_CELL_PC).toBeCloseTo(1, 5);
  });

  it('sends again what has changed, and tells the page to drop all when it holds too many', () => {
    const tree = new WebTree(), sent = new Set<number>(), space = { frame: universeFrame(), cell: [0, 0, 0] as Vec3 };
    tree.addTile(tiles[0]!, testRows(tiles[0]!, 10));
    tree.addTile(tile(12, 200), testRows(tile(12, 200), 10));
    const draw = () => {
      const selection = emptyWebSelection(), level = webLevel({ tree, space, camera: defaultCamera(320, 240), selection, sent });
      const out = new FlatScene();
      for (const root of tree.roots) level.flat(tree.cellOf(root), undefined as never, out, 0, 0);
      return selection.finish!()!;
    };
    const first = draw();
    expect(first.spans!.length).toBe(2 * tree.roots.length);
    expect(draw().spans).toBeUndefined();
    tree.addTile(tile(12, 0, 1), testRows(tile(12, 0, 1), 10));
    const after = draw();
    expect(after.spans!.length).toBeGreaterThanOrEqual(2);
    expect(after.anew).toBeUndefined();
    tree.noteSent(sent, 9_000_000, 20, false);
    const again = draw();
    expect(again.anew).toBe(true);
    expect(again.spans!.length).toBe(2 * tree.roots.length);
    expect(draw().anew).toBeUndefined();
  });

  it('reuses the sent rows when rebuilding a cell produces the same bytes', () => {
    const tree = new WebTree(), sent = new Set<number>(), space = { frame: universeFrame(), cell: [0, 0, 0] as Vec3 };
    const key = tiles[0]!, rows = testRows(key, 10);
    const draw = () => {
      const selection = emptyWebSelection(), level = webLevel({ tree, space, camera: defaultCamera(320, 240), selection, sent });
      const out = new FlatScene();
      level.flat(tree.cellOf(tree.roots[0]!), undefined as never, out, 0, 0);
      return selection.finish!()!;
    };
    tree.addTile(key, rows);
    const first = draw();
    tree.replaceTile(key, rows);
    const identical = draw();
    expect(identical.drawn).toEqual(first.drawn);
    expect(identical.spans).toBeUndefined();
    for (let i = 0; i < rows.offset.length; i += 3) rows.offset[i]! += 0.25;
    tree.replaceTile(key, rows);
    const changed = draw();
    expect(changed.spans).toEqual(first.spans);
    expect(changed.words).not.toEqual(first.words);
  });

  it('drops the page’s buffers when told', () => {
    vi.stubGlobal('GPUBufferUsage', { STORAGE: 1, COPY_DST: 2 });
    let held = 0;
    const device = { limits: { maxStorageBufferBindingSize: 1 << 27 }, queue: { writeBuffer() {} },
      createBuffer: ({ size }: { size: number }) => { held += size; return { size, destroy: () => { held -= size; } }; } };
    const catalogue = new WebMarks(recording<GPUDevice>(device));
    const draw = (slot: number, anew?: boolean) => catalogue.update({ spans: Uint32Array.of(slot, 1), words: new Uint32Array(12), drawn: Uint32Array.of(slot), anew }, 12);
    draw(2); draw(4);
    expect(held).toBe(96);
    draw(6, true);
    expect([held, catalogue.count]).toEqual([48, 1]);
  });
});

describe('the reach of tiles', () => {
  it('takes the fine near and the coarse far', () => {
    const all = tilesRound([[10, 20, 30]]);
    for (let level = 6; level <= 12; level++) {
      const far = Math.max(...all.filter(t => t.level === level).map(t => awayMpc(t, [10, 20, 30])));
      expect(far).toBeLessThanOrEqual(reachMpc(level));
      expect(far).toBeGreaterThan(reachMpc(level) - 1.8 * widthMpc(level));
    }
    expect(reachMpc(6)).toBeGreaterThan(1000);
    expect(REACH).toHaveLength(7);
  });
});

describe('what is late', () => {
  const looks = async (camera: CameraState, frames: FlightFrames, settledOnly: boolean) => {
    const { web, waiting, make } = rig({ hands: 1 }),
      order: LatticeCell[] = [],
      place = cameraPlace(camera, frames),
      about = camera.mode === 'fly' ? undefined : { frame: frames.scene, cell: [0, 0, 0] as Vec3, offset: [0, 0, 0] as Vec3 };
    web.look(place, { about, seen: { camera, frames } });
    const first = { late: web.late, coming: web.coming };
    for (let i = 0; settledOnly ? web.late : i < 60; i++) {
      order.push(...waiting.map(w => w.tile));
      await make();
      web.look(place, { about, seen: { camera, frames } });
      if (i > 3000) throw Error('Never settled');
    }
    return { web, order, first };
  };
  const wide = () => {
    const root = universeFrame(), at: FramePosition = { frame: root, cell: [40, 90, 70], offset: [0, 0, 0] };
    const camera: CameraState = { ...defaultCamera(1512, 945), mode: 'fly', fovYDeg: 60, flyPos: [4e7, 9e7, 7e7], place: { at, flyPos: [4e7, 9e7, 7e7] }, flyQuat: [0, 0, 0, 1] };
    return { camera, frames: { scene: root, known: [root] } };
  };

  it('reports zero pixels to the crew for tiles outside the view', () => {
    const { camera, frames } = wide();
    const { web, waiting } = rig({ hands: 128, reach: [1, 1, 1, 1, 1, 1, 1] });
    web.look(cameraPlace(camera, frames), { seen: { camera, frames } });
    const errors = waiting.map(tile => tile.urgency());
    expect(Math.max(...errors)).toBeGreaterThan(0);
    expect(Math.min(...errors)).toBe(0);
    web.destroy();
  });

  it('settles the first picture with a fiftieth of the tiles in reach, and the rest go on coming', async () => {
    const { opened: { frames } } = valueOf(await openAddress({ seed: 1, at: null }));
    const { web, first, order } = await looks(defaultCamera(1512, 945), frames, true);
    expect(first.coming).toBeGreaterThan(5000);
    expect(first.late).toBeGreaterThan(6);
    expect(order.length).toBeLessThan(100);
    expect(web.late).toBe(0);
    expect(web.coming).toBeGreaterThan(5000);
    web.destroy();
  });

  it('asks for what would be widest in the picture first, a parent before its children, and counts the tile one is in as late', async () => {
    const { camera, frames } = wide(), { web, order, first } = await looks(camera, frames, false);
    expect(first.late).toBeGreaterThan(7);
    expect(first.late).toBeLessThan(first.coming / 12);
    for (let level = 6; level <= 12; level++) expect(order.slice(0, 30).some(t => t.level === level && awayMpc(t, [40, 90, 70]) === 0)).toBe(true);
    for (const [i, t] of order.entries()) if (t.level > 6) expect(order.slice(0, i).some(o => o.level === t.level - 1 && o.cell.every((c, a) => c === Math.floor(t.cell[a]! / 2)))).toBe(true);
    const ahead = order.slice(20).filter(t => (t.cell[2] + .5) * widthMpc(t.level) < 70 + widthMpc(t.level));
    expect(ahead.length).toBe(order.length - 20);
    web.destroy();
  });
});

describe('the web flown through', () => {
  it('returns to the same synthetic web after a 2560 Mpc trip with settled tile counts within a fifth per step', async () => {
    const { web, settle } = rig(SMALL);
    await settle(eye(3, 5, 7));
    const start = places(web.tree), held = [...web.tilesHeld].map(tileName).sort();
    let last = web.tree.count, worst = 0;
    const step = async (at: FramePosition) => {
      await settle(at);
      worst = Math.max(worst, Math.abs(web.tree.count - last) / last);
      last = web.tree.count;
    };
    for (let x = 4; x <= 2560; x += 4) {
      await step(eye(3 + x, 5, 7));
      if (x % 256 === 0) expect([...web.tilesHeld].some(t => t.level === 6 && (t.cell[0] + 1) * 512 > 3 + x + 512)).toBe(true);
    }
    expect(Math.abs(web.tree.originCell[0])).toBeGreaterThan(1000);
    for (let y = 4; y <= 200; y += 4) await step(eye(2563, 5 + y, 7));
    for (let x = 2560; x >= 0; x -= 4) await step(eye(3 + x, 205, 7));
    for (let y = 196; y >= 0; y -= 4) await step(eye(3, 5 + y, 7));
    expect(worst).toBeLessThan(0.2);
    const wanted = new Set(tilesRound([[3, 5, 7]], SMALL.reach).map(t => t.name));
    expect([...web.tilesHeld].map(tileName).filter(n => wanted.has(n)).sort()).toEqual(held.filter(n => wanted.has(n)));
    for (const t of [...web.tilesHeld]) if (!wanted.has(tileName(t))) web.tree.dropTile(t);
    web.tree.rebase([0, 0, 0]);
    expect(places(web.tree)).toEqual(start);
  });

  it('jumps to 100 million Mpc and holds only the web there', async () => {
    const { web, settle, make } = rig(SMALL);
    await settle(eye(0));
    const before = web.tree.count;
    web.look(eye(1e8, 2, 3));
    await make(3);
    web.look(eye(1e8, 2, 3));
    expect([...web.tilesHeld].every(t => Math.abs((t.cell[0] + .5) * widthMpc(t.level) - 1e8) < 3000)).toBe(true);
    expect(web.tree.count).toBeGreaterThan(0);
    await settle(eye(1e8, 2, 3));
    expect(web.tree.originCell[0]).toBe(1e8);
    web.tree.ensureBuilt();
    for (const root of web.tree.roots) expect(Math.abs(root.midX)).toBeLessThan(3000);
    expect(web.tree.count).toBeGreaterThan(before / 2);
  });

  it('keeps coarse web round an eye that outruns the makers', async () => {
    const { web, make, settle } = rig(SMALL);
    await settle(eye(0));
    for (let x = 0; x < 6000; x += 40) {
      web.look(eye(x));
      await make(6);
      web.look(eye(x));
      web.tree.ensureBuilt();
      expect([...web.tilesHeld].some(t => t.level <= 8 && awayMpc(t, [x, 0, 0]) <= reachMpc(t.level, SMALL.reach))).toBe(true);
      expect(web.tree.count).toBeGreaterThan(0);
    }
  });

  it('holds no more after an hour of flight than after some minutes', async () => {
    const { web, settle } = rig({ reach: [1, 1, 1, 1, 1, 1, 1], hands: 64, perLook: 1e6 });
    const most = { galaxies: 0, numbers: 0, capacity: 0, tiles: 0, leaves: 0, nodes: 0, indices: 0, retired: 0, sent: 0, asked: 0 };
    let early: typeof most | undefined;
    for (let s = 0; s < 3600; s++) {
      const turn = s / 300;
      await settle(eye(4 * s, 150 * Math.sin(turn), 150 * Math.cos(turn)));
      web.tree.ensureBuilt();
      web.tree.sentMaskFor(web.sent);
      for (const root of web.tree.roots) web.sent.add(2 * root.index);
      const now = { ...web.tree.held, sent: web.sent.size, asked: web.tilesAsked };
      for (const key of Object.keys(most) as (keyof typeof most)[]) most[key] = Math.max(most[key], now[key]);
      if (s === 900) early = { ...most };
    }
    for (const key of ['galaxies', 'numbers', 'capacity', 'tiles', 'leaves', 'nodes', 'indices', 'sent'] as const)
      expect(most[key], key).toBeLessThanOrEqual(1.6 * early![key] + 16);
    expect(most.retired).toBeLessThanOrEqual(4 * most.indices + 2048);
  });

  it('asks again for what failed, and says why when it goes on failing', async () => {
    const at = eye(1, 1, 1), tried: string[] = [], wake = vi.fn();
    const deadlines: { waitMs: number; expiry: AbortController }[] = [];
    let nowMs = 0;
    const clock = vi.spyOn(performance, 'now').mockImplementation(() => nowMs);
    const timeout = vi.spyOn(AbortSignal, 'timeout').mockImplementation(waitMs => {
      const expiry = new AbortController();
      deadlines.push({ waitMs, expiry });
      return expiry.signal;
    });
    const web = new EndlessWeb(tile => {
      tried.push(tileName(tile));
      return Promise.reject(Error('no maker'));
    }, wake, { reach: [0], hands: 1 });
    try {
      web.look(at);
      await nextTurn();
      const first = tried[0]!;
      expect(first).toBeDefined();
      expect(web.late).toBeGreaterThan(0);
      for (const times of [1, 2]) {
        web.look(at);
        await nextTurn();
        expect(tried.filter(name => name === first)).toHaveLength(times);
        expect(deadlines.length).toBeGreaterThan(0);
        // source: engine/run/jobs/setbacks.ts, one second and then two; the catalogue of the tests before has a rest of its own under way
        const due = deadlines.filter(({ waitMs }) => Math.abs(waitMs - 1000 * times) < 50).at(-1)!;
        nowMs += due.waitMs;
        wake.mockClear();
        due.expiry.abort();
        expect(wake).toHaveBeenCalled();
        web.look(at);
        await nextTurn();
        expect(tried.filter(name => name === first)).toHaveLength(times + 1);
      }
      expect(web.faults).toContain(`web tile ${first}: Error: no maker (3 times, tried again)`);
    } finally {
      web.destroy();
      timeout.mockRestore();
      clock.mockRestore();
    }
  });
});

describe('a tile of the catalogue', () => {
  const bytes = (rows: FarEntries) => [rows.count, new Uint8Array(rows.gpu).join(), rows.offset.join(), rows.address.join(), rows.rank.join(), rows.name.join()].join('|');

  it('has the same bytes whatever was made before it, and is there 100 million Mpc out', () => {
    const a = openCatalogue({ seed: 1 }), b = openCatalogue({ seed: 1 });
    const near = tile(11, 4, 5, 6), other = tile(12, 30, 2, 2);
    const alone = a.tileRows(near);
    b.tileRows(other);
    b.tileRows(tile(9, 0, 0, 0));
    expect(alone.count).toBeGreaterThan(20);
    expect(bytes(b.tileRows(near))).toBe(bytes(alone));
    b.forget(true);
    expect(bytes(b.tileRows(near))).toBe(bytes(alone));
    const out = tile(12, 12_500_000, 0, 0), far = a.tileRows(out);
    expect(far.count).toBeGreaterThan(0);
    for (let i = 0; i < far.count; i++) expect(Math.abs(new DataView(far.gpu).getInt32(64 * i, true) - 1e8 - 4)).toBeLessThan(100);
  });

  it('has every galaxy of a region in one tile alone, the one its address and the mass of its halo name', () => {
    const sky = openCatalogue({ seed: 1 }), at = { cell: [150, 150, 150] as Vec3, offset: [0, 0, 0] as Vec3 };
    const all = sky.around(at, 6, NOW, LEAST[2]), tiles = new Map<string, Set<string>>(), held = new Map<string, number>();
    const name = (rows: FarEntries, i: number) => keyOf(addressRow(rows, i));
    expect(all.count).toBeGreaterThan(100);
    for (let i = 0; i < all.count; i++) {
      const { level, cell } = webTileOf(addressRow(all, i), all.rank[i]!), key = `${level}/${cell}`;
      if (!tiles.has(key)) {
        const rows = sky.tileRows({ level, cell }), names = new Set(Array.from({ length: rows.count }, (_, j) => name(rows, j)));
        tiles.set(key, names);
        for (const n of names) held.set(n, (held.get(n) ?? 0) + 1);
      }
      expect(tiles.get(key)!.has(name(all, i)), `${name(all, i)} in ${key}`).toBe(true);
    }
    expect(Math.max(...held.values())).toBe(1);
  });
});
