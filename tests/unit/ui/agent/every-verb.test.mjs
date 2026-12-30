import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import ts from 'typescript';
import { parse, verbs, wordsOf } from '../../../../src/ui/verbs.mjs';
import { examples, judged } from '../../../../tools/cli/inspect/every-verb.mjs';
import { effects } from '../../../../tools/cli/inspect/verb-effects.mjs';
import { builtEffects } from '../../../../tools/cli/inspect/built-effects.mjs';
import { landEffects } from '../../../../tools/cli/inspect/land-effects.mjs';
import { skyEffects } from '../../../../tools/cli/inspect/sky-effects.mjs';
import { verbVisit } from '../../../../tools/cli/inspect/verb-visit.mjs';
import { mcp } from '../../../../tools/cli/mcp.mjs';

it('has one example and a specific effect test for every registered verb', () => {
  const names = verbs.map(v => v.name).sort();
  for (const on of ['twin','screen','soft','chip']) {
    const calls = examples(on);
    expect(calls.map(words => words[0]).sort()).toEqual(names);
    expect(calls.at(-1)).toEqual(['close']);
  }
  expect(Object.keys(effects).sort()).toEqual(names);
});

it('defines each verb effect once across the inspection tables', () => {
  const tables = { 'verb-effects': 'effects', 'built-effects': 'builtEffects', 'land-effects': 'landEffects', 'sky-effects': 'skyEffects' };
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
