import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { defaultCosmology } from '../../../../../src/core/physics/cosmology';
import { parsecM, solarLuminosityW } from '../../../../../src/core/physics/constants';
import { irradianceWm2 } from '../../../../../src/core/physics/light/stellar';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { FRAME_POINT_WORDS, LightScene, WEB_POINT_FLAG } from '../../../../../src/engine/render/picture/contract';
import { binCode } from '../../../../../src/engine/render/picture/shader-code';
import { WEB_BAND_STEPS, webBandLuminosityW, webBands, webLimitMpc } from '../../../../../src/engine/render/web/spectrum';
import { mpcToMetres } from '../../../../../src/engine/simulate/web/entries';
import { valueOf } from '../../../names/value';
import { runGpuBinnedPicture } from '../picture/wgsl-run';

it('samples the shipping web irradiance against direct band integration', () => {
  const law = defaultCosmology(), channels = valueOf(channelsOf(visibleBands));
  const table = webBands(channels, law), limitMpc = webLimitMpc(law);
  const count = 129, forms = table.rows.length / (4 * (WEB_BAND_STEPS + 1));
  const distances = Array.from({ length: count }, (_, i) => limitMpc * (i + .5) / count);
  const inputs = new Float32Array(4 * count * forms), output = new Float32Array(inputs.length);
  for (let form = 0; form < forms; form++) for (const [index, distanceMpc] of distances.entries()) {
    inputs.set([1e9, form * (WEB_BAND_STEPS + 1), mpcToMetres(distanceMpc), table.limitM], (form * count + index) * 4);
  }
  const code = binCode() + `
    @group(1) @binding(0) var<storage, read> asked: array<vec4f>;
    @group(1) @binding(1) var<storage, read_write> told: array<vec4f>;
    @compute @workgroup_size(1) fn readWeb(@builtin(global_invocation_id) id: vec3u) {
      let row = asked[id.x];
      told[id.x] = vec4f(web_irradiance(vec4f(row.xy, 0, 0), 0u, row.z, row.w), 0);
    }
  `;
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('readWeb', [count * forms, 1, 1], {
    0: { 3: table.rows }, 1: { 0: inputs, 1: output },
  });
  let worst = 0;
  for (let form = 0; form < forms; form++) for (const [index, distanceMpc] of distances.entries()) {
    const redshift = law.redshiftAtComovingMpc(distanceMpc);
    const exact = webBandLuminosityW(channels, 1e9, form, redshift);
    const distanceM = mpcToMetres(distanceMpc), luminosityDistanceM = distanceM * (1 + redshift);
    for (const [band, powerW] of exact.entries()) {
      const expected = irradianceWm2(powerW, luminosityDistanceM);
      const scale = irradianceWm2(1e9 * solarLuminosityW, distanceM);
      worst = Math.max(worst, Math.abs(output[(form * count + index) * 4 + band]! - expected) / scale);
    }
  }
  expect(worst).toBeGreaterThan(0);
  expect(worst).toBeLessThan(1e-5);
});

it('keeps the light of the brightest stands inside a 32-bit float in whatever order a chip multiplies', () => {
  const law = defaultCosmology(), { rows } = webBands(valueOf(channelsOf(visibleBands)), law);
  const brightestSun = 1e18, nearest = 1e-12, most = (2 - 2 ** -23) * 2 ** 127;
  expect(rows.every(Number.isFinite)).toBe(true);
  expect(rows.reduce((top, row) => Math.max(top, row), 0) * brightestSun).toBeLessThan(most);
  expect(brightestSun / nearest).toBeLessThan(most);
  expect(rows[0]).toBeGreaterThan(2 ** -126);
});

it('bins and composes cell-relative galaxies with the same light as camera-space points', () => {
  const law = defaultCosmology(), channels = valueOf(channelsOf(visibleBands));
  const bands = webBands(channels, law), distMpc = 3000, distanceM = mpcToMetres(distMpc);
  const redshift = law.redshiftAtComovingMpc(distMpc), lightSun = 1e12, form = 4;
  const watts = webBandLuminosityW(channels, lightSun, form, redshift);
  const irradiance = watts.map(powerW => irradianceWm2(powerW, distanceM * (1 + redshift))) as typeof watts;
  const view = { width: 6, height: 4, focalPx: 6 };
  for (const radiusM of [0, distanceM / 5]) {
    const exact = new LightScene(view, visibleBands, channels), web = new LightScene(view, visibleBands, channels);
    exact.add({ kind: 'point', address: 'web', centreM: [0, 0, distanceM], radiusM, irradianceWm2: irradiance, transparent: true });
    const local = new Float32Array(FRAME_POINT_WORDS), words = new Uint32Array(local.buffer);
    local.set([0, 0, distanceM / parsecM, radiusM, lightSun, form * (WEB_BAND_STEPS + 1), 0, 0, parsecM, 0, 0, bands.limitM]);
    words[6] = bands.rows.length / 4;
    words[10] = WEB_POINT_FLAG | 1;
    web.webLight = { count: 1, data: local, generalCandidates: Number(radiusM > 0), hasOpaque: false, bands, revision: 1 };
    const direct = runGpuBinnedPicture(exact).radianceWm2Sr;
    const packed = runGpuBinnedPicture(web).radianceWm2Sr;
    const brightest = Math.max(...direct);
    expect(brightest).toBeGreaterThan(0);
    const mismatch = Math.max(...direct.map((value, index) => Math.abs(value - packed[index]!)));
    expect(mismatch / brightest).toBeLessThan(1e-4);
  }
});

it('keeps the whole light of more galaxies in one pixel than a ray can hold apart', () => {
  const law = defaultCosmology(), channels = valueOf(channelsOf(visibleBands)), bands = webBands(channels, law);
  const view = { width: 6, height: 4, focalPx: 6 };
  const brightest = (count: number, lightSun: number) => {
    const scene = new LightScene(view, visibleBands, channels);
    const data = new Float32Array(FRAME_POINT_WORDS * count), words = new Uint32Array(data.buffer);
    for (let index = 0; index < count; index++) {
      const at = index * FRAME_POINT_WORDS;
      data.set([0, 0, mpcToMetres(3000) / parsecM, mpcToMetres(600), lightSun, 0, 0, 0, parsecM, 0, 0, bands.limitM], at);
      words[at + 6] = (bands.rows.length + at) / 4;
      words[at + 10] = WEB_POINT_FLAG | 1;
    }
    scene.webLight = { count, data, generalCandidates: count, hasOpaque: false, bands, revision: 1 };
    return Math.max(...runGpuBinnedPicture(scene).radianceWm2Sr);
  };
  const one = brightest(1, 200e10);
  expect(one).toBeGreaterThan(0);
  expect(brightest(200, 1e10) / one).toBeCloseTo(1, 3);
});
