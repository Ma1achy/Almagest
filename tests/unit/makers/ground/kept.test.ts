/** What the page keeps of each living and stony place (src/makers/ground/kept.ts): GROUND_KEPT=1 npx vitest run tests/unit/makers/ground/kept.test.ts writes src/makers/ground/kept.json from the makers. */
import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { FUNGI_IDS, fungiSky } from '../../../../src/makers/flora/fungi';
import { SMALL_IDS, isSmall, smallSky } from '../../../../src/makers/fauna/small/pictures';
import { LIVING_ALONE, livingSky } from '../../../../src/makers/flora/sites/all';
import { OF_CASTS } from '../../../../src/makers/flora/sites/caused';
import { MAKERS as STONY, groundSoon } from '../../../../src/makers/ground/core';
import { keptOf, type Kept } from '../../../../src/makers/ground/kept';
import { isFungi, isLiving, viewOf, type Maker } from '../../../../src/makers/ground/makers';
import { world } from '../../../../src/kinds/planet/land/ground/relief';
import { keyOf } from '../../../../src/kinds/planet/living/ground/relief';
import { wet } from '../../../../src/kinds/planet/living/record';
import { spotOn, type At } from '../../../../tools/ground/spots';
import { placeBall } from '../../../../src/ui/search/by-name';

const FILE = new URL('../../../../src/makers/ground/kept.json', import.meta.url), ALL: readonly Maker[] = [...STONY, ...LIVING_ALONE, ...FUNGI_IDS, ...SMALL_IDS], fine = (v: readonly number[]) => v.map(x => Math.round(x * 1e5) / 1e5) as [number, number, number];
/** Solved lands, small green things and small animals take their makers up to a minute each. Their eyes are written by tools/ground/keep-slow.ts and only read here; niches.test.ts and fungi.test.ts ask the makers for some. */
const SLOW = (m: Maker) => m.startsWith('n-') || m.startsWith('m-') || isSmall(m);
/** Places on one globe have one spot and one level. Its key leaves out who is put there, and the airs that do not move the land. */
const spots = new Map<string, { at: At; level: number; rise: number }>();
async function said(m: Maker): Promise<Kept> {
  if (!isLiving(m) && !isFungi(m) && !isSmall(m)) await groundSoon(m as (typeof STONY)[number]);
  const sky = isLiving(m) ? livingSky(m) : isFungi(m) ? fungiSky(m) : isSmall(m) ? smallSky(m) : undefined, of = (at: At) => placeBall(m, { at, sky }), { land, radiusM } = of([0, 0, 0]), sea = !!land!.planet && wet(land!.planet), key = JSON.stringify([land!.planet ? keyOf(land!.planet, radiusM) : [land!.seed, land!.gravity, land!.oldestGyr, radiusM]]);
  let spot = spots.get(key);
  if (!spot) { const { at, rise } = process.env.GROUND_KEPT ? spotOn(land!, radiusM, sea) : { at: keptOf(m).at, rise: 0 }; spots.set(key, spot = { at, rise, level: Math.round(world(of(at).land!, radiusM).placed!.level * 1000) / 1000 }); console.log('globe', m, at.join(' '), 'level', spot.level, 'steepest', spot.rise.toFixed(4)); }
  // Dry land where there is a sea, which covers what lies lower; elsewhere near the zero that its air is counted from.
  const { at, level } = spot; if (sea) expect(level, m).toBeGreaterThan(50); expect(Math.abs(level), m).toBeLessThan(800);
  // `star` is its heat and light; the old night place has the colour of a lamp under that word, which nobody here reads.
  const v = SLOW(m) ? keptOf(m) : viewOf(m); return { at, level, eye: fine(v.eye), look: fine(v.look), fov: v.fov, ...sky && { sky: Object.fromEntries((['sun', 'haze', 'thick', 'mist', 'mistg', 'fog', 'star'] as const).filter(k => sky[k] !== undefined && (k !== 'star' || sky[k]!.length === 2)).map(k => [k, sky[k]])) } };
}
it('is what the makers say, for every place', async () => {
  const out: Record<string, Kept> = {}; for (const m of ALL) { /* Vitest's own messages must get through between the makers. */ await new Promise(r => setTimeout(r, m === ALL[0] ? 400 : 20)); out[m] = await said(m); }
  const was = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Kept>, others = Object.keys(was).filter(k => !(ALL as readonly string[]).includes(k));
  // The imagined places and those of old ages stand in the same file, with a spot and a level alone (alien-sites.test.ts).
  if (process.env.GROUND_KEPT) writeFileSync(FILE, `{\n${[...ALL, ...others].map(m => `${JSON.stringify(m)}:${JSON.stringify(out[m] ?? was[m])}`).join(',\n')}\n}\n`);
  const had = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Kept>; expect(Object.keys(had).filter(k => had[k]!.eye && !OF_CASTS.includes(k)).sort()).toEqual([...ALL].sort());
  for (const m of ALL) { const a = out[m]!, b = had[m]!; expect(b.at, m).toEqual(a.at); expect(b.level, m).toBeCloseTo(a.level, 2); for (const k of ['eye', 'look'] as const) a[k].forEach((x, i) => expect(b[k][i], `${m} ${k}`).toBeCloseTo(x, 4)); expect(b.fov, m).toBeCloseTo(a.fov, 4); expect(b.sky, m).toEqual(a.sky); }
}, 600_000);
