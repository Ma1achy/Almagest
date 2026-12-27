/** How far the light of the sky has wandered, for the air of this Earth, into src/engine/body/eclipse-light.json: bundled and run by node, `wander.ts FILE [paths]`. */
import { writeFileSync } from 'node:fs';
import { channelsOf } from '../../src/engine/body/air';
import { gasScaleM } from '../../src/core/gas-scale';
import { airOf, WORLDS } from '../../src/kinds/planet/living/record';
import { HEIGHTS_DEG, wander } from '../../src/engine/body/eclipse-light';

const p = { ...WORLDS.wet, gravity: 9.81 }, air = airOf(p)!, bands = { channels: [0.61, 0.55, 0.465].map((um): [number, number][] => [[um, 1]]), z: 0 }, [out, paths = '1200000'] = process.argv.slice(2);
const C = channelsOf(air, p.gravity, bands), H = gasScaleM(air, p.gravity), kinds: number[][][][] = [[], []];
for (const el of HEIGHTS_DEG) { const both: number[][][] = [[], []]; C.forEach((c, i) => { const got = wander({ H, radiusM: 6.371e6, ground: 0.2, turns: { gas: c.gas, haze: (1 - c.peak) * c.scatter, hazeTakes: c.dust - c.scatter } }, el, Number(paths), 7 * el + i); got.forEach((v, k) => both[k]!.push(v.map(Math.round))); }); both.forEach((v, k) => kinds[k]!.push(v)); console.log(el, 'half within', both[0]!.map(v => v[6]), 'km H', H); }
if (out) writeFileSync(out, JSON.stringify(kinds) + '\n');
