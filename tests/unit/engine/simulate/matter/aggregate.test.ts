import { expect, it } from 'vitest';
import { substance } from '../../../../../src/core/physics/matter/substances';
import { material } from '../../../../../src/engine/simulate/matter/endless';
import { solidOf } from '../../../../../src/engine/simulate/matter/surface/solid';
import { EYE } from '../../../../../src/engine/render/matter/sheet.dev';
import { MatterTable } from '../../../../../src/engine/render/matter/table';
import { materialProbe } from '../../render/matter/probe';
import { sure } from '../../sound/ask';

it('keeps loose minerals as grains in the picture and the sound, including the fourth mineral', () => {
  const ground = ['quartz', 'albite', 'illite', 'haematite'].map(substance);
  const groundShares = [.45, .25, .2, .1];
  const row = sure(material(7, { ground, groundShares, loose: true, grainM: .002, gravity: 9.81, kelvin: 290, rainMm: 1, imagined: false }));
  expect(row.share).toEqual(groundShares);
  expect(solidOf(row).looseShare).toBe(1);
  const table = new MatterTable();
  table.add(row);
  const probe = materialProbe(4, `
    let m = mat_at(0u, vec3f(0.0), vec3f(0.0, 0.0, 1.0), 0.1, Cause(0.0, 0.5, 1.0, 0.0));
    for (var k = 0u; k < 4u; k++) { out[o + k] = m.share[k]; }
  `);
  const seen = probe(table.words(EYE), new Float32Array(4), 1);
  for (const [i, share] of groundShares.entries()) expect(Math.abs(seen[i]! - share)).toBeLessThan(1 / 255);
});

it('does not turn measured quartz grains into a quartz and albite specimen', () => {
  const quartz = substance('quartz');
  const row = sure(material(7, { ground:[quartz], groundShares:[1], loose:true, grainM:.002, gravity:9.81, kelvin:290, rainMm:1, imagined:false }));
  const table = new MatterTable();
  table.add(row);
  const probe = materialProbe(1, `
    let m = mat_at(0u, vec3f(0.0), vec3f(0.0,0.0,1.0), 0.1, Cause(0.0,0.5,1.0,0.0));
    out[o] = f32(m.sub.x);
  `);
  expect(probe(table.words(EYE,'surface'),new Float32Array(1),1)[0]).toBe(quartz);
});
