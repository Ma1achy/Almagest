import { expect, it } from 'vitest';
import { GREEN, GREY, WHITE } from '../../../src/ui/screen';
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
