/** Writes src/engine/matter/paints.json from the makers of small plants. Bundle with esbuild and run with node; the first argument is the file to write. */
import { writeFileSync } from 'node:fs';
import { FAR, FORMS, made, slotsOf } from '../../src/flora/herbs/slots';
import { PLANTS } from '../../src/flora/herbs/plants';
import { TREES, tipPaint } from '../../src/flora/trees/all';
import { colour, slab } from '../../src/engine/matter/pigment';

const substances = new Map<string, { id: string; refl: number[]; tran?: number[] }>(), plants: Record<string, unknown> = {}, r = (x: number, n = 4) => Number(x.toPrecision(n));
for (const name of Object.keys(PLANTS)) {
  const slots = slotsOf(name).map(s => {
    const put = (id: string, tint: readonly number[]) => { const thin = !!s.paint.tran, v = { id, refl: s.paint.refl.map((x, i) => r(Math.min(0.8, x * tint[i]!))), ...thin && { tran: s.paint.tran!.map((x, i) => r(Math.min(0.8, x * tint[i]!))) } }, old = substances.get(id); if (old && JSON.stringify(old) !== JSON.stringify(v)) throw new Error(`Two paints named ${id}`); substances.set(id, v); return id; };
    return { of: put(`plant ${s.name}`, [1, 1, 1]), ...s.tint && { gone: put(`plant ${s.name} of ${name}, tinted`, s.tint) }, name: s.name, rough: s.paint.rough ?? 0.6, thin: !!s.paint.tran, tint: s.tint?.map(x => r(x)) ?? null, area: r(s.area, 3), high: r(s.high, 3) };
  });
  let H = 0, R = 0, low = 0; const tris: number[] = [];
  for (const far of FAR) { let most = 0; for (let f = 0; f < FORMS; f++) { const { mesh: M } = made(name, f, far); most = Math.max(most, M.nt); for (let i = 0; i < M.nv; i++) { const p = M.at(i); H = Math.max(H, p[2]!); low = Math.min(low, p[2]!); R = Math.max(R, Math.hypot(...p)); } } tris.push(most); }
  plants[name] = { high: r(H), low: r(low), reach: r(R * 1.001 + 1e-4, 5), tris, slots };
}
// Trees: the leaf by its pigments (growing.ts), its felt; bark in three tones as `relief` mixes them; the twig as tree.ts `ready` mixes it from bark and leaf.
const trees = Object.entries(TREES).map(([id, S]) => {
  const { top, low, odd } = S.bark, green = colour(l => slab(S.pigment, l)[0] + 0.012), tip = tipPaint(S), c = (v: readonly number[]) => v.map(x => r(x));
  return { id, pigment: S.pigment, ...S.felt && { felt: S.felt }, top: c(top), low: c(S.bark.kind === 'paper' || S.bark.kind === 'rib' ? low : low.map((x, i) => 0.7 * x + 0.3 * top[i]!)), odd: c(odd), twig: c(S.bark.kind === 'rib' ? top : top.map((v, i) => 0.6 * v + 0.35 * green[i]! + 0.02)), ...tip && { tip: { refl: c(tip.refl), ...tip.tran && { tran: c(tip.tran) } } } };
});
writeFileSync(process.argv[2]!, `{"substances":[\n${[...substances.values()].map(x => JSON.stringify(x)).join(',\n')}\n],"trees":[\n${trees.map(x => JSON.stringify(x)).join(',\n')}\n],"plants":{\n${Object.entries(plants).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}}\n`);
console.log(substances.size, 'substances', trees.length, 'trees', Object.keys(plants).length, 'plants');
