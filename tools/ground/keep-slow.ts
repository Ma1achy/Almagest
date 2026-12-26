/** Writes the eyes of slow places into src/makers/ground/kept.json, asked of their makers: the arguments are their names. Spot and level are those of the meadow, which lies on the same globe. Run through a bundler that takes the .wasm files along. */
import { readFileSync, writeFileSync } from 'node:fs';
import { fungiSky } from '../../src/makers/flora/fungi';
import { livingSky } from '../../src/makers/flora/sites/all';
import { isFungi, isLiving, viewOf, type Maker } from '../../src/makers/ground/makers';

const FILE = 'src/makers/ground/kept.json', fine = (v: readonly number[]) => v.map(x => Math.round(x * 1e5) / 1e5);
for (const m of process.argv.slice(2) as Maker[]) {
  const v = viewOf(m), sky = isFungi(m) ? fungiSky(m) : isLiving(m) ? livingSky(m) : undefined, had = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, object>, { at, level } = had.meadow as { at: number[]; level: number };
  had[m] = { at, level, eye: fine(v.eye), look: fine(v.look), fov: v.fov, ...sky && { sky } };
  writeFileSync(FILE, `{\n${Object.entries(had).map(([k, x]) => `${JSON.stringify(k)}:${JSON.stringify(x)}`).join(',\n')}\n}\n`); console.log(m, JSON.stringify(had[m]));
}
