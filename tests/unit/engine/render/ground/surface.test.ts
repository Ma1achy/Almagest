import { expect, it } from 'vitest';
import { validateWgsl } from '../../../helpers/native/validate';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { surfaceHitCode } from '../../../../../src/engine/render/matter/surface/shader';
import { Hosts } from '../../../../../src/engine/render/frame/hosts';
import { plugs } from '../../../../../src/session/plug/cards';

it('registers one ground surface and packs unexposed matter into the solid hit attachments', () => {
  expect(plugs.filter(p => p.picture?.host === 'surface').map(p => p.id)).toEqual(['planet']);
  for (const target of ['soil', 'triangles'] as const) {
    const code = surfaceHitCode(materialFrame(), undefined, target);
    validateWgsl('ground-hits-' + target, code);
    expect(code).toContain('shadeShare(');
    expect(code).toContain('sample.direct + sample.scattered + lightLeft(0u) * sample.glow');
    expect(code).not.toContain('linear_to_srgb(');
    expect(code.includes('fn sampleTriangle(')).toBe(target === 'triangles');
    expect(code.includes('fn sampleGround(')).toBe(target === 'soil');
  }
});

it('finishes the shadow squares before any hit samples them', () => {
  const order: string[] = [];
  const hosts = new Hosts<object>();
  for (const name of ['surface', 'solid'] as const) hosts.add({
    name, needs: [], bytes: 0, chipMs: null, prepare: () => true, draw: () => false, destroy() {},
    prepareSurfaceHits() { order.push('prepare ' + name); return { ok: true, value: undefined }; },
    encodeSurfaceHits() { order.push(name); return { ok: true, value: undefined }; },
  });
  hosts.prepareForLight({});
  expect(hosts.encodeSurfaceHits({}, { encoder: {} as GPUCommandEncoder,
    target: { width: 1, height: 1, buffer: {} as GPUBuffer, strideFloats: 20, markWritten() {} } }).ok).toBe(true);
  expect(order).toEqual(['prepare surface', 'prepare solid', 'surface', 'solid']);
});
