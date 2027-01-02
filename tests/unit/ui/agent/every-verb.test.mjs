import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import ts from 'typescript';
import { parse, verbs, wordsOf } from '../../../../src/ui/verbs.mjs';
import { EXAMPLE_SKIPS, examples, extraExamples, judged, proveViews, runExtraExample } from '../../../../tools/cli/inspect/every-verb.mjs';
import { effects } from '../../../../tools/cli/inspect/verb-effects.mjs';
import { builtEffects } from '../../../../tools/cli/inspect/built-effects.mjs';
import { landEffects } from '../../../../tools/cli/inspect/land-effects.mjs';
import { skyEffects } from '../../../../tools/cli/inspect/sky-effects.mjs';
import { verbVisit } from '../../../../tools/cli/inspect/verb-visit.mjs';
import { mcp } from '../../../../tools/cli/mcp.mjs';
import { pngBytes } from '../../../../tools/cli/png.mjs';
import { NONE } from '../../../../src/universe/common';
import { HOME } from '../../../../src/universe/address/home';
import { keyOf } from '../../../../src/universe/rows';

it('has one example and a specific effect test for every registered verb', () => {
  const names = verbs.map(v => v.name).sort();
  for (const on of ['twin','screen','soft','chip']) {
    const calls = examples(on);
    expect(calls.map(words => words[0]).sort()).toEqual(names);
    expect(calls.at(-1)).toEqual(['close']);
    for (const name of ['first-bad', 'capture', 'replay', 'gate', 'inspect', 'known', 'timeline']) {
      expect(parse(calls.find(words => words[0] === name)).name).toBe(name);
    }
  }
  expect(Object.keys(effects).sort()).toEqual(names);
});

it('defines each verb effect once across the inspection tables', () => {
  const tables = { 'verb-effects': 'effects', 'built-effects': 'builtEffects', 'land-effects': 'landEffects', 'sky-effects': 'skyEffects',
    'diagnostic-effects': 'diagnosticEffects' };
  const keys = Object.entries(tables).flatMap(([file, table]) => {
    const url = new URL(`../../../../tools/cli/inspect/${file}.mjs`, import.meta.url);
    const source = ts.createSourceFile(file, readFileSync(url, 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    const names = source.statements.filter(ts.isVariableStatement).flatMap(statement => [...statement.declarationList.declarations]);
    const record = names.find(name => name.name.getText() === table)?.initializer;
    if (!record || !ts.isObjectLiteralExpression(record)) throw Error('Expected an effect table in ' + file);
    return record.properties.filter(ts.isPropertyAssignment).map(({ name }) =>
      ts.isStringLiteral(name) ? name.text : name.getText());
  });
  expect(keys.sort()).toEqual(verbs.map(verb => verb.name).sort());
});

it('checks the effect of each added diagnostic and rejects a planted fault', () => {
  const argsFor = name => examples('soft').find(words => words[0] === name).slice(1);
  const check = (name, answer, gives, observed = {}) => {
    const context = { args: argsFor(name), ...observed };
    expect(judged(name, answer, context).holds, name).toBe(true);
    expect(judged(name, gives, context).holds, name).toBe(false);
  };

  const found = 'b'.repeat(40), firstBad = {
    found, view: 'meadow', check: 'doctor refused work', asked: 2, says: 'refused work: no maker',
    log: [{ commit: 'a'.repeat(9), is: 'good' }, { commit: found.slice(0, 9), is: 'bad', says: 'refused work: no maker' }],
  };
  check('first-bad', firstBad, { ...firstBad, found: 'c'.repeat(40) });

  const capture = { bytes: 256, folder: 'capture-meadow', passes: ['body', 'light', 'expose'], late: 0, next: 'replay capture-meadow' };
  check('capture', capture, { ...capture, passes: ['body', 'expose'] });
  const ray = { lightWm2Sr: [1, 2, 3], through: [0.5, 0.5, 0.5] };
  const replay = { x: 160, y: 120, replayed: ray, captured: { ray, resolved: ray } };
  check('replay', replay, { ...replay, x: 161 });
  check('replay', replay, { ...replay, captured: { ray } });

  const arrival = {
    frames: 4, stoodMs: 2, settledMs: 5, whole: { curve: [{ atMs: 5, share: 0 }] }, jumps: [],
    thrown: { rays: 1, raysSent: 4, thrownMs: 1, workMs: 2 },
  };
  const gate = { place: 'meadow', by: 'cut', units: { byMs: 'ms since the place was asked for' },
    arrivals: [{ ...arrival, name: 'first' }, { ...arrival, name: 'again' }] };
  check('gate', gate, { ...gate, arrivals: gate.arrivals.slice(0, 1) });

  const cracks = { widthPx: 10, heightPx: 10, worst: [{ of: 'crack', x: 5, y: 6 }],
    summary: { groundPixels: 50, 'cracks judged': 25, 'rims seen': 12, 'sky where the ground stands': 1 } };
  check('inspect', cracks, { ...cracks, worst: [{ ...cracks.worst[0], x: cracks.widthPx }] });

  const wind = { id: 'wind-at-its-cap', cause: 'wind at cap', mend: 'balance drag', checks: ['at a cap'], tests: ['caps.test.ts'] };
  check('known', { faults: [wind] }, { faults: [{ ...wind, checks: [] }] });

  const started = { started: true, next: 'go PLACE --arrive, then timeline' };
  const timeline = { sinceMs: 3, units: { waitedMs: 'ms' }, chain: [], waits: [], rows: [] };
  check('timeline', started, { ...started, started: false }, { timeline });
  expect(judged('timeline', started, { timeline: { ...timeline, units: {} } }).holds).toBe(false);
});

it('rejects a stale setting, a wrong unit, a moved visitor, a false sum and an absent file', () => {
  const set = { unit: 'degrees', before: 45, after: 40 };
  expect(judged('set', set, { pose: { fovYDeg: 45 } }).holds).toBe(false);
  expect(judged('set', { ...set, unit: 'radians' }, { pose: { fovYDeg: 40 } }).holds).toBe(false);
  expect(judged('set', set, { pose: { fovYDeg: 40 } }).holds).toBe(true);
  const hunt = { state: 'done', checked: 1, matches: [{ address: '7/0/0/0', facts: { worstRatio: 1 } }] };
  expect(judged('hunt', hunt, { from: { x: 1 }, to: { x: 2 } }).holds).toBe(false);
  const pixel = { x: 160, y: 120, screenRgb8: [4,5,6], differenceRgb8: [0,0,0], parts: [{ sent: [4,4,6] }] };
  expect(judged('pixel', pixel, { on: 'chip' }).holds).toBe(false);
  expect(judged('look', { out: 'absent.png' }, {}).holds).toBe(false);
  expect(judged('proof', { rows: [{ name: 'seam', verdict: 'fails', evidence: {} }] }, {}).holds).toBe(false);
  expect(judged('proof', { rows: [{ name: 'seam', verdict: 'holds', evidence: { distanceM: 2 } }] }, {}).holds).toBe(true);
  expect(judged('record', { agrees: true, frames: 1 }, {}).holds).toBe(false);
  expect(judged('minerals', { body:'A', minerals:{ a:.6, b:.2 } }, {}).holds).toBe(false);
  expect(judged('life', { energyWm2:{ producer:1, eater:0, hunter:0, decomposer:0 }, kinds:[] }, {}).holds).toBe(true);
});

it('rejects an empty successful answer for each new inspection verb', () => {
  for (const name of Object.keys({ ...builtEffects, ...landEffects, ...skyEffects })) {
    expect(judged(name, {}, {}).holds, name).toBe(false);
  }
});

it('checks addressed map units and reads the overlay strength back from the visit', () => {
  const address = '10/35/-9/-16/0>9/0/1/1/69>A1';
  const args = [address];
  const field = { id: 'height', name: 'Height', unit: 'm' };
  const maps = { address, moment: '0', maps: [field], missing: [] };
  expect(judged('maps', maps, { args }).holds).toBe(true);
  expect(judged('maps', { ...maps, maps: [{ ...field, unit: undefined }] }, { args }).holds).toBe(false);
  expect(judged('maps', { ...maps, address: '10/35/-9/-16/0' }, { args }).holds).toBe(false);

  const row = { name: 'star-marks', label: 'Star marks', shows: 'Stars and bodies', strength: .5, through: false };
  const overlays = [row];
  expect(judged('overlay', { overlays }, { overlays }).holds).toBe(true);
  expect(judged('overlay', { overlays }, { overlays: [{ ...row, strength: 0 }] }).holds).toBe(false);
  expect(judged('overlays', { overlays }, {}).holds).toBe(true);
  expect(judged('overlays', { overlays: [{ ...row, strength: 2 }] }, {}).holds).toBe(false);
});

it('requires a missing shot date to have a reason and a replayable comparison to have a date', () => {
  const ready = { name: 'ready', address: 'world', old: 'old.png', date: 0, seed: 1, lensDeg: 60, eye: { spotDeg: [0, 0] } };
  const pending = { ...ready, name: 'pending', date: null, reason: 'The comparison date is missing.' };
  expect(judged('shots', { shots: [ready, pending] }, {}).holds).toBe(true);
  expect(judged('shots', { shots: [ready, { ...pending, reason: undefined }] }, {}).holds).toBe(false);
  expect(judged('shots', { shots: [pending] }, {}).holds).toBe(false);
});

it.each([
  ['early-flight', () => import('../../../../src/kinds/cosmos/primordial/plug'), d => ({ ...d, waypoints: d.waypoints.toReversed() })],
  ['motion', () => import('../../../../src/engine/render/motion/plug'), d => ({ ...d, vectors: { ...d.vectors, movingPixels: 0 } })],
  ['reef', () => import('../../../../src/makers/life/reef/plug'), d => ({ ...d, stonyCorals: [] })],
  ['rock-wall', () => import('../../../../src/kinds/land/rock-wall/plug'), d => ({ ...d, landforms: [] })],
  ['shots', () => import('../../../../src/session/flight/plug'), d => ({ ...d, shots: d.shots.map(shot => ({ ...shot, address: null })) })],
  ['strange', () => import('../../../../src/makers/cosmos/strange/plug'), d => ({ ...d, worlds: [] })],
  ['bubble', () => import('../../../../src/kinds/cosmos/primordial/plug'), d => ({ ...d, meanFrontMpc: d.maxFrontMpc + 1 }), { address: keyOf(HOME) }],
  ['deep-field', () => import('../../../../src/kinds/cosmos/primordial/plug'), d => ({ ...d, noiseSigmaNJy: [0, 0, 0] }), { scope: ['--from-mpc', '3200', '--slices', '1'] }],
])('judges the advertised %s answer by its measured effect', async (name, load, plant, { address = null, scope = [] } = {}) => {
  const { default: plug } = await load();
  const [verb, ...args] = examples('twin').find(words => words[0] === name);
  const replaced = new Set(scope.filter(word => word.startsWith('--')));
  const kept = [];
  for (let i = 0; i < args.length; i++) {
    if (replaced.has(args[i])) { i++; continue; }
    kept.push(args[i]);
  }
  const asked = parse([verb, ...kept, ...scope]);
  const answer = await plug.verbs.find(card => card.name === name).answer({
    ...asked, seed: 1, how: NONE, moment: 0n, address,
  });
  expect(answer.ok, JSON.stringify(answer.error)).toBe(true);
  expect(judged(name, answer.value, { args }).holds, JSON.stringify(answer.value)).toBe(true);
  expect(judged(name, plant(answer.value), { args }).holds).toBe(false);
});

it('checks a resolved ionisation front and a measured deep-field exposure', () => {
  const bubble = {
    address: '10/-15/9/10/0', redshift: 11, photonsPerS: 1e54, boxAcrossMpc: 12,
    meanFrontMpc: 2, maxFrontMpc: 3, units: { meanFrontMpc: 'cMpc' },
  };
  const field = {
    exposureS: 600, fovArcsec: 120, galaxies: 40, maxRedshift: 10, highZCount: 2,
    noiseSigmaNJy: [9, 7, 6], unresolvedWm2Sr: [1e-9, 2e-9, 1e-9], units: { noiseSigmaNJy: 'nJy' },
  };
  const front = { args: ['--z', '11'] }, exposure = { args: ['--exposure', '600'] };
  expect(judged('bubble', bubble, front).holds).toBe(true);
  expect(judged('bubble', { ...bubble, meanFrontMpc: bubble.maxFrontMpc + 1 }, front).holds).toBe(false);
  expect(judged('deep-field', field, exposure).holds).toBe(true);
  expect(judged('deep-field', { ...field, noiseSigmaNJy: [0, 0, 0] }, exposure).holds).toBe(false);
});

it('requires addressed things and populated animal rows from their examples', () => {
  const args = ['10/35/-9/-16/0>9/0/1/1/69>A1', '1', '0', '0', '10', '0.1', '8'];
  const thing = { address: args[0] + '>thing tree-5', kind: 'tree', heightM: 4 };
  expect(judged('things', [thing], { args }).holds).toBe(true);
  expect(judged('things', [], { args }).holds).toBe(false);
  expect(judged('things', [{ address: thing.address }], { args }).holds).toBe(false);
  const numbers = { areaM2: 1e6, moment: '0', populations: [] };
  expect(judged('minds', numbers, {}).holds).toBe(false);
  expect(judged('minds', { ...numbers, populations: [{ speciesId: 'hare', count: 1, expectedCount: 1.2 }] }, {}).holds).toBe(true);
});

it('reads both field angles of each instrument from the advertised observe command', async () => {
  const { observeVerb } = await import('../../../../src/observe/verb.ts');
  const card = verbs.find(v => v.name === 'observe');
  const result = await observeVerb(parse(wordsOf(card.bareExample)));
  expect(result.ok).toBe(true);
  expect(judged('observe', result.value, {}).holds).toBe(true);
  const [first, ...others] = result.value;
  expect(judged('observe', [{ ...first, fieldDeg: first.fieldDeg.slice(0, 1) }, ...others], {}).holds).toBe(false);
});

it('checks the changed camera, conserved leaf walk and two dated journey endpoints', () => {
  const camera = { focalLengthMm: 50, sensorShortMm: 24, focalPx: 500, fovYDeg: 27 };
  const cameraBefore = { focalPx: 300, fovYDeg: 45 };
  expect(judged('camera', camera, { cameraBefore, camera }).holds).toBe(true);
  expect(judged('camera', camera, { cameraBefore, camera: cameraBefore }).holds).toBe(false);
  expect(judged('camera', camera, { cameraBefore: camera, camera }).holds).toBe(false);
  const inward = {
    proof: 'leaf-to-atom', fromM: 0.1, toM: 1.7e-14, stepsVisited: ['atom', 'nucleus'],
    atomElement: 'Mg', atomAddress: 'inward cell:0/atom:0', directMatchesWalk: true, conserved: { maxShareDelta: 0 },
  };
  expect(judged('inward', inward, {}).holds).toBe(true);
  expect(judged('inward', { ...inward, directMatchesWalk: false }, {}).holds).toBe(false);
  const args = ['plan', 'system>A1', 'system>A2'];
  const journey = { from: { address: args[1] }, to: { address: args[2] }, pieces: [{ kind: 'coast' }], reference: 'system' };
  const arrival = { address: 'system', piece: 'coast', outsideS: 2, aboardS: 1 };
  expect(judged('journey', { journey, arrival }, { args }).holds).toBe(true);
  expect(judged('journey', { journey, arrival: { ...arrival, aboardS: 0 } }, { args }).holds).toBe(false);
  expect(judged('journey', { journey, arrival }, { args: ['plan', args[1], args[1]] }).holds).toBe(false);
});

it('refuses a census that loses an outcome and timing that drops the answer size', () => {
  const example = { address: '10/261/230/254/0>13/0/0/0/16394>A1', next: 'facts' };
  const census = { summary: { surveyed: 2 }, counts: [{ count: 1, examples: [example] }] };
  expect(judged('census', census, {}).holds).toBe(false);
  expect(judged('census', { ...census, counts: [{ count: 2, examples: [example] }] }, {}).holds).toBe(true);
  const late = { state: 'stopped', questions: [{ command: 'where', elapsedMs: 1, requestBytes: 8, answerBytes: 0 }] };
  expect(judged('late', late, {}).holds).toBe(false);
  expect(judged('late', { ...late, questions: [{ ...late.questions[0], answerBytes: 33 }] }, {}).holds).toBe(true);
});

it('checks queue measurements, climate shade difference and dated machine sites', () => {
  const ahead = { makers: [{ maker: 'land/patch', made: 1, ms: 2, bytes: 64, hits: 0, guesses: 1, used: 1 }],
    latePxS: 0, hits: 0, hitShare: 0, guesses: 1, used: 1, usedShare: 1 };
  expect(judged('ahead', ahead, {}).holds).toBe(true);
  expect(judged('ahead', { ...ahead, latePxS: -1 }, {}).holds).toBe(false);
  expect(judged('ahead', {}, {}).holds).toBe(false);
  const impact = { natural: { annualMeanKelvin: 288 }, worked: { annualMeanKelvin: 286.5 }, annualMeanChangeK: -1.5 };
  expect(judged('climate-impact', impact, {}).holds).toBe(true);
  expect(judged('climate-impact', { ...impact, annualMeanChangeK: -2 }, {}).holds).toBe(false);
  const site = { address: 'g>s>A1>thing mill/machine', parent: 'g>s>A1>thing mill', use: 'mill',
    direction: [0, 0, 1], heightM: 12, built: '100', why: 'Stream bend' };
  expect(judged('machine-sites', [site], {}).holds).toBe(true);
  expect(judged('machine-sites', [], {}).holds).toBe(false);
  expect(judged('machine-sites', [{ ...site, built: 100 }], {}).holds).toBe(false);
  const pops = { passed: true, checks: [{ name: 'planted-hole', caught: true, size: 1 }], units: { size: 'px-or-ratio' } };
  expect(judged('pops', pops, {}).holds).toBe(true);
  expect(judged('pops', { ...pops, passed: false }, {}).holds).toBe(false);
  expect(judged('pops', {}, {}).holds).toBe(false);
  const route = { departs: '0', arrives: '100', durationS: 10, aboardS: 9.5, legs: [{ kind: 'coast', says: 'free fall', durationS: 10 }] };
  expect(judged('route', route, {}).holds).toBe(true);
  expect(judged('route', { ...route, aboardS: 12 }, {}).holds).toBe(false);
  const sight = { sight: 'light-running', words: 'Light travels', wall: { centreMpc: [0, 0, 0], radiusMpc: 14000, temperatureK: 2.725, leftAtGyr: 0.00038, leftAt: '0' } };
  expect(judged('sight', sight, { args: ['light-running'] }).holds).toBe(true);
  expect(judged('sight', { ...sight, sight: 'everywhere' }, { args: ['light-running'] }).holds).toBe(false);
});

it('checks sky, light and life answers against the laws they state', () => {
  const holds = (name, answer, args = []) => judged(name, answer, { args }).holds;
  const refuses = (name, answer, args, broken) => {
    expect(holds(name, answer, args), name).toBe(true);
    for (const change of broken) expect(holds(name, { ...answer, ...change }, args), name + ' ' + JSON.stringify(change)).toBe(false);
  };
  const world = 'g>s>A1', galaxy = '10/273/448/247/0';
  refuses('air-ray', { address: world, momentTicks: '5', heightM: 50, cellM: 500, pressurePa: 36556, bandsUm: [0.43, 0.56], radianceWm2SrUm: [38, 63], transmission: [0.45, 0.49], why: ['Gas'] },
    [world], [{ address: 'g>s>A2' }, { transmission: [0.45, 1.2] }, { radianceWm2SrUm: [0, 0] }, { radianceWm2SrUm: [38] }]);
  refuses('galaxy-volume', { address: galaxy, positionKpc: [8.2, 0, 0.02], circularSpeedKmS: 210, haloMassMsun: 1.9e12, stellarMassMsun: 5e10, dustExtinctionPerKpc: 0.7, kExt: [0.9, 1, 1.2], albedo: [0.6, 0.6, 0.6], nebulaCount: 47184 },
    [galaxy, '8.2', '0', '0.02'], [{ positionKpc: [8.2, 0, 0] }, { haloMassMsun: 1e10 }, { albedo: [0.6, 1.1, 0.6] }]);
  const needs = ['solvent', 'energy', 'stuff', 'time'].map(of => ({ of, met: true, why: of }));
  const place = tried => [{ kind: 'ice-sea', seed: 7, verdict: { outcome: 'small', why: 'began', tried } }];
  expect(holds('elsewhere', place([{ chem: 'water-carbon', needs, could: true }]), ['places', '1'])).toBe(true);
  expect(holds('elsewhere', place([{ chem: 'water-carbon', needs, could: true }]), ['places', '2'])).toBe(false);
  expect(holds('elsewhere', place([{ chem: 'water-carbon', needs: needs.slice(1), could: true }]), ['places', '1'])).toBe(false);
  expect(holds('elsewhere', place([{ chem: 'water-carbon', needs: [{ ...needs[0], met: false }, ...needs.slice(1)], could: true }]), ['places', '1'])).toBe(false);
  const deal = { kind: 'seed', fromId: 'horse', toId: 'moss', share: 0.02, why: 'carried' };
  refuses('rounds', { dealings: [deal], burdens: [{ hostId: 'horse', takenGM2Yr: 3, grownGM2Yr: 1, breathedGM2Yr: 2 }], byWind: ['moss'] },
    ['dealings'], [{ dealings: [] }, { dealings: [{ ...deal, share: 1.5 }] }, { byWind: undefined }]);
  const step = { of: 'star', what: 'starlight', before: '1.000', after: '0.900', why: 'less light' };
  refuses('tree', { ageGyr: 4.5, changes: [{ kind: 'light', factor: 0.9, sinceGyr: 4.2 }], steps: [step] },
    ['knock', '4.5'], [{ ageGyr: 4 }, { changes: [] }, { steps: [{ ...step, after: step.before }] }]);
  const side = share => ({ ballistic: [share, share, share], single: [0.1, 0.1, 0.1], multiple: [0.2, 0.2, 0.2] });
  refuses('light-within', { thicknessM: 0.002, packets: 4096, events: 9, front: side(0.1), rear: side(0.05), absorbed: [0.25, 0.25, 0.25] },
    ['slab'], [{ absorbed: [0.25, 0.25, 0.2] }, { packets: 1 }]);
  const sent = Math.sin(35 * Math.PI / 180) / 1.52;
  refuses('optics', { thicknessM: 0.004, angleDeg: 35, index: 1.52, surfaceReflectance: 0.0457, pathLengthM: 0.004 / Math.sqrt(1 - sent ** 2), criticalAngleDeg: Math.asin(1 / 1.52) * 180 / Math.PI, beamTransmittance: [0.77, 0.81, 0.78], units: { pathLengthM: 'm' } },
    ['slab'], [{ pathLengthM: 0.004 }, { criticalAngleDeg: 45 }, { beamTransmittance: [0.77, 0.81, 1.78] }]);
  const ms = { pageLightMs: 1, gatherMs: 0, packMs: 0, uploadMs: 0 };
  refuses('light-picture', { pixels: 4, tiles: 1, passes: 1, samples: 9, primitiveCount: 2, matterUploadedBytes: 64, stride: 1, exact: false, settled: true, ...ms, units: Object.fromEntries(Object.keys(ms).map(key => [key, 'ms'])) },
    ['status'], [{ gatherMs: -1 }, { samples: 1.5 }, { units: {} }]);
});

it('searches commits through MCP in a separate tool session', async () => {
  const found = 'b'.repeat(40);
  const launched = [], closed = [];
  const server = mcp({ launch: async ({ name }) => {
    launched.push(name);
    return {
      on: 'twin', close() { closed.push(name); },
      run({ args }) {
        if (name === 'open') return { address: 'the open visit' };
        return { found, asked: 2, view: args[2], check: args[3], says: 'refused work: no maker',
          log: [{ commit: 'a'.repeat(9), is: 'good' }, { commit: found.slice(0, 9), is: 'bad', says: 'refused work: no maker' }] };
      },
    };
  } });
  const visit = verbVisit(server);
  try {
    await visit.start();
    await visit.call('open', { on: 'twin' });
    const [name, ...args] = examples('twin').find(words => words[0] === 'first-bad');
    const answer = await visit.run(name, args);
    expect(answer.ok, answer.error).toBe(true);
    expect(judged(name, answer.data, { args }).holds).toBe(true);
    expect(launched).toEqual(['open', 'first-bad']);
    expect(closed).toEqual(['first-bad']);
    expect((await visit.run('where', [])).data.address).toBe('the open visit');
  } finally { await server.close(); }
});

it('reads a bare page picture through MCP and refuses a file outside that visit', async () => {
  const picture = Buffer.alloc(70000, 5);
  let temp;
  const server = mcp({ launch: async () => ({
    info: { page: 'bare' }, close() {},
    run({ flags }) {
      temp = flags.out;
      expect(temp).toMatch(/^\.almagest-.*\.png$/);
      writeFileSync(temp, picture, { flag: 'wx' });
      return { out: temp };
    },
  }) });
  const visit = verbVisit(server);
  try {
    await visit.start();
    await visit.call('open', { on:'twin' });
    const response = await visit.call('look');
    expect(response.ok).toBe(true);
    expect(existsSync(temp)).toBe(false);
    const read = await visit.bytes(response.data.artifact.file);
    expect(read.ok && read.value.equals(picture)).toBe(true);
    expect((await visit.bytes('absent.png')).ok).toBe(false);
  } finally { await server.close(); }
});

it('proves each advertised view by running it and catches inert views and view faults', async () => {
  let current = 'none';
  let hasGround = false;
  const advertised = [
    { id: 'none', label: 'None' },
    { id: 'reef/cover', label: 'Reef cover' },
    { id: 'reef/depth', label: 'Planted inert reef view' },
    { id: 'clear/order', label: 'Faulting view' },
    { id: 'gpu-memory/owners', label: 'Chip owners' },
    { id: 'light-picture/plain', label: 'Plain picture' },
  ];
  const server = mcp({ launch: async () => ({
    info: { page: 'bare' }, close() {},
    run({ name, args }) {
      if (name === 'views') return advertised;
      if (name === 'view') {
        const next = args[0];
        if (next === 'reef/cover' && !hasGround) throw Object.assign(Error('reef/cover needs ground in view first'), { status: 2 });
        const before = current;
        current = next;
        return {
          before,
          after: next,
          changed: before !== next,
          ...next === 'gpu-memory/owners' && { reading: [{ id: next, label: 'Chip owners', panel: { rows: [{ label: 'flat', value: 1, unit: 'bytes' }] } }] },
        };
      }
      if (name === 'frame') {
        const marks = current === 'reef/cover' ? 4 : 0;
        const letters = current === 'reef/cover' ? 20 : 0;
        return {
          numbers: { patches: 1 },
          host: { marks, lines: 0, triangles: 3, letters },
          chosen: hasGround ? { ground: 2 } : { galaxies: 1 },
          errors: current === 'clear/order' ? ['Clear order view is not in yet.'] : [],
        };
      }
      if (name === 'status') {
        const mode = current === 'none' || current === 'light-picture/plain' ? 'light' : null;
        return { light: { mode, active: mode !== null }, faults: current === 'clear/order' ? ['Clear order view is not in yet.'] : [] };
      }
      return {};
    },
  }) });
  const visit = verbVisit(server);
  try {
    await visit.start();
    await visit.call('open', { on: 'twin' });
    const firstPass = await proveViews(visit, { on: 'twin' });
    const byId = new Map(firstPass.map(row => [row.view, row]));
    expect(byId.get('none')?.holds).toBe(true);
    expect(byId.get('gpu-memory/owners')?.holds).toBe(true);
    expect(byId.get('light-picture/plain')?.holds).toBe(true);
    expect(byId.get('reef/depth')?.holds).toBeNull();
    expect(byId.get('reef/depth')?.effect).toMatch(/--on soft/);
    expect(byId.get('clear/order')?.holds).toBe(false);
    expect(byId.get('clear/order')?.effect).toMatch(/not in yet/i);
    expect(byId.get('reef/cover')?.holds).toBe(false);
    expect(byId.get('reef/cover')?.deferred).toBe(true);

    hasGround = true;
    const retry = await proveViews(visit, { on: 'twin' }, ['reef/cover']);
    expect(retry).toHaveLength(1);
    expect(retry[0]?.holds).toBe(true);
    expect(current).toBe('none');
  } finally { await server.close(); }
});

it('runs or explicitly explains every advertised bareExample and photographExample', async () => {
  const primary = new Map(examples('twin').map(words => [words[0], words.join(' ')]));
  const extras = extraExamples('twin');
  const extraByKey = new Map(extras.map(entry => [`${entry.verb}:${entry.kind}`, entry]));
  const validKeys = new Set();
  for (const card of verbs) {
    const pairs = [
      ['bareExample', card.bareExample],
      ...card.example !== card.bareExample ? [['photographExample', card.example]] : [],
    ];
    for (const [kind, text] of pairs) {
      if (!text) continue;
      const key = `${card.name}:${kind}`;
      validKeys.add(key);
      const ranPrimary = primary.get(card.name) === wordsOf(text).join(' ');
      const extra = extraByKey.get(key);
      const skipped = EXAMPLE_SKIPS[key];
      expect(ranPrimary || !!extra || (typeof skipped === 'string' && skipped.trim().length > 0), `unaccounted example ${key}: ${text}`).toBe(true);
      if (extra) expect(() => parse(extra.words), key).not.toThrow();
    }
  }
  for (const key of Object.keys(EXAMPLE_SKIPS)) {
    expect(validKeys.has(key), `stale EXAMPLE_SKIPS entry ${key}`).toBe(true);
  }

  const server = mcp({ launch: async () => ({
    info: { page: 'bare' }, close() {},
    run({ name, args }) {
      if (name === 'view' && args[0] === 'field' && args[1] === 'planet.height') {
        throw Object.assign(Error('No field planet.height'), { status: 2 });
      }
      if (name === 'sound' && args[0] === 'hear') return { sampleRateHz: 48000, peakDb: -6 };
      return { ok: true };
    },
  }) });
  const visit = verbVisit(server);
  try {
    await visit.start();
    await visit.call('open', { on: 'twin' });
    const viewPhoto = extraByKey.get('view:photographExample');
    expect(viewPhoto).toBeDefined();
    const failedView = await runExtraExample(visit, viewPhoto, { on: 'twin' });
    expect(failedView.holds).toBe(false);
    expect(failedView.effect).toMatch(/planet\.height/);

    const soundPhoto = extraByKey.get('sound:photographExample');
    expect(soundPhoto).toBeDefined();
    const passedSound = await runExtraExample(visit, soundPhoto, { on: 'twin' });
    expect(passedSound.holds).toBe(true);
  } finally { await server.close(); }
});

it('proves a view by a picture that changes more than it does by itself, or by its own reason', async () => {
  const size = 40, pictures = new Map();
  let current = 'none', taken = 0;
  const level = { none: 40, patches: 40, gas: 90, noisy: 60, 'light-picture/plain': 40 };
  const visit = {
    unpack: async reply => reply,
    async run(verb, [id] = []) {
      if (verb === 'views') return { ok: true, data: Object.keys(level).map(view => ({ id: view })) };
      if (verb !== 'view') return { ok: true, data: { chosen: {}, faults: [] } };
      const before = current; current = id;
      return { ok: true, data: { before, after: id } };
    },
    async call() {
      const pixels = new Uint8Array(size * size * 3).fill(40), file = 'look ' + ++taken;
      const changed = current === 'noisy' ? 1 : current === 'none' ? taken % 2 : size * size;
      for (let i = 0; i < changed; i++) pixels[i * 3] = current === 'none' ? 80 : level[current];
      pictures.set(file, pngBytes(size, size, pixels));
      return { ok: true, data: { artifact: { file } } };
    },
    bytes: async file => ({ ok: true, value: pictures.get(file) }),
  };
  const rows = new Map((await proveViews(visit, { on: 'soft' })).map(row => [row.view, row]));
  expect(rows.get('gas')).toMatchObject({ holds: true, effect: expect.stringContaining('100.00 %') });
  expect(rows.get('patches').holds).toBe(false);
  expect(rows.get('noisy').holds).toBe(false);
  expect(rows.get('light-picture/plain')).toMatchObject({ holds: true, effect: expect.stringContaining('unchanged') });
});
