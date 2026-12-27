import { describe, expect, it } from 'vitest';
import { above, land, pieces, rise } from '../../../src/journey/fly';
import { HOME } from '../../../src/journey/known';
import { seams, stateAt, type AnyPiece, type Coast } from '../../../src/journey/record';
import { System } from '../../../src/journey/system';
import { flyby, transfer } from '../../../src/journey/orbits/transfer';
import { len, scale, sub } from '../../../src/journey/orbits/vec';

const sys = new System(HOME), DAY = 86400;
/** Largest gap between the speed given and the slope of the place, over all pieces. */
const honest = (p: AnyPiece[]) => { let w = 0; for (const x of p) for (let i = 1; i < 40; i++) { const t = x.t0 + (x.t1 - x.t0) * i / 40, h = Math.min(0.1, (x.t1 - x.t0) / 200), at = (s: number) => stateAt({ pieces: [x] }, s, sys); w = Math.max(w, len(sub(scale(sub(at(t + h).r, at(t - h).r), 1 / (2 * h)), at(t).v))); } return w; };
describe('pieces to ride', () => {
  const r = transfer(sys, { from: { world: 'earth', q: 6.9e6, pole: [0, 0, 1] }, to: { world: 'moon', q: 1.84e6, pole: [0, 0, 1] }, leave: 0, arrive: 3 * DAY, pole: [0, 0, 1] })!;
  it('orbit, burn, coast, reach, burn, orbit: no gap in place or speed', () => {
    const p = pieces(sys, r, 3000, 5000), s = seams({ pieces: p }, sys); expect(p.map(x => x.kind)).toEqual(['coast', 'burn', 'coast', 'coast', 'burn', 'coast']);
    expect(s.place).toBeLessThan(0.01); expect(s.speed).toBeLessThan(1e-4); expect(honest(p)).toBeLessThan(0.02);
  });
  it('goes on down to the ground and stands still there', () => {
    const p = pieces(sys, r, 3000, 5000), o = (p.at(-1) as Coast).path, l = land(sys, 'moon', o, r.legs.at(-1)!.t1 + 4000, 15000, 30), all = [...p.slice(0, -1), { ...p.at(-1)!, t1: l.pieces[0]!.t0 } as Coast, ...l.pieces], s = seams({ pieces: all }, sys);
    expect(s.place).toBeLessThan(0.1); expect(s.speed).toBeLessThan(0.01); expect(honest(all)).toBeLessThan(0.02);
    const e = stateAt({ pieces: all }, l.t, sys), g = sys.spot('moon', l.lat, l.lon, 30, l.t); expect(len(sub(e.r, g.r))).toBeLessThan(0.01); expect(len(sub(e.v, g.v))).toBeLessThan(1e-3);
    const last = l.pieces.at(-1)!; for (let i = 0; i <= 200; i++) expect(len(stateAt({ pieces: [last] }, last.t0 + (last.t1 - last.t0) * i / 200, sys).r)).toBeGreaterThan(1.7374e6 + 29);
  });
  it('rises from a chosen site into its orbit', () => {
    const o = above(sys, 'earth', 0.5, 1, 0.3, 4e5, 9000), u = rise(sys, 'earth', o, 9000, 2); expect(o.e).toBeLessThan(1e-3); expect(u.lat).toBeCloseTo(0.5, 3); expect(u.lon).toBeCloseTo(1, 3);
    const s = seams({ pieces: [...u.pieces, { kind: 'coast', frame: 'earth', path: o, t0: 9000, t1: 10000 } as Coast] }, sys); expect(s.place).toBeLessThan(0.01); expect(s.speed).toBeLessThan(1e-3);
  });
  it('a slingshot leaves no jump, whatever it missed by', () => {
    for (let b = 2.8; b < 4; b += 0.2) { const f = flyby(sys, { from: { world: 'earth', q: 6.556e6, pole: [0, 0, 1] }, to: { world: 'earth', q: 6.5e6, pole: [0, 0, -1] }, via: 'moon', at: 3 * DAY, lowest: 1.75e6, leave: 0, arrive: (3 + b) * DAY, pole: [0, 0, 1] }); if (!f) continue; const s = seams({ pieces: pieces(sys, f, 100, 100) }, sys); expect(s.place).toBeLessThan(1); expect(s.speed).toBeLessThan(0.05); }
  });
});
