import { it } from 'vitest';
import { rig } from './interface/rig';
import { PLACES } from '../../src/ui/places';
import { convertVector } from '../../src/core/frames';
it.each(['land-wild-reefs', 'land-wild-stalks', 'land-wild-red-reefs', 'land-wild-mats', 'land-wild-fungi'])('%s', id => {
  const r = rig(), e = r.engine as any, p = PLACES.find(x => x.id === id)!, g = p.ground!; e.loadScene(id); r.run(1); const day = e.sphere(g.world).planet.day, a = g.lat * Math.PI / 180, o = g.lon * Math.PI / 180, out: string[] = [];
  const high = (s: number) => { e.setMoment(BigInt(Math.round(s)) << 32n); const w = e.sphere(g.world), solid = e.solid(w.id), sun = e.sunOf(w.position).position, v = sun.map((x: number, k: number) => x - w.position[k]), l = Math.hypot(...v as [number]), up = convertVector([Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)], solid.ground, e.stage) as number[], u = Math.hypot(...up as [number]); return Math.asin(up.reduce((q, x, k) => q + x * v[k]! / l / u, 0)) * 180 / Math.PI; };
  let best = [0, -99]; for (let k = 0; k < 96; k++) { const s = day * k / 96, h = high(s); if (Math.abs(h - 55) < Math.abs(best[1]! - 55)) best = [s, h]; if (k % 16 === 0) out.push(h.toFixed(0)); }
  console.log('HOUR', id, 'day', day.toFixed(0), 'at', best[0]!.toFixed(0), 's sun', best[1]!.toFixed(1), 'round', out.join(' '), 'own', high(Number(BigInt(1))).toFixed(0));
}, 60000);
