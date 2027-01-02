import { SHEETS } from '../../../../../src/engine/render/matter/panels.dev';
import { expect, it } from 'vitest';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { FINISHES } from '../../../../../src/engine/simulate/matter/finishes';
import { solidNamed, solidOf } from '../../../../../src/engine/simulate/matter/surface/solid';
import { materialProbe } from './probe';

it('resolves grain, thread and hair slopes into roughness and passes light through a pane', () => {
  const table = new MatterTable();
  const names = ['oak bark', 'dark hide', 'glass cloth', 'fur ground', 'window glass'] as const;
  for (const id of names) {
    const row = FINISHES[id]();
    expect(solidNamed(id)).toEqual({ ok: true, value: solidOf(row) });
    table.add(row);
  }
  const results = materialProbe(5, `
    let n = vec3f(0.0, 0.0, 1.0);
    let fp = select(0.00001, 1.0, i % 2u == 1u);
    let skin = matter_skin(mat_at(i / 2u, vec3f(0.027, 0.013, 0.0), n, fp, Cause(0.0, 0.5, 1.0, 0.0)));
    out[o] = skin.rough;
    out[o + 1u] = length(skin.n.xy);
    out[o + 2u] = skin.through.x;
    out[o + 3u] = skin.through.y;
    out[o + 4u] = skin.through.z;
  `)(table.words(EYE), new Float32Array(40), 10);
  for (let i = 0; i < 40; i += 10) {
    expect(results[i + 1]).toBeGreaterThan(0);
    expect(results[i + 6]).toBe(0);
    expect(results[i + 5]).toBeGreaterThan(results[i]!);
  }
  expect(results[43]).toBeGreaterThan(results[42]!);
  expect(results[43]).toBeGreaterThan(results[44]!);
  expect(results[42]).toBeGreaterThan(.8);
});

it('tapers fallen leaves toward both tips and folds the blade around the rib', () => {
  const table = new MatterTable();
  const row = SHEETS.finishes!.panels.find(p => p.label === 'litter, 1 m')!.row;
  table.add(row);
  const blade = materialProbe(4, `
    let r = unpack_material(0u);
    let angle = 6.2831853 * mr(1u, 0);
    let axis = vec2f(cos(angle), sin(angle));
    let across = vec2f(-axis.y, axis.x);
    let sample = fallenLeaf(1u, axis * given[i].x + across * given[i].y, r, r.piece.x, 0.00001);
    out[o] = sample.x;
    out[o + 1u] = sample.y;
    out[o + 2u] = dot(sample.zw, axis);
    out[o + 3u] = dot(sample.zw, across);
  `)(table.words(EYE), Float32Array.of(0, 0, 0, 0, .5, 0, 0, 0, -.5, 0, 0, 0, 0, .1, 0, 0, 0, -.1, 0, 0), 5);
  expect(blade[0]).toBeGreaterThan(0);
  expect(blade[4]).toBeCloseTo(0);
  expect(blade[8]).toBeCloseTo(0);
  expect(blade[1]).toBeGreaterThan(blade[13]!);
  expect(blade[15]! * blade[19]!).toBeLessThan(0);
});

it('uses current cover even where the rock beneath has not weathered', () => {
  const table = new MatterTable();
  table.add(SHEETS.side!.panels.find(p => p.label === 'soil')!.row);
  const probe = materialProbe(3, `
    surfaceWeather = given[i].xy;
    let m = mat_at(0u, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 1.0, Cause(0.0, 0.5, 1.0, given[i].z));
    out[o] = m.film_um;
    out[o + 1u] = m.kelvin;
    out[o + 2u] = m.wet;
  `);
  const results = probe(table.words(EYE), Float32Array.of(.25, 280, 0, 0, .25, 280, 1, 0, 0, 0, 0, 0), 3);
  expect(results[0]).toBeGreaterThan(0);
  expect(results[0]).toBe(results[3]);
  expect(results[1]).toBe(280);
  expect(results[2]).toBe(.25);
  expect(Math.abs(results[6]!)).toBe(0);
});
