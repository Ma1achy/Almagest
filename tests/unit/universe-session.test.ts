import { describe, expect, it } from 'vitest';
import { defaultCamera, mat3ToQuat } from '../../src/core/camera';
import { ensureParamDefaults, makeDefaultObs } from '../../src/session/defaults';
import { FULL_PX, HOME, Universe, firstDepth, type Host } from '../../src/session/universe';
import { PRESETS } from '../../src/engine/config';
import type { ProceduralGalaxyParams } from '../../src/makers/galaxy/types';
import { entries, fake, KEPT, record } from './universe-fake';
import { pickRows } from '../../src/universe/catalogue';
import { between, keyOf, sceneSizes, spots, type Seen, type View } from '../../src/universe/sky';
import type { Cone, Place } from '../../src/universe/interface';
import { Shelf, type Room } from '../../src/engine/shelf';
import type { Call } from '../../src/universe/pool';

function host(): Host & { made: string[] } {
  const params = ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams), camera = { ...defaultCamera(640, 400), mode: 'fly' as const, flyPos: [0, -12, 5] as [number, number, number], flyQuat: mat3ToQuat([-1, 0, 0, 0, -5 / 13, -12 / 13, 0, -12 / 13, 5 / 13]), fovYDeg: 50 };
  const made: string[] = [];
  return { params, camera, obs: { ...makeDefaultObs(), redshiftZ: 0 }, qualityTier: 'desktop_96k', made, markDirty() {}, markModelDirty() { made.push(String(params.seed)); }, setCameraMode() {},
    renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' } } as never;
}
const until = async (u: Universe, done: () => boolean, most = 400) => { for (let i = 0; i < most && !done(); i++) { u.tick(0.05); await new Promise(r => setTimeout(r, 5)); } expect(done()).toBe(true); };
const apart = (a: Place, b: Place) => Math.hypot(...between(a, b));

describe('the scene among the galaxies of the catalogue', () => {
  it('keeps the real catalogue positions and finds the same largest visible neighbour as the sky', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open();
    expect(u.flatCatalogue()).toHaveLength(0);
    await until(u, () => u.last.count > 0);
    const positions = u.flatCatalogue();
    expect(u.flatCatalogue()).toBe(positions);
    const sky = u as unknown as { galaxies(): Seen[]; view(): View; unitKpc(): number };
    const list = sky.galaxies(), view = sky.view();
    const others = list.filter(s => s.key !== u.stage.key && s.fade);
    expect(others.length).toBeGreaterThan(0);
    expect(positions.length).toBe(3 * others.length);
    const home = list.find(s => s.key === u.stage.key)!;
    expect(positions[0]).toBeCloseTo((others[0]!.at[0] - home.at[0]) * 1000 / sky.unitKpc());
    const all = spots(view, list), visible = all.filter(s => s.seen.key !== u.stage.key).sort((a, b) => b.size - a.size);
    const sizes = sceneSizes(view, list, u.stage.key, 0);
    expect(sizes.ownPx).toEqual(all.find(s => s.seen.key === u.stage.key)?.size ?? 0);
    expect(sizes.best).toEqual(visible[0]?.seen.key ?? '');
    expect(sizes.bestPx).toEqual(visible[0]?.size ?? 0);
    u.close();
  });

  it('stays in its galaxy however the head is turned, with a satellite close by', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(); await until(u, () => u.last.count > 0);
    const inner = u as unknown as { galaxies(): Seen[]; listing: { galaxies: Seen[] }; unitKpc(): number; next: unknown; fetching: string; version: number };
    h.camera.flyPos = [8 / inner.unitKpc(), 0, 0];
    const home = inner.galaxies().find(s => s.key === u.stage.key)!, near = { ...home, key: '9/1/1/1/1', at: [home.at[0] + 0.03, home.at[1] + 0.03, home.at[2] + 0.02] as [number, number, number] };
    inner.listing.galaxies.push(near); inner.version++;
    let seen = 0;
    for (const tilt of [-1.2, 0, 1.2]) for (let i = 0; i < 24; i++) {
      const a = i * Math.PI / 12, c = Math.cos(a), s = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
      h.camera.flyQuat = mat3ToQuat([-s, c, 0, -c * st, -s * st, ct, c * ct, s * ct, st]);
      u.tick(0.05);
      seen += +u.targets(9).some(t => t.key === near.key);
      expect(u.stage.key).toBe(keyOf(HOME)); expect(u.empty).toBe(false); expect(inner.next).toBeNull(); expect(inner.fetching).toBe('');
    }
    expect(seen).toBeGreaterThan(0);
    // One fetched while the eye was elsewhere is let go when it is no longer the larger.
    inner.next = { ...u.stage, key: near.key, place: { ...u.stage.place, offset: u.stage.place.offset.map(x => x + 30000) } };
    u.tick(0.05); expect(inner.next).toBeNull(); expect(u.stage.key).toBe(keyOf(HOME));
    u.close();
  });

  it.each([1, 2, 3].map(i => [KEPT[i]!.what, KEPT[i]!] as const))('flies to the %s, makes it the scene, and folds the old one back', async (_, goal) => {
    const h = host(), u = new Universe(h, () => fake(), 1), key = keyOf(goal.at);
    await u.open();
    expect(h.renderer.universe).toBe(u); expect(u.stage.key).toBe(keyOf(HOME));
    await until(u, () => u.last.count > 0);
    const before = structuredClone(h.params), start = u.eye(), there = record(goal.at).place;
    await u.flyTo({ galaxy: goal.at });
    expect(u.travelling).toBe(true);
    let frames = 0, worst = 0, last = u.eye(), was = apart(last, there), stages = [u.stage.key];
    while (u.travelling && frames++ < 3000) {
      u.tick(0.05); await new Promise(r => setTimeout(r, 0));
      const now = u.eye(), left = apart(now, there);
      // Never back, and no step longer than the way still to go allows: a change of frame does not move the eye.
      expect(left).toBeLessThan(was + 1e-9); worst = Math.max(worst, apart(last, now) / Math.min(was, apart(start, last) + 0.05));
      if (stages.at(-1) !== u.stage.key) stages.push(u.stage.key);
      last = now; was = left;
    }
    expect(u.travelling).toBe(false); expect(worst).toBeLessThan(0.45);
    await until(u, () => u.stage.key === key && !u.empty);
    // What it passes close by may be drawn in full on the way.
    expect(stages[0]).toBe(keyOf(HOME)); expect(stages.at(-1)).toBe(key); expect(new Set(stages).size).toBe(stages.length);
    expect(h.params.ages).toBeDefined(); expect(h.obs.universeAt).toBe(key); expect(u.trouble).toBe('');
    const at = u.targets(1)[0]!;
    expect(at.key).toBe(key); expect(Math.abs(at.x - 320)).toBeLessThan(1); expect(Math.abs(at.y - 200)).toBeLessThan(1); expect(at.size).toBeGreaterThan(FULL_PX * 0.4);
    // Home is a row of the sky again, and coming back brings the very scene that was left.
    await u.flyTo({ galaxy: HOME });
    for (let i = 0; i < 3000 && u.travelling; i++) { u.tick(0.05); await new Promise(r => setTimeout(r, 0)); }
    await until(u, () => u.stage.key === keyOf(HOME) && !u.empty);
    expect(h.params).toEqual(before); expect(h.obs.universeAt).toBeUndefined();
    u.close(); expect(h.renderer.universe).toBeNull();
  });
  it('picks a galaxy of the sky by its picture, never the one drawn in full', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(); await until(u, () => u.last.count > 0);
    // Far back, with a wide lens, so that others stand in the picture too.
    h.camera.flyPos = [0, -1200 * 12 / 13, 1200 * 5 / 13]; h.camera.fovYDeg = 100;
    const all = u.targets(9), t = all.find(q => q.key !== keyOf(HOME))!;
    h.camera.flyPos = [0, -120 * 12 / 13, 120 * 5 / 13]; const own = u.targets(9).find(q => q.key === keyOf(HOME))!;
    expect(u.pick(own.x, own.y)?.key).not.toBe(own.key);
    h.camera.flyPos = [0, -1200 * 12 / 13, 1200 * 5 / 13];
    expect(u.pick(t.x, t.y)!.key).toBe(t.key); expect(u.pick(t.x, t.y)!.where).toEqual({ galaxy: KEPT.find(k => keyOf(k.at) === t.key)!.at });
    u.close();
  });
  it('draws nothing of a scene from far away, and shows it again near by', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(); await until(u, () => u.last.count > 0);
    const near = h.camera.flyPos!; expect(u.empty).toBe(false);
    h.camera.flyPos = [0, -1500, 0]; h.camera.flyQuat = mat3ToQuat([-1, 0, 0, 0, 0, -1, 0, -1, 0]); u.tick(0.05);
    expect(u.empty).toBe(true); expect(u.targets(9).some(t => t.key === keyOf(HOME))).toBe(true);
    h.camera.flyPos = near; u.tick(0.05); expect(u.empty).toBe(false);
    u.close();
  });
  it('takes no galaxy away on a turn, nor when the lens changes', async () => {
    const h = host(), asked: Call[] = [], u = new Universe(h, () => fake(asked), 1);
    await u.open(); await until(u, () => u.last.count > 0 && u.depth === Infinity || u.depth > 24, 2000);
    const listed = () => (u as unknown as { galaxies(): { key: string }[] }).galaxies().map(s => s.key).sort(), before = listed(), deep = u.last.magnitude; expect(before.length).toBeGreaterThan(2);
    const take = (u as unknown as { take(e: unknown, p: Place): void }).take.bind(u), none = pickRows(entries(), []);
    take(none, u.eye()); expect(listed()).toEqual(before);
    // A longer lens keeps the depth.
    const n = asked.length; h.camera.fovYDeg = (h.camera.fovYDeg ?? 40) / 3; u.tick(0.05); const cone = asked.slice(n).find(c => c.method === 'look')?.args[0] as Cone | undefined;
    expect(cone!.cut.magnitude).toBeGreaterThanOrEqual(deep);
    u.close();
  });
  it('asks less of a wide field than of a narrow one', () => {
    expect(firstDepth(0.9)).toBe(11); expect(firstDepth(0.01)).toBeGreaterThan(firstDepth(0.1)); expect(firstDepth(1e-5)).toBe(20);
  });
  it('opens a link at the galaxy it names, in its own axes', async () => {
    const h = host(), u = new Universe(h, () => fake(), 1);
    await u.open(keyOf(HOME));
    expect(u.stage.own).toBe(false); expect(u.stage.axes[2]).not.toEqual([0, 0, 1]);
    await expect(new Universe(host(), () => fake(), 1).open('9/1/2')).rejects.toThrow(RangeError);
    u.close();
  }, 60000);
  it('finds its tiles again at the next visit, on the one shelf and under the name of the build', async () => {
    const all = new Map<string, object>(), room: Room = { get: async n => all.get(n), put: async (n, made) => { all.set(n.name, made); }, touch: async () => {}, drop: async () => {}, notes: async () => [] };
    const visit = async (build: string) => {
      const asked: Call[] = [], shelf = new Shelf(room), u = new Universe(host(), () => { const p = fake(asked), post = p.postMessage.bind(p); return Object.assign(p, { postMessage(m: unknown) { const c = m as Call; if (c.method !== 'save') return post(m); asked.push(c); queueMicrotask(() => p.onmessage?.({ data: { id: c.id, value: Uint8Array.of(1, 2, 3).buffer } })); } }); }, 1);
      await u.remember(build, shelf); await (u as unknown as { keepTiles(): Promise<void> }).keepTiles(); await shelf.settled(); u.close();
      return asked.filter(c => c.method === 'load').map(c => [...new Uint8Array(c.args[0] as ArrayBuffer)]);
    };
    expect(await visit('one')).toEqual([]); expect(await visit('one')).toEqual([[1, 2, 3]]); expect(await visit('two')).toEqual([]);
    expect([...all.keys()].map(k => k.split('|')[0])).toEqual(['one', 'two']);
  });
});
