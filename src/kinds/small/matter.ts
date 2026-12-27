/** Chlorophyll a, C55 H72 Mg N4 O5, from its bonds (matter.py of cloud/inner-zoom): the ring is laid flat from the known distances of its atoms to the metal; the rest hangs on by its bonds and is relaxed by springs on bond lengths and on next-but-one distances. Angstrom. */
import type { Atoms, Element } from './cell/dense';
import { u01 } from './noise';

type P3 = [number, number, number];
let kept: (Atoms & { bondError: number }) | undefined;
export function chlorophyll(): Atoms & { bondError: number } {
  if (kept) return kept;
  const P = new Map<string, P3>(), E = new Map<string, Element>(), B: [string, string][] = [], rad = Math.PI / 180;
  const ring = (t: number, ...a: [string, number, number][]) => { for (const [name, r, ang] of a) { P.set(name, [r * Math.cos((t + ang) * rad), r * Math.sin((t + ang) * rad), 0]); E.set(name, name[0] === 'N' ? 'N' : 'C'); } };
  P.set('Mg', [0, 0, 0.1]); E.set('Mg', 'Mg');
  ([['NA', 1, 2, 3, 4], ['NB', 6, 7, 8, 9], ['NC', 11, 12, 13, 14], ['ND', 16, 17, 18, 19]] as const).forEach(([n, a, b, c, d], q) => {
    ring(90 * q, [n, 2.07, 0], [`C${a}`, 3.05, -21], [`C${b}`, 4.28, -9.2], [`C${c}`, 4.28, 9.2], [`C${d}`, 3.05, 21]);
    B.push(['Mg', n], [n, `C${a}`], [n, `C${d}`], [`C${a}`, `C${b}`], [`C${b}`, `C${c}`], [`C${c}`, `C${d}`]);
  });
  [5, 10, 15, 20].forEach((m, q) => { ring(90 * q + 45, [`C${m}`, 3.42, 0]); B.push([`C${m}`, `C${m - 1}`], [`C${m}`, `C${m < 20 ? m + 1 : 1}`]); });
  const add = (name: string, el: Element, to: string, out = 1.5, up = 0, side = 0) => {
    const v = P.get(to)!, l = Math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) + 1e-9, w = v.map(x => x / l), d = [w[0]! - w[1]! * side, w[1]! + w[0]! * side, w[2]! + up], n = Math.sqrt(d[0]! * d[0]! + d[1]! * d[1]! + d[2]! * d[2]!);
    P.set(name, v.map((x, i) => x + d[i]! / n * out) as P3); E.set(name, el); B.push([to, name]);
  };
  add('M2', 'C', 'C2'); add('M7', 'C', 'C7'); add('M12', 'C', 'C12');
  add('M18', 'C', 'C18', 1.5, 0.8); add('V1', 'C', 'C3'); add('V2', 'C', 'V1', 1.34, 0, 0.9); add('E1', 'C', 'C8'); add('E2', 'C', 'E1', 1.5, 1.2);
  add('K1', 'C', 'C13', 1.5, 0, 0.9); add('OK', 'O', 'K1', 1.22); add('K2', 'C', 'C15'); B.push(['K1', 'K2']); add('K3', 'C', 'K2', 1.5, 1); add('O31', 'O', 'K3', 1.21, 0, 0.9); add('O32', 'O', 'K3', 1.34, 0.6); add('MO', 'C', 'O32', 1.44, 0.2);
  add('P1', 'C', 'C17', 1.5, -1); add('P2', 'C', 'P1'); add('P3', 'C', 'P2'); add('OP1', 'O', 'P3', 1.21, 0, 1); add('OP2', 'O', 'P3', 1.34, 0, -0.6);
  let prev = 'OP2';
  for (let i = 1; i < 17; i++) {
    add(`F${i}`, 'C', prev, i === 1 ? 1.44 : 1.52, (i % 2 ? 0.5 : -0.5) - 0.25, 0.25 * Math.sin(i * 0.9)); prev = `F${i}`;
    if (i % 4 === 3) add(`FM${i}`, 'C', `F${i}`, 1.52, i % 2 ? 1.2 : -1.2, 1);
  }
  const heavy = new Set(['C5', 'C10', 'C20']), H = new Map<string, number>(Object.entries({ C5: 1, C10: 1, C20: 1, V1: 1, V2: 2, E1: 2, E2: 3, M2: 3, M7: 3, M12: 3, M18: 3, K2: 1, MO: 3, C17: 1, C18: 1, P1: 2, P2: 2, F2: 1, F3: 0, F7: 1, F11: 1, F15: 1, F16: 3 }));
  for (let i = 1; i < 17; i++) if (!H.has(`F${i}`)) H.set(`F${i}`, 2);
  for (const i of [3, 7, 11, 15]) H.set(`FM${i}`, 3);
  let k = 0;
  for (const [n, m] of H) for (let j = 0; j < m; j++) { k++; add(`H${k}`, 'H', n, 1.09, heavy.has(n) ? 0 : (u01(77, k) - 0.5) * 2.4, heavy.has(n) ? 0 : (u01(78, k) - 0.5) * 2.4); }
  const names = [...P.keys()], ix = new Map(names.map((n, i) => [n, i])), n = names.length, X = new Float64Array(3 * n), el = names.map(x => E.get(x)!), I = B.map(([a, b]) => [ix.get(a)!, ix.get(b)!] as const);
  names.forEach((name, i) => X.set(P.get(name)!, 3 * i));
  const keep = names.map(x => x === 'Mg' || x[0] === 'N' || /^C\d+$/.test(x)), far = (a: number, b: number) => Math.sqrt((X[3 * a]! - X[3 * b]!) ** 2 + (X[3 * a + 1]! - X[3 * b + 1]!) ** 2 + (X[3 * a + 2]! - X[3 * b + 2]!) ** 2);
  const want = (a: number, b: number): number => {
    const has = (e: Element) => el[a] === e || el[b] === e, is = (...l: string[]) => l.includes(names[a]!) || l.includes(names[b]!), both = (p: string, q: string) => names[a] === p && names[b] === q || names[a] === q && names[b] === p;
    if (has('H')) return 1.09;
    if (keep[a] && keep[b]) return far(a, b);
    if (has('C') && has('O')) return is('OK', 'O31', 'OP1') ? 1.22 : is('K3', 'P3') ? 1.34 : 1.45;
    return both('V1', 'V2') || both('F2', 'F3') ? 1.34 : 1.52;
  };
  const L = I.map(([a, b]) => want(a, b)), nb: number[][] = names.map(() => []);
  for (const [a, b] of I) { nb[a]!.push(b); nb[b]!.push(a); }
  const flat = (i: number) => ['V1', 'V2', 'K1', 'K3', 'P3', 'F2', 'F3'].includes(names[i]!) || keep[i], T: [number, number][] = [], TL: number[] = [];
  names.forEach((name, c) => nb[c]!.forEach((a, i) => nb[c]!.slice(i + 1).forEach(b => {
    if (keep[a] && keep[b]) return;
    const pair = [names[a], names[b]]; let ang = flat(c) && name !== 'C17' && name !== 'C18' ? 122 : 110.5;
    if (name === 'K1' && pair.includes('C13') && pair.includes('K2') || name === 'K2' && pair.includes('C15') && pair.includes('K1')) ang = 106;
    const la = want(a, c), lb = want(b, c); T.push([a, b]); TL.push(Math.sqrt(la * la + lb * lb - 2 * la * lb * Math.cos(ang * rad)));
  })));
  const close = new Uint8Array(n * n);
  for (const [a, b] of [...I, ...T]) close[a * n + b] = close[b * n + a] = 1;
  const F = new Float64Array(3 * n);
  for (let step = 0; step < 5000; step++) {
    F.fill(0);
    for (const [J, W, s] of [[I, L, 0.35], [T, TL, 0.16]] as const) J.forEach(([a, b], q) => {
      const x = X[3 * b]! - X[3 * a]!, y = X[3 * b + 1]! - X[3 * a + 1]!, z = X[3 * b + 2]! - X[3 * a + 2]!, r = Math.sqrt(x * x + y * y + z * z), f = s * (r - W[q]!) / r;
      F[3 * a]! += f * x; F[3 * a + 1]! += f * y; F[3 * a + 2]! += f * z; F[3 * b]! -= f * x; F[3 * b + 1]! -= f * y; F[3 * b + 2]! -= f * z;
    });
    if (step % 2 === 0 && step < 4600) for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) {
      if (close[a * n + b]) continue;
      const x = X[3 * b]! - X[3 * a]!, y = X[3 * b + 1]! - X[3 * a + 1]!, z = X[3 * b + 2]! - X[3 * a + 2]!, r2 = x * x + y * y + z * z;
      if (r2 >= 6.25) continue;
      const r = Math.sqrt(r2), f = (r - 2.5) / r * 0.08;
      F[3 * a]! += f * x; F[3 * a + 1]! += f * y; F[3 * a + 2]! += f * z; F[3 * b]! -= f * x; F[3 * b + 1]! -= f * y; F[3 * b + 2]! -= f * z;
    }
    for (let i = 0; i < n; i++) if (!keep[i]) for (let j = 0; j < 3; j++) X[3 * i + j]! += F[3 * i + j]!;
  }
  return kept = { E: el, P: names.map((_, i) => [X[3 * i]!, X[3 * i + 1]!, X[3 * i + 2]!]), bondError: I.reduce((m, [a, b], q) => Math.max(m, Math.abs(far(a, b) - L[q]!)), 0) };
}
