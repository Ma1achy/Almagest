import { expect, it } from 'vitest';
import { GREEN, GREY, WHITE } from '../../../src/ui/screen';
import { fitsMap } from '../../../src/ui/chart';
import { rig } from './rig';

function begun(scene: string) { const r = rig(720, 450); r.m.attach(r.engine); r.engine.loadScene(scene); r.run(20); r.m.wake(); r.m.act('map'); r.run(20); r.engine.toStep(1); r.run(20); r.m.wake(); return r; }
/** Dots of a colour in a square about a place of the picture. */
const count = (r: ReturnType<typeof begun>, at: readonly number[], half: number, colour: number) => { const k = 720 / r.session.camera.width, x = Math.round(at[0]! * k), y = Math.round(at[1]! * k); let n = 0; for (let j = y - half; j <= y + half; j++) for (let i = x - half; i <= x + half; i++) if (i >= 0 && j >= 0 && i < 720 && j < 450 && r.dots.data[j * 720 + i] === colour) n++; return n; };
it('shows you as a ring', () => {
  const r = begun('system:1719'); r.draw(); const at = r.engine.project(r.engine.you()!)!; expect(count(r, at, 5, WHITE)).toBeGreaterThan(12);
});
it('draws the orbits of a made system from its record, and names what is chosen between green brackets', () => {
  const r = begun('system:1719'), ways = r.engine.systemMap()!.orbits; expect(ways.length).toBeGreaterThan(0); expect(r.engine.rings().map(x => x[0]).sort()).toEqual(ways.filter(o => o.kind === 'planet' || o.kind === 'star').map(o => o.name).sort());
  r.draw(); for (let i = 0; i < 12 && !r.engine.targets().find(t => t.id === r.m.mapPick?.id)?.at; i++) r.m.press('right');
  const t = r.engine.targets().find(x => x.id === r.m.mapPick?.id)!; expect(t.at).toBeTruthy(); r.draw(); expect(count(r, t.at!, 12, GREEN)).toBeGreaterThan(8);
});
it('has no orbits where the engine knows none', () => { const r = begun('two-suns'); expect(r.engine.systemMap()).toBeNull(); r.draw(); });
it('dots every orbit alike, however small it is drawn', () => {
  const r = begun('system:1719'); r.draw(); const k = 720 / r.session.camera.width;
  for (const o of r.engine.systemMap()!.orbits.filter(x => x.kind === 'planet')) {
    const way = o.points.map(p => r.engine.project(p)).map(p => p && [p[0] * k, p[1] * k]); if (way.some(p => !p || p[0]! < 2 || p[1]! < 2 || p[0]! > 717 || p[1]! > 440)) continue;
    let length = 0; for (let i = 1; i < way.length; i++) length += Math.hypot(way[i]![0]! - way[i - 1]![0]!, way[i]![1]! - way[i - 1]![1]!); if (length < 60) continue;
    const seen = new Set<number>(); for (const [i, p] of way.entries()) for (let u = 0; u < 1 && i; u += .05) { const x = Math.round(way[i - 1]![0]! + (p![0]! - way[i - 1]![0]!) * u), y = Math.round(way[i - 1]![1]! + (p![1]! - way[i - 1]![1]!) * u); if (r.dots.data[y * 720 + x] === GREY) seen.add(y * 720 + x); }
    expect(seen.size / length, o.name).toBeGreaterThan(.08); expect(seen.size / length, o.name).toBeLessThan(.4);
  }
});
it('leaves out a way so wide that it would cross the map as a straight line', () => {
  const r = begun('system:1719'), W = r.session.camera.width, ways = r.engine.systemMap()!.orbits.map(o => ({ o, way: o.points.map(p => { const q = r.engine.project(p); return q && [q[0], q[1]] as [number, number]; }) }));
  expect(ways.filter(x => x.o.kind === 'planet').every(x => fitsMap(x.way, W))).toBe(true);
  const suns = ways.filter(x => x.o.kind === 'star'); expect(suns.length).toBeGreaterThan(0); expect(suns.some(x => fitsMap(x.way, W))).toBe(false);
  // Every grey dot lies on the way of a planet or in the length bar.
  r.m.mapPick = null; r.m.rest(); r.draw(); const k = 720 / W, planets = ways.filter(x => x.o.kind === 'planet').flatMap(x => x.way.slice(1).flatMap((b, i) => Array.from({ length: 41 }, (_, j) => [(x.way[i]![0] + (b![0] - x.way[i]![0]) * j / 40) * k, (x.way[i]![1] + (b![1] - x.way[i]![1]) * j / 40) * k])));
  let far = 0; for (let y = 0; y < 400; y++) for (let x = 0; x < 720; x++) if (r.dots.data[y * 720 + x] === GREY && !planets.some(p => Math.hypot(p[0]! - x, p[1]! - y) < 2.5)) far++;
  expect(far).toBe(0);
});
it('has the words and signs of the drawing: what it is of, next, in or out, and the way back', () => {
  const r = begun('system:1719'), words = () => r.draw().zones.filter(z => z.id.startsWith('line-')).map(z => z.label), signs = () => r.draw().zones.filter(z => /^(mode|tool)-/.test(z.id)).map(z => z.id);
  expect(words()).toEqual(['Next', 'In', 'Back']); expect(signs()).toHaveLength(2); expect(signs()).toContain('tool-map');
  r.m.press('up'); r.run(20); r.m.wake(); expect(r.engine.mapStep).toBe(0); expect(r.m.state()[0]).not.toBe(''); expect(words()).toEqual(['Next', 'Out', 'Back']);
  r.m.press('down'); expect(r.engine.mapStep).toBe(1);
  r.m.ringUp(); expect(signs().length).toBeGreaterThan(8);
});
it('gives the length of its bar at the middle of the map', () => {
  for (const scene of ['system:1719', 'two-suns']) {
    const r = begun(scene), e = r.engine, suns = new Set(e.systemMap()?.orbits.filter(o => o.kind === 'star').map(o => o.name)), ways = e.rings().filter(x => !suns.has(x[0])).map(x => x[1]), way = ways[ways.length - 1]!, c = r.session.camera, across = (i: number) => { let far = 0; for (let k = 0; k < 48; k++) far = Math.max(far, Math.abs(i ? e.project(way(k / 24 * Math.PI))![0] - e.project(way((k / 24 + 1) * Math.PI))![0] : Math.hypot(...way(k / 24 * Math.PI).map((v, j) => v - way((k / 24 + 1) * Math.PI)[j]!)))); return far; };
    // The widest way's length in the picture, by the bar, is its length in space.
    const share = across(1) * e.perPixel() / across(0); expect(share, scene + ' ' + c.width).toBeGreaterThan(.85); expect(share, scene).toBeLessThan(1.2);
  }
});
