import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { LensSurface } from '../../../../../../src/engine/render/camera/lens/prescription';
import { prepareRayTraceContext, traceOpticalPath } from '../../../../../../src/engine/render/camera/lens/raytrace';
import { reversed } from '../../../../../../src/engine/render/camera/lens/reverse';

const fixture = new URL('./lee2013_heliar_tronnier.tsv', import.meta.url);
const missing = !existsSync(fixture);
const name = 'retraces the Heliar at the supplied indices and clear radii';

it.runIf(process.env.LENS_CHECK && !missing)(missing ? name + ' (missing Lee 2013 Heliar fixture)' : name, () => {
  const raw = readFileSync(fixture, 'utf8');
  const surfaces = raw.trim().split('\n').filter(line => !line.startsWith('#')).map((row): LensSurface => {
    const [r, thickness, glass, radius, label] = row.split('\t');
    return {
      radiusMm: r === 'inf' || label === 'stop' ? Infinity : Number(r),
      thicknessMm: Number(thickness), glassIndex: Number(glass), abbeNumber: 0,
      semiDiameterMm: Number(radius), isStop: label === 'stop', coating: 'ideal',
    };
  });
  const forward = prepareRayTraceContext(surfaces, 587.56);
  const backward = reversed(forward, 0);
  let largestMm = 0;
  for (let i = 0; i < 101; i++) {
    const x = i / 5 - 10;
    const hit = traceOpticalPath(forward, x, 0, 0, 0, 0, 1);
    expect(hit.survived).toBe(true);
    const back = traceOpticalPath(backward, hit.sensorXMm, 0, forward.sensorZMm, -hit.dirX, 0, -hit.dirZ);
    expect(back.survived).toBe(true);
    largestMm = Math.max(largestMm, Math.abs(back.sensorXMm - x));
  }
  console.log({ largestMm });
  expect(largestMm).toBeLessThan(1e-8);
});
