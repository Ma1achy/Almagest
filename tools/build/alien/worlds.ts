/**
 * Which generated worlds carry which wild land (src/makers/life/alien/vegetation), and where on them it stands thickest. `node tools/build/fauna/run.mjs tools/build/alien/worlds.ts [how many systems]` counts lands over star systems of all
 * kinds of suns, with imagined life as common as it can be; `... at <system seed> <mass of its star> <world> [how many places]` looks for a place to land on one: degrees on its ground axes, by its own maps.
 */
import { bellDraw, draw, wideChild } from '../../../src/core/random/chain';
import { withLife } from '../../../src/universe/common';
import { makeSystem } from '../../../src/universe/systems/make';
import { livingPlanet } from '../../../src/makers/land/planet-sites/living/of-body';
import { wet } from '../../../src/makers/land/planet-sites/living/record';
import { globeOf } from '../../../src/makers/land/planet-sites/living/ground/relief';
import { faceOf } from '../../../src/core/math/geometry/cube';
import { growthOf } from '../../../src/makers/life/flora/sites/grown';
import { fitting, holdsAt, landOf, taken } from '../../../src/makers/life/alien/vegetation/claim';

const [how, a, b, c] = process.argv.slice(2), ALL = { imagined: 1, peoples: 0 };
const about = (p: ReturnType<typeof livingPlanet>) => `${(p.past?.star ?? 0).toFixed(0)} K star, ${(p.warmth - 273.15).toFixed(0)} C, ${(p.gravity / 9.81).toFixed(2)} g, ${(p.pressure / 1e5).toFixed(1)} bar${p.still ? ', one face to its star' : ''}${(p.suns ?? 1) > 1 ? ', two suns' : ''}`;
if (how === 'at') {
  const s = withLife(makeSystem({ seed: Number(a), mass: Number(b), age: 4.6, metals: 0 }), ALL), body = s.bodies.find(x => x.id === c)!, planet = livingPlanet(s, body), land = landOf(planet.imagined, planet, planet.past!.star); if (!land) throw new Error('No wild land there');
  const g = growthOf({ planet, radiusM: body.radius, globe: globeOf(planet, body.radius), grown: true }), best: { k: number; lat: number; lon: number; at: string }[] = []; let ground = 0, held = 0;
  const N = Number(process.argv[6] ?? 700), looks: { k: number; d: [number, number, number] }[] = [];
  const at = (d: [number, number, number]) => { const f = faceOf([...d]), [x, y] = g.causes.onFace(f.face, f.u, f.v), h = g.causes.at(f.face, x, y); return { h, k: taken(land, h, d) }; };
  for (let i = 0; i < N; i++) { const z = 1 - (2 * i + 1) / N, r = Math.sqrt(1 - z * z), l = i * 2.399963, d: [number, number, number] = [r * Math.cos(l), r * Math.sin(l), z], { h, k } = at(d); if (h.bank >= 0) ground++; held += k; looks.push({ k, d }); }
  for (const { k, d } of looks.sort((p, q) => q.k - p.k).slice(0, 30)) { const { h } = at(d), all = land.sorts.map((_, q) => holdsAt(land, q, h, d)); best.push({ k: k * (all.reduce((x, y) => x + y, 0) / all.length), lat: Math.asin(d[2]) * 180 / Math.PI, lon: Math.atan2(d[1], d[0]) * 180 / Math.PI, at: `${h.T.toFixed(0)} C, wet ${h.wet.toFixed(2)}, ${h.h.toFixed(0)} m, water ${h.bank.toFixed(0)} m off` }); }
  console.log(land.name, about(planet), `| land ${(100 * ground / N).toFixed(0)} % of the world, held of that ${(100 * held / ground).toFixed(0)} %`); for (const x of best.sort((p, q) => q.k - p.k).slice(0, 8)) console.log(`  ${x.k.toFixed(2)} at ${x.lat.toFixed(4)}, ${x.lon.toFixed(4)}: ${x.at}`);
} else {
  const N = Number(how ?? 1000), won: Record<string, number> = {}, first: Record<string, string[]> = {}; let worlds = 0, none = 0;
  for (let i = 0; i < N; i++) for (const alone of [true, false]) {
    const seed = alone ? i + 1 : wideChild(20261225, 'system', i), mass = Number((0.15 + 1.4 * draw(seed, 'survey.mass') ** 1.6).toFixed(2)), s = withLife(makeSystem({ seed, mass, age: alone ? 4.6 : 0.5 + 9 * draw(seed, 'survey.age'), metals: alone ? 0 : -0.05 + 0.2 * bellDraw(seed, 'survey.metals') }), ALL);
    for (const x of s.bodies) { if (x.make !== 'sea') continue; const p = livingPlanet(s, x); if (!wet(p) || (p.gases.o2 ?? 0) <= 0.02) continue; worlds++; const l = landOf(p.imagined, p, p.past!.star); if (!l) { none++; continue; } won[l.name] = (won[l.name] ?? 0) + 1; if (alone) (first[l.name] ??= []).push(`${seed} ${mass} ${x.id} (${about(p)}; could be ${fitting(p.imagined!, p, p.past!.star).map(f => f.name).join(' ')})`); }
  }
  console.log(`${worlds} living worlds, ${none} with none that fits`); for (const [n, k] of Object.entries(won).sort((p, q) => q[1] - p[1])) { console.log(n, k); for (const l of (first[n] ?? []).slice(0, 4)) console.log('   ', l); }
}
