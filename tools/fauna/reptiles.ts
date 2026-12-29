/** Grows every reptile in every pose once and writes src/fauna/reptiles/sizes.json: node tools/fauna/run.mjs tools/fauna/reptiles.ts [name ...]. What is known is kept; it stops by itself after eight minutes. */
import { writeFileSync } from 'node:fs';
import { type Measured, REPTILES, type Reptile, crawlerKey, crawlerScene, measure } from '../../src/fauna/reptiles/reptiles';
import known from '../../src/fauna/reptiles/sizes.json';

const all = { ...known } as unknown as Record<string, Measured>, want = process.argv.slice(2), t0 = Date.now(), r = (v: number) => Math.round(v * 1e5) / 1e5;
for (const reptile of (want.length ? want : Object.keys(REPTILES)) as Reptile[]) for (let pose = 0; pose < REPTILES[reptile].poses; pose++) {
  const key = crawlerKey({ reptile, pose }); if (all[key] || Date.now() - t0 > 400e3) continue;
  const t = Date.now(), m = measure(crawlerScene({ reptile, pose })); all[key] = [m[0].map(r) as never, m[1].map(r) as never, m[2], m[3]]; console.log(key, m[3], 'triangles', m[1].map(v => (2 * v).toFixed(3)).join(' x '), 'm', Date.now() - t, 'ms');
  writeFileSync('src/fauna/reptiles/sizes.json', `{\n${Object.entries(all).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);
}
