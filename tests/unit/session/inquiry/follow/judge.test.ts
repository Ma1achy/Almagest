import { expect, it } from 'vitest';
import { expectedThings, sentenceOf, stepsOf } from '../../../../../src/session/inquiry/follow/judge.dev';
import type { Followed, FollowReply, PageState } from '../../../../../src/session/inquiry/follow/told';

const BODY = 'place-l-meadow>0/3/0/0/11>world';
const part: Followed = { address: `${BODY}>ground 1/14/7084/5462`, level: 'ground', body: BODY, depthM: 100, chosen: { distanceM: 100, radiusPx: 40, errorPx: .8 }, made: 'ready', rows: 1536, late: [], work: [], setbacks: [] };
const reply: FollowReply = { parts: [part], without: [], over: 0, leftOut: 0, late: 0 };
const surface = { laid: [BODY], coming: [], refused: [], shaders: { 'Ground far': 'ready' as const }, counts: {} };
const light = { laid: true, solid: { distanceM: 100, emitter: 0, normal: [0, 0, 1] as const, leavingWm2Sr: [1, 1, 1] as const, through: [0, 0, 0] as const }, waterTriangle: null, shownWm2Sr: [1, 1, 1] as const };
const page: PageState = { lit: true, hosts: { surface }, refusals: [], faults: [], light, settled: true, screenRgb8: [90, 80, 70] };
const stop = (of: FollowReply, at: PageState) => { const steps = stepsOf(of, at), found = steps.find(({ is }) => is === 'fails' || is === 'waits'); return [found?.step, sentenceOf('It', steps)] as const; };
const with_ = (change: Partial<Followed>): FollowReply => ({ ...reply, parts: [{ ...part, ...change }] });

it('says that nothing stands there yet while things are late, and takes the sky for the sky when none are', () => {
  const empty = { ...reply, parts: [] }, late = { ...empty, late: 2, lateSays: 'web stands; opening galaxy' }, { light: _, ...dark } = page;
  expect(stop(late, dark)).toEqual(['asked', 'It waits at "asked". Nothing stands here yet, 2 late: web stands; opening galaxy.']);
  expect(stop(late, { ...page, light: { ...light, solid: null } })).toEqual([undefined, expect.stringContaining('Not known: asked')]);
  expect(stop(empty, { ...page, light: { ...light, solid: null } })).toEqual([undefined, expect.stringContaining('goes through every step')]);
});

it('goes through every step of a sound pixel', () => {
  expect(stop(reply, page)).toEqual([undefined, 'It goes through every step that can be read. The screen shows RGB 90 80 70']);
});

const refused = `Surface ${BODY} substances did not load: Error: No job 'deposits' of 'stuffs'`;
const nan = { ...light, solid: { ...light.solid, leavingWm2Sr: [NaN, 1, 1] as const } };
const faults: readonly [what: string, step: string, says: RegExp, reply: FollowReply, page: PageState][] = [
  ['a job that goes by the name of another card', 'drawn', /refused as a whole.*No job 'deposits' of 'stuffs'/, reply, { ...page, hosts: { surface: { ...surface, laid: [], refused: [refused] } }, light: { ...light, laid: false, solid: null } }],
  ['the same refusal once the pass has forgotten it', 'drawn', /not laid, and nobody says why/, reply, { ...page, hosts: { surface: { ...surface, laid: [] } } }],
  ['a page whose making is refused', 'made', /refused 4 times \(no room to keep it\).*8\.0 s/, with_({ made: 'missing', setbacks: [{ what: '1/14/7084/5462', why: 'no room to keep it', tries: 4, againMs: 8000 }] }), page],
  ['a page that is late', 'made', /planet\/relief is waiting for a hand, for 5\.0 s/, with_({ made: 'missing', work: [{ maker: 'planet/relief', state: 'waiting for a hand', waitedMs: 5000, askedPx: 9 }] }), page],
  ['a late page that nobody makes', 'made', /no job works on it/, with_({ made: 'missing', late: ['ground 1/14/7084/5462'] }), page],
  ['a late page when the frame worker is silent', 'made', /which job holds it is not known: The frame worker gave no answer/i, with_({ made: 'missing', silent: 'The frame worker gave no answer in 5 s' }), page],
  ['a shader on its way', 'drawn', /compiling: Ground far/, reply, { ...page, hosts: { surface: { ...surface, laid: [], shaders: { 'Ground far': 'coming' } } } }],
  ['a crack in the ground', 'met by the light', /met nothing here/, reply, { ...page, light: { ...light, solid: null } }],
  ['light behind the page that stands there', 'met by the light', /went past it and met a solid at 9000 m/, reply, { ...page, light: { ...light, solid: { ...light.solid, distanceM: 9000 } } }],
  ['light that is no number', 'lit', /no number: NaN 1 1/, reply, { ...page, light: nan }],
  ['a tree of the finest leaves', 'lit', /known to depth but lets 100% of what is behind it through/, reply, { ...page, light: { ...light, solid: { ...light.solid, through: [.996, .996, .996] } } }],
  ['black ground', 'lit', /0 W\/m2\/sr in every band/, reply, { ...page, light: { ...light, solid: { ...light.solid, leavingWm2Sr: [0, 0, 0] } } }],
  ['a picture that is no number', 'resolved', /in the picture is no number/, reply, { ...page, light: { ...light, shownWm2Sr: [NaN, NaN, NaN] } }],
  ['a level left out', 'asked', /galaxies is left out/, { ...reply, parts: [], without: ['galaxies'] }, page],
];
it.each(faults)('stops at the step that fails for %s', (_, step, says, of, at) => {
  const [found, sentence] = stop(of, at);
  expect(found).toBe(step);
  expect(sentence).toMatch(says);
});

const oak = { key: 'oak 7', program: 'oak', frame: 'world', distanceM: 30, radiusM: 4, levels: [2], resident: true };
type Solid = NonNullable<Parameters<typeof expectedThings>[1]>;
const solid: Solid = { laid: ['world'], coming: [], refused: [], shaders: { 'oak shade': 'ready', 'oak depth': 'ready', 'oak hit': 'ready' }, counts: { shade: 1, placed: 9, prepared: 1, frame: 704 }, hits: { prepared: 'b', laid: 'b', laidFrame: 704 } };
const nothing = { light: { ...light, solid: null } };
const cases: readonly [what: string, step: string, is: string, says: RegExp, crossing: Partial<typeof oak>, state: Partial<Solid>, seen: Parameters<typeof expectedThings>[2]][] = [
  ['its form is not made', 'made', 'waits', /no level of its form is made yet/, { levels: [] }, {}, nothing],
  ['its form is not on the chip', 'uploaded', 'waits', /none of its levels 2 is on the chip/, { resident: false }, {}, nothing],
  ['its shader is compiling', 'drawn', 'waits', /shader for light is coming\. It casts shade all the same/, {}, { shaders: { ...solid.shaders, 'oak hit': 'coming' } }, nothing],
  ['its shader is refused', 'drawn', 'fails', /refused, binding 14/, {}, { shaders: { ...solid.shaders, 'oak hit': { why: 'binding 14' } } }, nothing],
  ['its world has no light yet', 'drawn', 'waits', /held back, 9 of 9 things have no daylight for their frame yet: world/, {}, { lacking: [{ what: 'daylight', count: 9, of: 9, frames: ['world'] }] }, nothing],
  ['its frame has no row', 'drawn', 'fails', /stand in a frame that the picture has no row for: world/, {}, { lacking: [{ what: 'space', count: 9, of: 9, frames: ['world'] }] }, nothing],
  ['no row is on the chip', 'uploaded', 'waits', /9 of 9 things have no row on the chip yet/, {}, { lacking: [{ what: 'rows', count: 9, of: 9, frames: ['world'] }] }, nothing],
  ['the whole pass gave up', 'uploaded', 'fails', /not prepared for the picture: Things\. Fit placed things/, {}, { refused: ['Things. Fit placed things in 128 bytes'], counts: { frame: 7, prepared: 0 } }, nothing],
  ['the pass that lays it was skipped', 'met by the light', 'fails', /has not run since they changed: it last ran in frame 700 of 704\. It casts shade all the same/, {}, { hits: { prepared: 'b', laid: 'a', laidFrame: 700 } }, nothing],
  ['the pass that lays it never drew', 'met by the light', 'fails', /has never drawn any/, {}, { hits: { prepared: 'b' } }, nothing],
  ['the ground hides it', 'met by the light', 'holds', /hidden by what the light met before it/, {}, {}, { light: { ...light, solid: { ...light.solid, distanceM: 3 } } }],
  ['the light met it', 'met by the light', 'holds', /the light met it/, {}, {}, { light, met: { thing: 'oak 7', share: 1 } }],
  ['only its ball is known to be there', 'met by the light', 'not known', /goes through its ball/, {}, {}, nothing],
];
it.each(cases)('tells of a thing expected along the ray that %s', (_, step, is, says, crossing, state, seen) => {
  expect(expectedThings([{ ...oak, ...crossing }], { ...solid, ...state }, seen)).toMatchObject([{ step, is, says: expect.stringMatching(says) }]);
});
