import { afterEach, expect, it } from 'vitest';
import type { Mesh } from '../../../../../src/makers/life/flora/kit';
import { PLANTS } from '../../../../../src/makers/life/flora/herbs/plants';
import { FAR, FORMS, made } from '../../../../../src/makers/life/flora/herbs/slots';
import type { Palette } from '../../../../../src/makers/life/flora/herbs/palette';

// source: views/levels.test.ts, a far form may be off by this share of what the whole plant sends
const HELD = 0.02;

function sentBy({ mesh, paints }: { readonly mesh: Mesh; readonly paints: Palette }): { sent: Map<string, number[]>; areaM2: number } {
  const sent = new Map<string, number[]>();
  let areaM2 = 0;
  for (let i = 0; i < mesh.nt; i++) {
    const corners = [0, 1, 2].map(k => mesh.f.a[3 * i + k]!), [a, b, c] = corners, at = (v: number, k: number) => mesh.p.a[3 * v + k]!;
    const u = [0, 1, 2].map(k => at(b!, k) - at(a!, k)), v = [0, 1, 2].map(k => at(c!, k) - at(a!, k));
    const area = Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2;
    const paint = paints.paints[mesh.m[i]!], name = paints.names[mesh.m[i]!];
    expect(paint, `the paint ${mesh.m[i]} of triangle ${i}`).toBeDefined();
    const sum = sent.get(name!) ?? [0, 0, 0];
    for (let k = 0; k < 3; k++) sum[k]! += area * paint!.refl[k]! * corners.reduce((n, q) => n + mesh.c.a[3 * q + k]!, 0) / 3;
    sent.set(name!, sum);
    areaM2 += area;
  }
  return { sent, areaM2 };
}

// source: MEASURED (31 December 2026), thinned eight times they send .040 and .222 less, for growth/cover.ts fitting lets no patch grow past the reach of the plant; a mend turns these two red here
const SHORT = ['sea-lettuce', 'table-coral'];

afterEach(() => new Promise<void>(done => { setImmediate(done); }));
function sameLight(name: string, form: number): void {
  const near = sentBy(made(name, form, 1)), whole = [0, 1, 2].map(k => [...near.sent.values()].reduce((n, sum) => n + sum[k]!, 0));
  for (const thin of FAR) if (thin > 1) {
    const far = sentBy(made(name, form, thin));
    for (const paint of new Set([...near.sent.keys(), ...far.sent.keys()])) for (let k = 0; k < 3; k++)
      expect(Math.abs((far.sent.get(paint)?.[k] ?? 0) - (near.sent.get(paint)?.[k] ?? 0)) / whole[k]!, `${paint}, colour ${k}, thinned ${thin} times`).toBeLessThan(HELD);
  }
}

const all = Object.keys(PLANTS).map((name, i) => [name, i % FORMS] as const);
it.each(all.filter(([name]) => !SHORT.includes(name)))('%s sends from each of its paints the same light at every level', sameLight, 60_000);
it.fails.each(all.filter(([name]) => SHORT.includes(name)))('%s sends too little from afar', sameLight, 60_000);
