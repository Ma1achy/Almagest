/** Grows every shape that the places of the living reefs order and writes src/reef/shapes.json: node tools/fauna/run.mjs tools/reef/shapes.ts [place ...]. What is known is kept; it stops by itself after eight minutes. */
import { writeFileSync } from 'node:fs';
import cams from '../../src/reef/views.json';
import known from '../../src/reef/shapes.json';
import { REEF_VIEWS, type ReefView } from '../../src/reef/places';
import { type Known, asksOf, measured, reefView, shapeKey } from '../../src/reef/reef';

const K = known as unknown as { stuffs: number[][]; shapes: Record<string, unknown> }, t0 = Date.now(), r = (v: number) => Math.round(v * 1e5) / 1e5, asked = process.argv.slice(2), rows = new Map(K.stuffs.map((s, i) => [JSON.stringify(s), i]));
const seen: Record<string, object> = { ...cams };
const write = () => writeFileSync('src/reef/shapes.json', `{"stuffs":[\n${K.stuffs.map(s => JSON.stringify(s)).join(',\n')}],\n"shapes":{\n${Object.entries(K.shapes).sort(([a], [b]) => a < b ? -1 : 1).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}}}\n`);
for (const id of (asked.length ? asked : REEF_VIEWS) as ReefView[]) {
  const t1 = Date.now(), { scene: s, view } = reefView(id), all = asksOf(id).map(a => [shapeKey(a), a] as const), near = (a: object) => 'order' in a ? JSON.stringify({ ...a.order as object, fine: Math.min(2, (a.order as { fine: number }).fine) }) : '', todo = all.filter(([k]) => !K.shapes[k]).map(x => ({ x, n: near(x[1]) })).sort((a, b) => a.n < b.n ? -1 : 1).map(q => q.x);
  console.log(id, all.length, 'shapes ordered,', todo.length, 'to grow,', s.ni, 'things, laid out in', Date.now() - t1, 'ms');
  let last = Date.now();
  for (const [key, ask] of todo) {
    if (Date.now() - last > 20e3) { write(); last = Date.now(); }
    if (Date.now() - t0 > 470e3) break; const t = Date.now(), q = measured(ask);
    const n = q.stuffs.map(s => { const w = s.map(r), j = JSON.stringify(w); let at = rows.get(j); if (at === undefined) { rows.set(j, at = K.stuffs.length); K.stuffs.push(w); } return at; });
    K.shapes[key] = [q.mid.map(r), q.half.map(r), n, q.triangles] as unknown as Known['shapes'][string]; if (Date.now() - t > 5000 || q.triangles > 1e6) console.log(key, q.triangles, 'triangles', Date.now() - t, 'ms');
  }
  seen[id] = { eye: (view.eye as number[]).map(r), look: (view.look as number[]).map(r), fov: view.fov, sun: view.sun, sea: (view.sea as number[]).slice(0, 3) }; writeFileSync('src/reef/views.json', `${JSON.stringify(seen, null, 1)}\n`);
  write();
}
const all = Object.values(K.shapes) as [unknown, unknown, unknown, number][]; console.log(all.length, 'known,', K.stuffs.length, 'stuffs,', all.reduce((a, s) => a + s[3], 0), 'triangles, most', Math.max(...all.map(s => s[3])));
