/** The two films of the relativity study by the clock, against its own program (tools/lens/truth_films.py); the bubble at any speed against the ray itself. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { bubbleRow, bubbleTable, fallFilm, fallLasts, played, SPEEDS, speedOf, tripSpeeds } from '../../../src/photometric/lens/films';
import { warpRay } from '../../../src/photometric/lens/flight';
import { LENS_PLACES } from '../../../src/photometric/lens/places';
import { begun, type Bent } from '../../../src/photometric/lens/scene';

const old = JSON.parse(readFileSync(new URL('./films.json', import.meta.url), 'utf8')) as Record<'round' | 'spin' | 'trip', number[][]>, bent = (id: string) => LENS_PLACES.find(p => p.id === id)!.bent, off = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((x, i) => Math.abs(x - b[i]!)));
it('a fall goes and looks as the old films', () => { for (const [id, way] of [['fall-film', 'round'], ['fall-film-starving', 'round'], ['fall-film-fed', 'spin']] as const) { const b = bent(id) as Extract<Bent, { kind: 'fall' }>; old[way].forEach((o, i) => { const f = fallFilm(b, i / 59 * fallLasts(b)); expect(Math.abs(f.r / o[0]! - 1)).toBeLessThan(1e-9); expect(off(f.toward, o.slice(1)), `${id} ${i}`).toBeLessThan(1e-5); }); } });
it('a trip has the old speeds, and draws a flight or a bubble', () => {
  old.trip.forEach((o, i) => { const t = tripSpeeds(32 * i / 59); expect(off([t.rocket, t.bubble], o)).toBeLessThan(1e-9); });
  const b = bent('rocket-to-bubble-0'); expect(played(b, 5).kind).toBe('flight'); expect(played(b, 20)).toMatchObject({ kind: 'warp' }); expect(played(b, 40)).toMatchObject({ kind: 'flight', beta: [0, 0, 0] }); expect(begun(b, 3n)).toMatchObject({ at: '3' }); expect(played(bent('warp-2'), 9)).toBe(bent('warp-2'));
});
it('tables between speeds are the ray traced there', () => {
  const speeds = [.004, .3, .97, 1.4, 3.3, 8.7], rows: Float32Array[] = []; for (const v of speeds) { const k = Math.min(SPEEDS - 2, Math.floor((v / 10) ** (1 / 1.6) * (SPEEDS - 1))); for (const q of [k, k + 1]) rows[q] ??= bubbleRow(speedOf(q)); }
  for (const v of speeds) { const t = bubbleTable(rows, v); let way = 0, dim = 0, g = 0, fate = 0; for (let i = 3; i < 1024; i += 17) { const a = Math.PI * i / 1023, o = warpRay([Math.cos(a), Math.sin(a), 0], v), dark = o.g < 1e-3; if (dark !== (t[2 * i + 1] === 0)) { if (Math.max(o.g, t[2 * i + 1]!) > .1) fate++; continue; } if (dark) continue; const d = Math.abs(Math.atan2(o.dir[1], o.dir[0]) - t[2 * i]!); if (o.g > .3) way = Math.max(way, d); else dim = Math.max(dim, d); /* under a hundredth of its light is left there: g to the fourth */ g = Math.max(g, Math.abs(o.g - t[2 * i + 1]!)); }
    console.log('bubble', v, 'way', way.toExponential(1), 'at the dark edge', dim.toExponential(1), 'g', g.toExponential(1), 'other fate', fate); expect(way).toBeLessThan(2e-3); expect(dim).toBeLessThan(.06); expect(g).toBeLessThan(.02); expect(fate).toBe(0); }
}, 60000);
