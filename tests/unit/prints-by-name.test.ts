/** Every place that opens by name does so in the film of its own old program, with what its old view gave the developing. Making the places is slow, so this is a file of its own beside old-prints.test.ts, a test to a part. */
import '../../src/alien/ossar-code';
import { expect, it } from 'vitest';
import type { OldFilmId } from '../../src/graph/looks';
import { systemOf } from '../../src/photometric/body/living/scenes';
import { besideLook } from '../../src/photometric/observe/scene-exposure';
import { channelBands } from '../../src/photometric/spectra';
import { defaultSessionState } from '../../src/session/renderer-session';
import { LIVING_ALONE, livingPlace } from '../../src/flora/sites/all';
import { nicheOf } from '../../src/ground/niches';
import { NAMED } from '../../src/ui/by-name';
import { livingPrint } from '../../src/ui/old-prints';

const LIMIT = 300000, o = defaultSessionState(800, 500).obs, bands = { channels: channelBands(o), z: 0 };
/** Each place is made once in this file. */
const kept = new Map<string, ReturnType<(typeof NAMED)[number]['make']>>();
const made = (id: string) => { let s = kept.get(id); if (!s) kept.set(id, s = NAMED.find(n => n.id === id)!.make(0n)); return s; };
const of = (id: string) => made(id).printed;
const FILMS: Record<string, OldFilmId> = { 'alien-hassock': 'studio-worlds', 'alien-hotplate': 'other-life', 'alien-plain': 'cinematic-light', 'alien-at-veil': 'cinematic-light', 'alien-limn': 'wild-worlds', 'alien-sel': 'living-ground', 'alien-rollers': 'living-ground', 'place-meadow': 'living-ground', 'place-l-taiga': 'living-ground', 'place-s-wood': 'living-ground-1', 'place-bog': 'cinematic-light', 'ground-mars': 'ground-close', 'ground-river-peat': 'living-ground-1', 'ground-valley': 'photo-real', 'ground-beech-wood': 'photo-real' };
Object.assign(FILMS, { 'alien-ember-eye': 'living-ground', 'alien-slag-stand': 'other-life', 'alien-latch-door': 'cinematic-light', 'alien-tool-yard': 'cinematic-light', 'alien-folk-attic': 'cinematic-light', 'alien-isle-storm': 'studio-worlds', 'alien-dark-1': 'rock-world', 'age-jehol-lake': 'cinematic-light', 'age-last-day': 'cinematic-light' });

for (const [part, chunk] of [0, 1, 2, 3].map(k => [k + 1, Object.entries(FILMS).filter((_, i) => i % 4 === k)] as const)) it(`opens places by name in the film of their own old program, part ${part} of 4`, () => {
  for (const [id, film] of chunk) { const s = made(id); expect(s.film, id).toBe(film); expect(s.seenIn, id).toBeUndefined(); expect(besideLook(s, o, bands), id).toBeDefined(); }
}, LIMIT);
it('gives the developing what the old views gave it', () => {
  for (const id of ['wet-world', 'dry-world', 'thick-world', 'giant-world']) expect(systemOf(id)!.film).toBe('living-planet');
  expect(of('alien-rimesun')).toEqual({ stops: 1.7, box: [.72, .02, .98, .3] }); expect(of('ground-mars')).toEqual({ stops: .1, adapt: .6 }); expect(of('place-l-day-moon')).toEqual({ auto: true, night: 1 }); expect(of('alien-vesper')).toEqual({ stops: -.3, adapt: .5, auto: true });
  // Peoples, tools and folk by the words their views gave the developing; ages by finals.txt; one exposure given outright by impact.sh.
  expect(of('alien-toll-town')).toEqual({ stops: 1.5, warm: .45, light: [1.9, .75, .12] }); expect(of('alien-weft-door')).toEqual({ stops: -.25, contrast: 1.75 }); expect(of('alien-tool-reef')).toEqual({ stops: -.9 }); expect(of('alien-slag-stand')).toEqual({ stops: -.35 }); expect(of('alien-moor-stand')).toEqual({ stops: -.05 }); expect(of('alien-isle-storm')).toEqual({ stops: -.9 });
  expect(of('alien-ember-eye')!.auto).toBe(true); expect(of('age-jehol-lake')).toEqual({ stops: 1.2 }); expect(made('age-last-day').exposed).toBeCloseTo(-.42, 2);
  // A light that does not depend on the picture: longday, 2^-7 of the raw light, whose star sends W a square metre and micrometre as a black body of 5800 K does.
  expect(made('alien-longday').exposed).toBeCloseTo(-7 + Math.log2(1.191043e8 / (.55 ** 5 * Math.expm1(14387.77 / (.55 * 5800))) * 7e-5 / Math.PI), 9);
}, LIMIT);
it('keeps for the page what the records of growing places say', () => {
  // The solved lands are asked the same where they are made (kinds/niche-lands.ts).
  for (const id of LIVING_ALONE) { if (id === 'bog' || nicheOf(id)) continue; const { film, printed } = livingPrint(id), s = livingPlace(id).sky as Record<string, number | undefined>; expect(film, id).toBe(id.startsWith('s-') || id === 'autumn wood' ? 'living-ground-1' : 'living-ground'); expect([printed!.adapt ?? 0, printed!.night ?? 0], id).toEqual([s.adapt ?? 0, s.night ?? 0]); if (film === 'living-ground') expect(printed!.stops ?? 0, id).toBe(s.stops ?? 0); }
}, LIMIT);
