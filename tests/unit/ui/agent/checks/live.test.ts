import { expect, it } from 'vitest';
import { LIVE_CHECKS, liveLines, worstFirst, type LiveFacts } from '../../../../../src/ui/agent/checks/live.dev';

const BODY = 'place-l-meadow>0/3/0/0/11>world';
const survey: NonNullable<LiveFacts['survey']> = { late: [], coarse: [], caps: [], stages: [], inside: [], refusals: [], refusalsDropped: 0, ground: [], over: 0, leftOut: 0, room: undefined, homes: [], wet: [{ of: 'world', share: .7 }], nowMs: 60_000, chosen: {} };
const surface = { laid: [BODY], coming: [], refused: [], shaders: { 'Ground far': 'ready' as const }, counts: {} };
const solid = { laid: ['world'], coming: [], refused: [], shaders: { 'oak shade': 'ready' as const, 'oak depth': 'ready' as const, 'oak hit': 'ready' as const }, counts: { placed: 9, drawnInstances: 9, forms: 2, formsHere: 2 } };
const none = { pixels: 0 };
const scan = { 'light that is no number': none, 'solids that are no number': none, solids: { pixels: 1000 }, things: { pixels: 80 }, 'solids known to depth but not to be seen': none, 'solids that send no light': none, 'solids in light shown black': none, 'light brighter than the star': none, water: { pixels: 500 }, 'water that no ray has met': { pixels: 20, at: [3, 4] as const } };
const sound: LiveFacts = { survey, without: [], refusals: [], hosts: { surface, solid }, soils: [BODY], lit: true, scan, counts: {}, view: 'light', nowMs: 60_000 };
const refusal = { maker: 'stuffs/deposits', key: 'stuffs|deposits|1/14/3/4', kind: 'failed', why: "Error: No job 'deposits' of 'stuffs'", times: 4, atMs: 0 };
const stage = { of: 'world', from: 'coarse', to: 'solved', pages: 40, mostM: 3, medianM: 1.29, reliefM: 4, shoreShare: 0, at: '1/9/3/4' };

const crowd = { moves: [], things: 60, placed: 4096, asked: 300_000, triangles: 1000, forms: 9, errorPx: 1, bytes: 98 << 20, dropped: 0, roomBytes: 98 << 20 };

const laid = (atMs: number) => ({ atMs, again: false, ready: true, note: { laid: true, says: '4 draws of 9 things', draws: 4, counts: { drawnInstances: 9, sentInstances: 9 } } });
const planted: readonly [check: keyof typeof LIVE_CHECKS, says: RegExp, state: 'fails' | 'late', facts: Partial<LiveFacts>][] = [
  ['refused', /stuffs\/deposits: Error: No job 'deposits' of 'stuffs' \(1 pieces, 4 times\)/, 'fails', { refusals: [refusal] }],
  ['refused', /1\/14\/3\/4: no room to keep it \(5 times/, 'fails', { survey: { ...survey, ground: [{ key: '1/14/3/4', why: 'no room to keep it', tries: 5, againMs: 9000 }] } }],
  ['unlit', /chosen but not laid for the light: nobody says why/, 'fails', { hosts: { surface: { ...surface, laid: [] } } }],
  ['undrawn', /oak casts shade and stands in depth but is not drawn: its shader was refused, binding 14/, 'fails', { hosts: { solid: { ...solid, shaders: { ...solid.shaders, 'oak hit': { why: 'binding 14' } } } } }],
  ['undrawn', /left 9 things in the picture and they cast shade, but the light met none of them/, 'fails', { hosts: { solid: { ...solid, counts: { ...solid.counts, shade: 1 } } }, scan: { ...scan, things: none } }],
  ['undrawn', /has not run since they changed: it last ran in frame 700 of 704\. Their shade is drawn/, 'fails', { hosts: { solid: { ...solid, hits: { prepared: 'b', laid: 'a', laidFrame: 700 }, counts: { ...solid.counts, shade: 1, prepared: 1, frame: 704 } } } }],
  ['undrawn', /not prepared for the picture: Things\. Fit placed things in 128 bytes/, 'fails', { hosts: { solid: { ...solid, refused: ['Things. Fit placed things in 128 bytes'], shaders: {}, counts: { frame: 7, prepared: 0 } } } }],
  ['undrawn', /9 of 9 things have no daylight for their frame yet: world/, 'late', { hosts: { solid: { ...solid, lacking: [{ what: 'daylight', count: 9, of: 9, frames: ['world'] }] } } }],
  ['undrawn', /9 things are placed and none is drawn/, 'late', { hosts: { solid: { ...solid, counts: { ...solid.counts, drawnInstances: 0 } } } }],
  ['laying', /last laid 3 s ago without things: the part of the things was not prepared: none of 9 things has a row on the chip\. 1 of the last 2 layings had no things/, 'fails', { hosts: { solid: { ...solid, layings: [laid(50_000), { ...laid(57_000), ready: false, note: { laid: false, says: 'the part of the things was not prepared: none of 9 things has a row on the chip' } }] } } }],
  ['laying', /last laid 3 s ago without things: 4 draws of 9 things\. The chooser left 0 of 9 copies in the picture of that very laying/, 'fails', { hosts: { solid: { ...solid, layings: [{ ...laid(57_000), note: { ...laid(0).note, counts: { drawnInstances: 0, sentInstances: 9 } } }] } } }],
  ['laying', /1 of the last 2 layings had no things, the latest 10 s ago: the pass was refused\. The last one has them/, 'late', { hosts: { solid: { ...solid, layings: [{ ...laid(50_000), note: { laid: false, says: 'the pass was refused' } }, laid(57_000)] } } }],
  ['scanned', /12 rays gave light that is no number/, 'fails', { counts: { lightRaysUnsound: 12 } }],
  ['scanned', /known to depth but not to be seen: 300 pixels, 30% of all with a solid, the last at 7 9/, 'fails', { scan: { ...scan, 'solids known to depth but not to be seen': { pixels: 300, at: [7, 9] } } }],
  ['black', /20% of the picture is black where a solid stands in light, the last at 7 9/, 'fails', { scan: { ...scan, 'solids in light shown black': { pixels: 200, at: [7, 9] } }, counts: { lightPixels: 1000 } }],
  ['bright', /5 pixels of solids are brighter than the star that lights them, which no glint can be, the last at 1086 272/, 'fails', { scan: { ...scan, 'light brighter than the star': { pixels: 5, at: [1086, 272] } } }],
  ['door', /Newer matter, such as waters, air or clouds, has waited 120 s for the picture to take it/, 'fails', { counts: { lightOwedMs: 120_000 } }],
  ['seas', /No pixel shows water, but 70% of the ground of world lies under it: 8788 triangles are laid for the light, and no pixel is marked by them/, 'fails', { scan: { ...scan, water: none }, counts: { waterTriangles: 13_515, lightWaterTriangles: 8788 } }],
  ['seas', /70% .*: 13515 triangles are in the scene, and none is laid for the light/, 'fails', { scan: { ...scan, water: none }, counts: { waterTriangles: 13_515 } }],
  ['seas', /70% .*: 0 tiles of water are chosen and none has a triangle/, 'fails', { scan: { ...scan, water: none } }],
  ['seas', /No pixel shows water: 9 triangles are laid/, 'late', { survey: { ...survey, wet: [] }, scan: { ...scan, water: none }, counts: { waterTriangles: 9, lightWaterTriangles: 9 } }],
  ['seas', /96% of the 500 pixels of water have no ray that met it, the last at 3 4/, 'late', { scan: { ...scan, 'water that no ray has met': { pixels: 480, at: [3, 4] } } }],
  ['coarse', /17 of ground are wrong by more than a pixel, the worst by 42 px/, 'late', { survey: { ...survey, coarse: [{ level: 'ground', count: 17, address: 'a', errorPx: 42 }] } }],
  ['dropped', /88 points of light are left out/, 'fails', { counts: { lightPointsLost: 88 } }],
  ['home', /home changed 20 s ago from 10\/263\/248\/270\/0 to 10\/247\/170\/179\/0/, 'late', { survey: { ...survey, homes: [{ atMs: 1000, from: '', to: '10/263/248/270/0' }, { atMs: 40_000, from: '10/263/248/270/0', to: '10/247/170/179/0' }] } }],
  ['room', /wrong by 240 px, 98 of 98 MB, 300000 copies asked, 4096 placed of 60 things, 9 forms, 1000 triangles, 0 things dropped/, 'fails', { survey: { ...survey, room: { ...crowd, errorPx: 240 } } }],
  ['capped', /wind of the climate of world stands at its most of 24 m\/s over 9% of its places/, 'fails', { survey: { ...survey, caps: [{ of: 'world', field: 'wind of the climate', unit: 'm/s', limit: 24, side: 'most', share: .09, count: 900 }] } }],
  ['moved', /moved by 1\.29 m in the median from coarse to solved, 32\.3% of the height of a page/, 'fails', { survey: { ...survey, stages: [stage] } }],
  ['inside', /The eye stands 47 m under the ground that is drawn on world/, 'fails', { survey: { ...survey, inside: [{ of: 'world', underM: 47 }] } }],
  ['moved', /20% changed between land and water/, 'fails', { survey: { ...survey, stages: [{ ...stage, medianM: 0, shoreShare: .2 }] } }],
  ['late', /60 ground: 50 planet\/relief waiting for a hand, 10 no job works on it\. The longest waits 12 s/, 'late', { survey: { ...survey, late: [{ kind: 'ground', names: Array.from({ length: 60 }, (_, i) => 'ground ' + i), blockedBy: { 'planet/relief waiting for a hand': 50, 'no job works on it': 10 }, longestMs: 12_000 }] } }],
  ['off', /galaxies left out of the picture, so the view volume shows nothing of it/, 'fails', { without: ['galaxies'], view: 'volume' }],
];

it('finds nothing on a sound page and has a planted fault for every check', () => {
  expect(liveLines(sound)).toEqual([]);
  expect([...new Set(planted.map(([check]) => check))].sort()).toEqual(Object.keys(LIVE_CHECKS).sort());
});
it.each(planted)('%s names its planted fault: %s', (check, says, state, change) => {
  const lines = LIVE_CHECKS[check]({ ...sound, ...change });
  expect(lines).toHaveLength(1);
  expect(lines[0]).toMatchObject({ state, says: expect.stringMatching(says), next: expect.any(String) });
});
it('puts what fails before what is late, and what is there by its nature nowhere', () => {
  const lines = liveLines({ ...sound, refusals: [refusal, { ...refusal, key: 'b', kind: 'nothing-there' }], survey: { ...survey, coarse: [{ level: 'ground', count: 1, address: 'a', errorPx: 900 }] } });
  expect(worstFirst(lines).map(({ of }) => of)).toEqual(['refused work', 'too coarse']);
});
it('prints the room for things also when it is enough', () => {
  expect(liveLines({ ...sound, survey: { ...survey, room: crowd } })).toEqual([expect.objectContaining({ of: 'room for things', state: 'healthy' })]);
});
it('goes on with every check of the page when the frame worker is silent', () => {
  const lines = liveLines({ ...sound, survey: null, counts: { lightPointsLost: 5 }, hosts: { surface: { ...surface, laid: [] }, solid } });
  expect(lines.map(({ of }) => of)).toEqual(['chosen, not lit', 'dropped']);
});
it('goes on past a check that breaks and names it', () => {
  const lines = liveLines({ ...sound, without: ['galaxies'] }, { broken: () => { throw Error('planted'); }, off: LIVE_CHECKS.off });
  expect(lines.map(({ of, says }) => [of, says])).toEqual([['the check broken', 'It broke: Error: planted'], ['switched off', expect.stringContaining('galaxies')]]);
});
