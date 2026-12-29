import { spawnSync } from 'node:child_process';
import { writeFileSync, unlinkSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { able, runNative } from '../../../../helpers/native';
import { materialFrame } from '../../../../../../src/kinds/land/planet/land/page/material';
import { surfaceCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { packSunlight, type LitGround } from '../../../../../../src/engine/render/matter/surface/sunlight';
import type { SurfacePass } from '../../../../../../src/engine/render/matter/surface/picture.gpu';
import { HEADER, soilRows, SOIL_WORDS } from '../../../../../../src/engine/render/matter/surface/soil';
import { MatterTable } from '../../../../../../src/engine/render/matter/table';
import { groundRows } from '../../../../../../src/engine/render/matter/surface/ground';
import { visibleBands } from '../../../../../../src/engine/render/matter/surface/answers';
import type { Vec3 } from '../../../../../../src/core/physics/frames/coordinates';

const full = surfaceCode(materialFrame());
it.runIf(able)('validates the complete vertex and fragment stages including the sky and the held pass', () => {
  const file = join(process.cwd(), 'surface-' + process.pid + '.wgsl');
  writeFileSync(file, full, { flag: 'wx' });
  try {
    const checked = spawnSync(process.env.NAGA ?? join(homedir(), '.cargo/bin/naga'), [file], { encoding: 'utf8' });
    expect(checked.status, checked.stderr).toBe(0);
  } finally {
    unlinkSync(file);
  }
});

const code = full.slice(full.indexOf('const REC709_LUMA'), full.indexOf('fn apartM')) +
  full.slice(full.indexOf('fn groundReturn'), full.indexOf('@fragment fn surfacePixel')) + `
@group(0) @binding(10) var<storage, read_write> result: array<f32>;
@compute @workgroup_size(1) fn main() {
  var p: SurfaceVertex;
  p.page = 0u;
  p.triangle = 6u;
  p.toEyeM = vec3f(0,0,1);
  let node = soilNode(0u, p.triangle, 0u);
  p.low = node.low;
  p.high = node.high;
  p.fields = node.fields;
  let s = sampleGround(p, 1.0, DIRECT_LIGHT);
  result[0] = rec709_luma(s.direct);
  result[1] = s.incident.shadow;
  result[2] = s.skin.open;
  result[3] = rec709_luma(s.scattered);
  result[4] = s.matter.wet;
  result[5] = rec709_luma(s.skin.sent);
  result[6] = rec709_luma(skyColour(atmosphere(0u), vec3f(0,0,1000), vec3f(0,0,1)).xyz);
  result[7] = visibleDisc(0.01, 0.02, 0.0);
  result[8] = rec709_luma(sampleGround(p, 64.0, BASE_COLOUR).skin.sent);
}`;

function page(xM: number, heightM: number, damp: number, dust: number) {
  const pointsM = Array.from({ length: 25 }, (_, i): Vec3 => [xM + i % 5, Math.floor(i / 5), 1000 + heightM]);
  const fields = new Float32Array(100);
  const shares = new Float32Array(50);
  for (let i = 0; i < 25; i++) {
    fields.set([damp,280,0,0], 4 * i);
    shares.set([1 - dust, dust], 2 * i);
  }
  return soilRows({ tile: { face: 4, level: 1, i: 0, j: 0 }, radiusM: 1000, names: ['basalt', 'dust'], pointsM, shares }, fields);
}
it.runIf(able)('shades across a page edge, opens the sky and keeps soil and dampness in a metre pixel', () => {
  const table = new MatterTable();
  const names = ['basalt', 'dust'];
  const disc = { id: 'sun', positionM: [10000,0,2000] as Vec3, radiusM: 10 };
  const air = new Float32Array([.5,.6,.7,0,.2,.1,.05,0,.8,.9,.95,0,.08,.04,.02,0,.16,.08,.04,0]);
  const group: LitGround = { batch: { address: '', frame: 0, names, firstPage: 0, pages: 2, vertices: 96, ranges: [] }, index: 0, age: .5,
    rows: groundRows(names, { seed: 1, gravity: 10, ageGyr: 1, rainMm: 0, air: true }),
    sky: { radiusM: 1000, scaleM: 10, angles: 2, lamps: [{ disc, fluxNmgy: [1,1,1], air }], occluders: [disc] } };
  const add = Object.assign((row: Parameters<MatterTable['add']>[0]) => table.add(row), { inspect() {} });
  const light = packSunlight([group], 1, { exposure: 1 } as SurfacePass, add);
  const probe = (heightM: number, wet = 0, dust = 0) => {
    const pages = new Uint32Array(2 * SOIL_WORDS).fill(0xffffffff);
    pages[2] = 0;
    pages[8 + 2 * 8 + 6] = 16;
    pages.set(page(0, 0, wet, dust), HEADER);
    pages.set(page(4, heightM, 0, 0), SOIL_WORDS + HEADER);
    const other = new Uint32Array(1);
    return runNative(code, [table.words(visibleBands),other,other,other,other,other,other,other,pages,light,new Float32Array(9)], 1);
  };
  const flat = probe(0), ridge = probe(4);
  expect(flat[0]).toBeGreaterThan(0);
  expect(flat[1]).toBe(0);
  expect(flat[6]).toBeGreaterThan(0);
  expect(flat[7]).toBe(0);
  expect(ridge[0]).toBe(0);
  expect(ridge[1]).toBe(1);
  expect(ridge[2]).toBeLessThan(flat[2]!);
  expect(ridge[3]).toBeGreaterThan(0);
  expect(probe(0, .75)[4]).toBeCloseTo(.75);
  expect(probe(0, 0, 1)[5]).not.toBeCloseTo(flat[5]!, 5);
  const mixed = probe(0, 0, .45)[8]!;
  expect(mixed).not.toBeCloseTo(flat[8]!, 5);
  expect(mixed).not.toBeCloseTo(probe(0, 0, 1)[8]!, 5);
});
