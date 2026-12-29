import { describe, expect, it } from 'vitest';
import { defaultCamera, type CameraState } from '../../src/rosse-core/camera';
import type { Disc } from '../../src/photometric/volume/closure';
import { aim, EDGE, eyeOf, lasts, LAYER_DEFAULTS as O, layerJoins, parts, renew, texels, TILE, viewOf, wear, type Cell, type Guess, type Layer } from '../../src/photometric/volume/layers';

const W = 3024, H = 1890, disc = (scale = 1): Disc => ({ rotation: [1, 0, 0, 0, 1, 0, 0, 0, 1], scale, centre: [0, 0, 0] });
const cam = (incl: number, n = 0, zoom = 1): CameraState => Object.assign(defaultCamera(W, H), { width: W, height: H, inclDeg: incl, azDeg: 30 + n / 6, zoom });

describe('layers of a stored galaxy', () => {
  it('takes many layers where parallax is large and one where there is none, by one rule', () => {
    const n = (c: CameraState, d = disc()) => layerJoins(c, [d]).cuts.length + 1;
    expect(n(cam(90))).toBeGreaterThan(5);
    expect(n(cam(0))).toBeLessThan(4);
    expect(n(cam(90, 0, 3))).toBe(8);
    expect(n(cam(90, 0, 0.02))).toBe(1);
    expect(n(cam(90), disc(0.02))).toBe(1);
  });
  it('joins at planes across the view, front first', () => {
    const c = cam(90), { plane, cuts } = layerJoins(c, [disc()]), eye = eyeOf(c).at, D = Math.hypot(...eye);
    plane.forEach((x, i) => expect(x).toBeCloseTo(eye[i]! / D, 9));
    for (let i = 1; i < cuts.length; i++) expect(cuts[i]!).toBeLessThan(cuts[i - 1]!);
    expect(cuts[0]!).toBeLessThan(D);
  });
  it('maps texels to space and back, for any window', () => {
    const v = viewOf(cam(70), [-20, 13], 0.9);
    for (const s of [-3, 0, 2]) { const p = v.point(100, 217, s), t = v.texel(p); expect(t[0]).toBeCloseTo(100, 6); expect(t[1]).toBeCloseTo(217, 6); expect(v.along(p)).toBeCloseTo(s, 9); }
  });
  it('measures how far a thing before the tile\'s own depth slides against it', () => {
    const a = cam(90), b = cam(90, 12), p = [0.3, 0.2, 0], from = eyeOf(a), eye = eyeOf(b), way = from.at.map((x, i) => x - p[i]!), m = Math.hypot(...way);
    const c: Cell = { p, spread: 0.01, from, moves: 0, loss: 0, cost: 1 }, front = p.map((x, i) => x + 0.01 * way[i]! / m), v = viewOf(b), u = v.texel(p), w = v.texel(front);
    expect(wear(c, eye, O) * O.wear).toBeCloseTo(Math.hypot(u[0] - w[0], u[1] - w[1]), 1);
    expect(wear(c, from, O)).toBe(0);
    expect(wear(c, eyeOf({ ...a, zoom: a.zoom * Math.exp(O.zoom) }), O)).toBeCloseTo(1, 6);
  });
  it('gives light of layers a tile does not store to the nearest it does', () => {
    expect(parts([0, 1, 2], 3)).toEqual([0, 1, 2, 3]);
    expect(parts([2], 8)).toEqual([0, 8]);
    expect(parts([1, 4], 8)).toEqual([0, 3, 8]);
    expect(parts([], 8)).toEqual([]);
  });

  const grid: [number, number] = [Math.ceil(W / 2 / TILE), Math.ceil(H / 2 / TILE)], S = 3, middles = [-1, 0, 1], spans = middles.map((m): [number, number] => [m - 0.5, m + 0.5]), held = () => true;
  const full: Guess = (k, x, y) => ({ p: viewOf(cam(90)).point(x * TILE + 15.5, y * TILE + 15.5, middles[k]!), spread: x < 6 ? 0.5 : 0.01, from: eyeOf(cam(90)), moves: 0, loss: 0, cost: 100 });
  const first = renew(null, viewOf(cam(90)), grid, spans, [eyeOf(cam(90))], full, { move: 1 });
  it('marches a first picture whole, each layer of each tile once', () => {
    const seen = first.rows.flatMap(r => r.marches.flatMap(m => m.layers.map(k => [k, m.x, m.y].join())));
    expect(seen.length).toBe(S * grid[0] * grid[1]); expect(new Set(seen).size).toBe(seen.length);
    for (const m of first.rows.flatMap(r => r.marches)) { expect(m.sides).toBe(0); expect(m.joins).toEqual([0, 1, 2, 3]); }
  });
  it('moves what is still good, and marches the rest with strips towards it', () => {
    const c = cam(90, 6), was = { layers: first.layers, view: viewOf(cam(90)), held }, next = renew(was, viewOf(c), grid, spans, [eyeOf(c)], full, { move: 1 });
    const marches = next.rows.flatMap(r => r.marches), moves = next.rows.flatMap(r => r.moves);
    expect(next.marched).toBeGreaterThan(0); expect(next.marched).toBeLessThan(first.marched / 2);
    // Every tile of every layer's rectangle is put together once, after the marches of the row below it.
    expect(moves.length).toBe(next.layers.reduce((a, l) => a + l.w * l.h, 0));
    next.rows.forEach((r, y) => { for (const m of r.marches) expect(m.y).toBe(y); for (const m of r.moves) expect(m.y).toBe(y - 1); });
    const fresh = new Set(marches.flatMap(m => m.layers.map(k => [k, m.x, m.y].join())));
    for (const m of moves) {
      expect((m.flags & 1) === 1).toBe(fresh.has([m.layer, m.x, m.y].join()));
      expect((m.flags & 32) !== 0).toBe(fresh.has([m.layer, m.x + 1, m.y].join())); // the tile to the right: bit 5
    }
    // A moved tile beside a marched one finds the strip it fades into.
    for (const m of moves) if (!(m.flags & 1) && m.flags & 32) expect(marches.some(q => q.x === m.x + 1 && q.y === m.y && q.layers.includes(m.layer) && q.sides & 16)).toBe(true);
  });
  it('marches a tile again after its last move', () => {
    let was: { layers: readonly Layer[]; view: ReturnType<typeof viewOf>; held: () => boolean } = { layers: first.layers, view: viewOf(cam(90)), held };
    const quiet = (l: Layer): Layer => ({ ...l, cells: l.cells.map(c => c && { ...c, spread: 0 }) }), shares: number[] = [];
    was.layers = was.layers.map(quiet);
    for (let i = 1; i <= 4; i++) { const v = viewOf(cam(90, i / 100)), r = renew(was, v, grid, spans, [v.eye], full, { move: 1 }); shares.push(r.marched / first.marched); was = { layers: r.layers.map(quiet), view: v, held }; }
    expect(shares.slice(0, 3)).toEqual([0, 0, 0]); expect(shares[3]).toBeCloseTo(1, 6);
  });
  it('marches what the old picture did not hold', () => {
    const v = viewOf(cam(90)), r = renew({ layers: first.layers, view: v, held: x => x < W / 4 }, v, grid, spans, [v.eye], full, { move: 1 });
    for (const m of r.rows.flatMap(q => q.marches)) expect((m.x + 1) * TILE).toBeGreaterThan(W / 4);
    expect(r.marched).toBeGreaterThan(0);
  });
  it('counts the strips of a marched tile', () => {
    expect(texels(0)).toBe(TILE ** 2); expect(texels(510)).toBe((TILE + 2 * EDGE) ** 2);
  });
  it('renews when the share allowed is spent, for an eye as far ahead', () => {
    const cells = first.layers.flatMap(l => l.cells.filter((c): c is Cell => !!c)).map(c => ({ ...c, spread: 0.02 })), ahead = (n: number) => eyeOf(cam(90, n)), due = lasts(cells, ahead, 200, O), to = aim(cells, ahead, due, 200, O);
    expect(due).toBeGreaterThan(1); expect(to - due).toBeGreaterThan(1);
    expect(Math.abs(to - 2 * due)).toBeLessThanOrEqual(due); // a steady orbit: as long after as before
  });
});
