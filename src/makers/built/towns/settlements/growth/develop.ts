// source: cloud/settlements d2f53bc62 settlements/towns.ts
import { type Point2, area, box, centre, cut, dist, faces, frame, inset, inside, resample, toLine } from '../land/geo.ts';
import { hash as H, type Piece } from '../land/fields.ts';
import { noise, sat, smooth } from '../land/index.ts';
import type { Towns } from '../towns.ts';
export interface Era {
  from: number; form: 'row' | 'terrace' | 'villa' | 'semi' | 'slab' | 'court' | 'tower' | 'shed';
  wide: number; deep: number; street: number; alley: number; block: number; storeys: number; house: number; closed: boolean;
}
export const ERAS: Record<string, Era> = {
  terrace: { from: 1840, form: 'terrace', wide: 5.2, deep: 21, street: 11, alley: 2.4, block: 130, storeys: 2, house: 5.2, closed: true },
  villa: { from: 1820, form: 'villa', wide: 16, deep: 42, street: 13, alley: 0, block: 190, storeys: 3, house: 7, closed: false },
  georgian: { from: 1760, form: 'terrace', wide: 7.5, deep: 34, street: 16, alley: 4, block: 120, storeys: 4, house: 9, closed: true },
  semi: { from: 1920, form: 'semi', wide: 9, deep: 34, street: 13, alley: 0, block: 200, storeys: 2, house: 3.6, closed: false },
  slab: { from: 1955, form: 'slab', wide: 62, deep: 46, street: 15, alley: 0, block: 200, storeys: 12, house: 420, closed: false },
  court: { from: 1985, form: 'court', wide: 46, deep: 44, street: 18, alley: 0, block: 110, storeys: 8, house: 300, closed: true },
  tower: { from: 1985, form: 'tower', wide: 48, deep: 44, street: 22, alley: 0, block: 110, storeys: 32, house: 620, closed: false },
  shed: { from: 1830, form: 'shed', wide: 60, deep: 70, street: 14, alley: 0, block: 260, storeys: 2, house: 0, closed: false },
};
function clip(l: Point2[], r: Point2[]): Point2[][] {
  const a = l[0]!, b = l[1]!, t: number[] = [];
  for (let i = 0; i < r.length; i++) {
    const c = r[i]!, d = r[(i + 1) % r.length]!, k = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
    if (Math.abs(k) < 1e-9) continue;
    const s = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / k;
    const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / k;
    if (u >= 0 && u < 1 && s > 0 && s < 1) t.push(s);
  }
  t.sort((x, y) => x - y);
  const at = (s: number): Point2 => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s], o: Point2[][] = [];
  for (let i = 0; i + 1 < t.length; i += 2) o.push([at(t[i]!), at(t[i + 1]!)]);
  return o;
}
function fronts(q: Point2[], block: Point2[]): number[] {
  const o: [number, number][] = [];
  for (let i = 0; i < q.length; i++) {
    const a = q[i]!, b = q[(i + 1) % q.length]!, m: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], L = dist(a, b);
    if (L > 1.5 && toLine([...block, block[0]!], ...m).d < 0.3) o.push([L, i]);
  }
  return o.sort((x, y) => y[0] - x[0]).map(v => v[1]);
}
export function spreadTown(T: Towns, year: number, step: number): void {
  const W = T.W, R = W.R;
  for (const m of W.markets) {
    const k = W.places.indexOf(m);
    let need = W.bodies(m, year) - T.lots.reduce((s, l) => s + (l.place === k && l.gone > year ? l.bodies : 0), 0);
    if (need < 200) continue;
    const cand: { p: Piece; v: number; top: Piece }[] = [];
    for (const { it: p } of W.fields.ix.items) {
      const near = Math.min(...W.markets.map(q => dist(q.at, p.c))); if (dist(m.at, p.c) > near + 1) continue;
      for (const q of p.closes.length ? p.closes : [p]) {
        if (T.taken.has(q.id) || q.ha < 0.25 || q.slope > 0.21 || R.over[R.cell(...q.c)]! < 0.9 && year < 1950 && q.kind === 'meadow') continue;
        const v = Math.log(T.worth(...q.c, year)) - 3.2 * q.slope + 0.22 * noise(q.c[0] / 700, q.c[1] / 700, 1, 77)
          + (year > 1840 ? 0.12 : 0.05) * (T.W.net.near(...q.c, w => w.year <= year) ? 1 : 0);
        cand.push({ p: q, top: p, v });
      }
    }
    cand.sort((a, b) => b.v - a.v);
    const wind = R.set.climate.wind[1] * Math.PI / 180;
    for (const { p, top } of cand) {
      if (need < 50) break;
      T.taken.set(p.id, year);
      const up = ((p.c[0] - m.at[0]) * Math.cos(wind) + (p.c[1] - m.at[1]) * Math.sin(wind)) / 900, u = H(p.id, 40);
      const rail = W.net.ways.some(w => (w.kind === 'rail' || w.kind === 'canal') && w.year <= year && toLine(w.pts, ...p.c).d < 170);
      const v = T.worth(...p.c, year), n = W.bodies(m, year);
      if (u < 0.045 && year > 1840 && p.ha > 0.8) { T.greens.push({ ring: p.ring, year, use: 'open-park', place: k }); continue; }
      const era = year < 1840 ? (up > 0 || u < 0.5 ? 'georgian' : 'terrace')
        : year < 1915 ? (rail && u < 0.5 ? 'shed' : up > 0.3 && u < 0.55 ? 'villa' : 'terrace')
          : year < 1955 ? (rail && u < 0.4 ? 'shed' : 'semi')
            : year < 1985 ? (rail && u < 0.4 ? 'shed' : u < 0.42 + 0.3 * smooth(3e5, 1e6, n) ? 'slab' : 'semi')
              : rail && u < 0.3 ? 'shed' : v > 0.42 * (1 + Math.sqrt(n) / 6) && u < 0.8 || u < 0.16 ? 'tower' : 'court';
      void top;
      const date = year + Math.floor(step * H(p.id, 41)) - step;
      T.taken.set(p.id, date); need -= T.develop(p, ERAS[era]!, date, k, year);
    }
  }
}
export function developPiece(T: Towns, p: Piece, e: Era, date: number, place: number, year: number): number {
  const f = frame(p.ring), pitch = 2 * e.deep + e.street + e.alley, lines: Point2[][] = [[...p.ring, p.ring[0]!]];
  const n = Math.round(2 * f.b / pitch), nx: Point2 = [-f.d[1], f.d[0]], far = f.a + 60;
  const put = (c: Point2, d: Point2, w: number) => {
    const l: Point2[] = [[c[0] - d[0] * far, c[1] - d[1] * far], [c[0] + d[0] * far, c[1] + d[1] * far]];
    for (const s of clip(l, p.ring)) if (dist(s[0]!, s[1]!) > 12) { lines.push(s); T.lay(s, w, date, place); }
  };
  for (let i = 1; i < n; i++) { const t = -f.b + 2 * f.b * i / n; put([f.c[0] + nx[0] * t, f.c[1] + nx[1] * t], f.d, e.street); }
  const m = Math.round(2 * f.a / e.block);
  for (let i = 1; i < m; i++) { const t = -f.a + 2 * f.a * i / m; put([f.c[0] + f.d[0] * t, f.c[1] + f.d[1] * t], nx, e.street); }
  T.lay([...p.ring, p.ring[0]!], e.street * 0.8, date, place);
  let got = 0; for (const b of lines.length > 1 ? faces(lines, 0.6) : [p.ring]) got += T.block(b, e, date, place, year); return got;
}
export function developBlock(T: Towns, b: Point2[], e: Era, date: number, place: number, year: number, half = e.street / 2): number {
  const r = inset(b, half); if (r.length < 3 || area(r) < 60) return 0;
  const f = frame(r); let halves = [r];
  if (f.b > e.deep * 0.72) {
    const n = Math.max(1, Math.round(f.b / e.deep));
    if (n === 1) { const c = cut(r, f.c, f.d); if (c) halves = [c.a, c.b]; }
    else {
      const nx: Point2 = [-f.d[1], f.d[0]], c = cut(r, [f.c[0] + nx[0] * (f.b - e.deep), f.c[1] + nx[1] * (f.b - e.deep)], f.d);
      if (c) {
        halves = [c.a, c.b];
        const d = c.a.length && Math.abs(area(c.a)) > Math.abs(area(c.b)) ? c.a : c.b;
        const g = cut(d, [f.c[0] - nx[0] * (f.b - e.deep), f.c[1] - nx[1] * (f.b - e.deep)], f.d);
        if (g) halves = [d === c.a ? c.b : c.a, g.a, g.b];
      }
    }
  }
  let got = 0;
  for (const h of halves) {
    const g = frame(h), n = Math.max(1, Math.round(2 * g.a / e.wide)), todo: Point2[][] = []; let rest = h;
    for (let i = 1; i < n; i++) {
      const t = -g.a + 2 * g.a * i / n, c = cut(rest, [g.c[0] + g.d[0] * t, g.c[1] + g.d[1] * t], [-g.d[1], g.d[0]]);
      if (!c) continue;
      const s = (q: Point2[]) => { const z = centre(q); return (z[0] - g.c[0]) * g.d[0] + (z[1] - g.c[1]) * g.d[1]; };
      const [lo, hi] = s(c.a) < s(c.b) ? [c.a, c.b] : [c.b, c.a]; todo.push(lo); rest = hi;
    }
    todo.push(rest);
    for (const q of todo) {
      if (area(q) < e.wide * e.deep * 0.3) continue;
      const F = fronts(q, r); if (!F.length || !T.free(q, year, undefined, 0.27, true)) continue;
      const c = centre(q), v = T.worth(...c, year), seq = T.lots.length, u = H(seq, 11);
      const top = 1 + Math.sqrt(T.W.bodies(T.W.chief, year)) / 6, rel = Math.min(1, v / top);
      const st = e.form === 'tower' ? Math.round(8 + (12 + 0.33 * top) * rel ** 2.2 * (0.3 + 1.1 * H(seq, 12) ** 1.4) + 10 * u * u)
        : e.form === 'court' ? 5 + Math.round(4 * u + Math.min(5, v / 8))
          : e.form === 'slab' ? (u < 0.4 ? 5 : 11 + Math.round(9 * u)) : e.storeys;
      const live = e.form === 'tower' ? 15 * st : e.form === 'court' ? 38 * st : e.form === 'slab' ? 34 * st : e.house;
      const shop = v > 9 && u < 0.35;
      const wealth = sat(e.form === 'villa' ? 0.75 : e.form === 'terrace' ? 0.15 + 0.45 * (e.wide > 6 ? 1 : 0) + 0.2 * u : 0.35 + 0.3 * u);
      const office = e.form === 'tower' && rel > 0.5 && u < 0.72;
      T.add({
        ring: q, front: F, way: 'street',
        use: e.form === 'shed' ? (u < 0.6 ? 'work-factory' : 'work-shed') : office ? 'work-office' : ['slab', 'court', 'tower'].includes(e.form) ? 'home-block' : shop ? 'home-shop' : 'home',
        year: date, wealth, storeys: st, closed: e.closed, bodies: office ? 0 : live, price: v, place, plan: e.form,
      });
      got += office ? 0 : live;
    }
  }
  return got;
}
export function renewTown(T: Towns, year: number, era: Era, least: number, share: number): void {
  const W = T.W;
  for (const m of W.markets) {
    const k = W.places.indexOf(m), R = 200 + 5 * Math.sqrt(W.bodies(m, year));
    const near = (l: Point2[]) => l.some(q => dist(q, m.at) < R);
    const lines = [
      ...T.streets.filter(s => s.year <= year && near(s.line)).map(s => s.line),
      ...W.net.ways.filter(w => w.year <= year && w.kind !== 'path' && near(w.pts))
        .map(w => resample(w.pts, 15).filter(q => dist(q, m.at) < R + 80)).filter(l => l.length > 1),
    ];
    let need = W.bodies(m, year) * 0.97 - T.lots.reduce((s, l) => s + (l.place === k && l.gone > year ? l.bodies : 0), 0);
    const F = faces(lines, 1.2)
      .map(b => ({ b, v: T.worth(...centre(b), year) * (1 + 0.45 * noise(centre(b)[0] / 420, centre(b)[1] / 420, 5, 31)) }))
      .sort((a, b) => b.v - a.v);
    let done = 0;
    for (const { b, v } of F) {
      if (need < 0 && done > 60) break;
      const a = area(b); if (a < 900 || a > 6e4) continue;
      const c = centre(b);
      if (v < least || H(Math.round(c[0] * 3), Math.round(c[1] * 3) + era.from) > share * smooth(least, least * 2.2, v)) continue;
      const L = T.ix.find(box(b)).filter(l => l.gone > year && inside(b, ...l.c));
      if (L.some(l => l.use.startsWith('sacred') || l.year > year - 45)) continue;
      for (const l of L) l.gone = year - 20 + Math.floor(20 * H(l.id, 50));
      for (const l of L) { l.gone = Math.min(l.gone, year); need += l.bodies; }
      done++; need -= T.block(b, era, year - Math.floor(18 * H(Math.round(c[0]), 9)), k, year, 6.5);
    }
  }
}
