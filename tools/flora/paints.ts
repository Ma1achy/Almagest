/** Writes src/core/light/paints.json from the makers of small plants. Bundle with esbuild and run with node; the first argument is the file to write. */
import { writeFileSync } from 'node:fs';
import { FAR, FORMS, made, plain, slotsOf } from '../../src/makers/flora/herbs/slots';
import { PLANTS } from '../../src/makers/flora/herbs/plants';
import { TREES, tipPaint } from '../../src/makers/flora/trees/all';
import { colour, slab } from '../../src/core/light/pigment';

/** How far the year has gone in the autumn places (living-ground/scenes.ts `wood-autumn`). */
const AUTUMN = 0.42;
const substances = new Map<string, { id: string; refl: number[]; tran?: number[] }>(), plants: Record<string, unknown> = {}, r = (x: number, n = 4) => Number(x.toPrecision(n));
for (const name of Object.keys(PLANTS)) {
  // The same leaves in autumn, where the maker gives them another colour then.
  const late = made(name, 0, 1, { autumn: AUTUMN }).paints, turned = new Map(late.names.map((n, i) => [plain(n), late.paints[i]!]));
  const slots = slotsOf(name).map(s => {
    const put = (id: string, tint: readonly number[], p = s.paint) => { const thin = !!p.tran, v = { id, refl: p.refl.map((x, i) => r(Math.min(0.8, x * tint[i]!))), ...thin && { tran: p.tran!.map((x, i) => r(Math.min(0.8, x * tint[i]!))) } }, old = substances.get(id); if (old && JSON.stringify(old) !== JSON.stringify(v)) throw new Error(`Two paints named ${id}`); substances.set(id, v); return id; };
    const w = turned.get(s.name), other = w && JSON.stringify(w.refl) !== JSON.stringify(s.paint.refl) ? w : null;
    return { of: put(`plant ${s.name}`, [1, 1, 1]), ...s.tint && { gone: put(`plant ${s.name} of ${name}, tinted`, s.tint) }, ...other && { autumn: put(`plant ${s.name}, autumn`, [1, 1, 1], other) }, ...other && s.tint && { autumnGone: put(`plant ${s.name} of ${name}, tinted, autumn`, s.tint, other) }, name: s.name, rough: s.paint.rough ?? 0.6, thin: !!s.paint.tran, tint: s.tint?.map(x => r(x)) ?? null, area: r(s.area, 3), high: r(s.high, 3) };
  });
  let H = 0, R = 0, low = 0; const tris: number[] = [];
  for (const far of FAR) { let most = 0; for (let f = 0; f < FORMS; f++) { const { mesh: M } = made(name, f, far); most = Math.max(most, M.nt); for (let i = 0; i < M.nv; i++) { const p = M.at(i); H = Math.max(H, p[2]!); low = Math.min(low, p[2]!); R = Math.max(R, Math.hypot(...p)); } } tris.push(most); }
  plants[name] = { high: r(H), low: r(low), reach: r(R * 1.001 + 1e-4, 5), tris, slots };
}
// Trees: the leaf by its pigments (growing.ts), its felt; bark in three tones as `relief` mixes them; the twig as tree.ts `ready` mixes it from bark and leaf.
const trees = Object.entries(TREES).map(([id, S]) => {
  const { top, low, odd } = S.bark, green = colour(l => slab(S.pigment, l)[0] + 0.012), tip = tipPaint(S), c = (v: readonly number[]) => v.map(x => r(x));
  return { id, pigment: S.pigment, ...S.red && { red: S.red }, ...S.evergreen && { evergreen: true }, ...S.felt && { felt: S.felt }, top: c(top), low: c(S.bark.kind === 'paper' || S.bark.kind === 'rib' ? low : low.map((x, i) => 0.7 * x + 0.3 * top[i]!)), odd: c(odd), twig: c(S.bark.kind === 'rib' ? top : top.map((v, i) => 0.6 * v + 0.35 * green[i]! + 0.02)), ...tip && { tip: { refl: c(tip.refl), ...tip.tran && { tran: c(tip.tran) } } } };
});
writeFileSync(process.argv[2]!, `{"substances":[\n${[...substances.values()].map(x => JSON.stringify(x)).join(',\n')}\n],"trees":[\n${trees.map(x => JSON.stringify(x)).join(',\n')}\n],"plants":{\n${Object.entries(plants).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}}\n`);
console.log(substances.size, 'substances', trees.length, 'trees', Object.keys(plants).length, 'plants');
