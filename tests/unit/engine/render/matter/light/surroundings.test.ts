import { expect, it } from 'vitest';
import { KINDS } from '../../../../../../src/engine/simulate/matter/kinds';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { draw, EYE } from '../../../../../../src/engine/render/matter/sheet.dev';
import { SHEETS } from '../../../../../../src/engine/render/matter/panels.dev';
import { able, runNative } from '../../../../helpers/native';
import { matterOf } from '../../../../../../src/engine/simulate/life/tree/record';
import { materialProbe } from '../probe';

function panelPixels(view: string) {
  const job = draw(SHEETS[view]!.panels, 1);
  return runNative(job.code.replace('id: vec3u) {', 'lane: vec3u) { let id = lane.yzx;'),
    [job.table, job.given, new Float32Array(job.size)], job.panels.length);
}

it.runIf(able)('draws every reference panel through the live kernel', () => {
  const pixels = panelPixels('all');
  expect(pixels).toHaveLength(43 * 3);
  expect([...pixels].every(value => value > 0 && value <= 1)).toBe(true);
});

it('sees the backing through ice and separates the two widths of a brushed reflection', () => {
  const table = new MatterTable();
  table.add(KINDS.ice());
  table.add(KINDS['brushed aluminium']());
  const probe = materialProbe(4, `
    let n = vec3f(0.0, 0.0, 1.0);
    let skin = matter_skin(mat_at(i, vec3f(0.0), n, 0.02, Cause(0.0, 0.5, 1.0, 0.0)));
    let view = mirrorView(skin, n, n);
    let light = matterSurroundings(skin, n, vec3f(0.0), vec3f(0.0), vec3f(1.0));
    out[o] = light.x;
    out[o + 1u] = view.spread.x;
    out[o + 2u] = view.spread.y;
    out[o + 3u] = dot(skin.n, view.along);`);
  const values = probe(table.words(EYE), new Float32Array(8), 2);
  expect(values[0]).toBeGreaterThan(0);
  expect(values[4]).toBe(0);
  expect(values[5]).toBeLessThan(values[6]!);
  expect(values[7]).toBeCloseTo(0);
});

it.runIf(able)('gives the same rock a rising red radiance as it approaches melting', () => {
  const pixels = panelPixels('heat');
  expect(pixels[3]).toBeGreaterThan(pixels[0]!);
  expect(pixels[6]).toBeGreaterThan(pixels[3]!);
  expect(pixels[6]! - pixels[0]!).toBeGreaterThan(pixels[8]! - pixels[2]!);
});

it.runIf(able)('turns the plate reflection from sky to shingle when the eye rises', () => {
  const pixels = panelPixels('mirrors');
  expect(pixels).toHaveLength(27);
  expect([...pixels].every(Number.isFinite)).toBe(true);
  expect(pixels[2]! / pixels[0]!).toBeGreaterThan(pixels[8]! / pixels[6]!);
});

it('lights a trunk under leaves by the sun that came into the wood, and never by more than fell on it', () => {
  const table = new MatterTable();
  table.add(KINDS.ice());
  const probe = materialProbe(4, `
    let up = vec3f(0.0, 0.0, 1.0);
    let open = f32(i) / 8.0;
    let sky = vec3f(1.0);
    let level = vec3f(6.0);
    let around = aroundThing(vec3f(1.0, 0.0, 0.0), up, open, hollowSent(open), sky, level, 0.18 / 3.14159265 * level);
    out[o] = around.front.x;
    out[o + 1u] = around.behind.x;
    out[o + 2u] = open * hemisphereAmbient(vec3f(1.0, 0.0, 0.0), up, sky, 0.18 / 3.14159265 * level).x;`);
  const seen = probe(table.words(EYE), new Float32Array(8), 9), at = (i: number) => [0, 1, 2].map(k => seen[4 * i + k]!);
  const [dark, shaded, open] = [at(0), at(2), at(8)];
  expect(dark[0]).toBe(0);
  expect(shaded![0]).toBeCloseTo(0.25 * 1.04 + 6 * 0.75 * 0.45 * 0.25 / (1 - 0.45 * 0.75), 4);
  expect(shaded![0]).toBeGreaterThan(3 * shaded![2]!);
  expect(open![0]).toBeCloseTo(open![2]!, 5);
  for (let i = 0; i < 9; i++) { expect(at(i)[1]).toBeCloseTo(at(i)[0]!, 5); expect(at(i)[0]).toBeLessThan(6); }
});

it('greens the light under leaves, and lets no more through than fell on them', () => {
  const table = new MatterTable();
  table.add(KINDS.ice());
  const probe = materialProbe(3, `
    let sent = leavesSent(f32(i) / 8.0, vec3f(0.12, 0.2, 0.04));
    out[o] = sent.x; out[o + 1u] = sent.y; out[o + 2u] = sent.z;`);
  const seen = probe(table.words(EYE), new Float32Array(8), 9);
  expect(seen[3 * 2 + 1]).toBeCloseTo(0.25 ** Math.sqrt(0.8) - 0.25, 5);
  for (let i = 0; i < 9; i++) {
    const [red, green, blue] = [0, 1, 2].map(k => seen[3 * i + k]!);
    expect(blue).toBeGreaterThanOrEqual(0);
    if (i && i < 8) { expect(green).toBeGreaterThan(red!); expect(red).toBeGreaterThan(blue!); }
    expect(i / 8 + green!).toBeLessThanOrEqual(1);
  }
});

it('mirrors the open sky overhead under leaves, and the wood towards the horizon', () => {
  const table = new MatterTable();
  table.add(KINDS.ice());
  const probe = materialProbe(3, `
    let up = vec3f(0.0, 0.0, 1.0);
    let height = f32(i) / 8.0;
    let view = MirrorView(vec3f(sqrt(1.0 - height * height), 0.0, height), vec3f(0.0, 0.0, 1.0), vec2f(0.05));
    out[o] = openShare(view, up, 0.2);
    out[o + 1u] = openShare(view, up, 1.0);
    out[o + 2u] = skyShare(view, up);`);
  const seen = probe(table.words(EYE), new Float32Array(8), 9);
  expect(seen[3 * 1]).toBeLessThan(0.05);
  expect(seen[3 * 8]).toBeGreaterThan(0.9);
  for (let i = 0; i < 9; i++) expect(seen[3 * i + 1]).toBeCloseTo(seen[3 * i + 2]!, 5);
});

it('lets a rough surface seen aslant mirror hardly more of the sky than one seen straight on', () => {
  const table = new MatterTable();
  const bark = table.add(matterOf('kapok').ridge);
  const probe = materialProbe(2, `
    let n = vec3f(0.0, 0.0, 1.0);
    let s = matter_skin(mat_at(${bark}u, vec3f(0.0), n, 0.01, Cause(0.0, 0.5, 1.0, 0.0)));
    out[o] = skyParts(s, select(1.0, 0.15, i == 1u)).reflected.x;
    out[o + 1u] = s.rough;`);
  const seen = probe(table.words(EYE), new Float32Array(8), 2);
  expect(seen[1]).toBeGreaterThan(0.7);
  expect(seen[2]).toBeLessThan(0.08);
  expect(seen[2]).toBeGreaterThan(seen[0]!);
});
