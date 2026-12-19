import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  EARTH_SCENE, FACE_ON, INSIDE_LONGITUDES, INSIDE_POS, OBS_LINEAR, SPIRAL_KPC_PER_UNIT, SPIRAL_SCENE, SUN_NEAR_CLIP, SUN_POS,
  earthWindows, skyQuat, type Scene,
} from './ism-poses';

async function boot(page: Page, scene: Scene) {
  await page.goto('/?scenario=spiral');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, { timeout: 90000 });
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  await page.evaluate(([s, obs]) => {
    const v = window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setPreset(s.preset);
    v.setParams(s.params);
    v.setObs(obs);
  }, [scene, OBS_LINEAR] as const);
}

type Read = { stage: string; width: number; height: number; pixelScaleArcsec?: number };

// Frames to let the catalogue and LOD settle before each readback.
const SETTLE = Number(process.env.ISM_SETTLE_FRAMES ?? 30);

// Column statistics read tau_V with ray termination off (renderer.ts
// `tauVColumn`): the `tauV` tap stops near tau_V 7.7 and would cut the tail.
const COLUMN = (stage: string) => stage === 'tauV' ? 'tauVColumn' : stage;

async function read(page: Page, r: Read): Promise<Float32Array> {
  const b64 = await page.evaluate(async ([opts, settle]) => {
    for (let i = 0; i < settle; i++) await new Promise(requestAnimationFrame);
    return (await window.__galaxyViewer!.renderSceneLinearB64(opts as never)).b64;
  }, [r, SETTLE] as const);
  const buf = Buffer.from(b64, 'base64');
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength / 4);
}

const sum = (a: Float32Array, from = 0, to = a.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += a[i]!;
  return s;
};

// The dust-free and line-only taps are the raster with extinction off and
// a line-only band table. Neither edits a shader.
test('derives the emissionNoDust and lineHa taps from the raster', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 512, height: 512 });
  await boot(page, SPIRAL_SCENE);
  await page.evaluate(() => window.__galaxyViewer!.setCamera({ inclDeg: 30, azDeg: 0, paDeg: 0, panGal: [0, 0, 0] }));
  const size = { width: 256, height: 256 };
  const raster = await read(page, { stage: 'raster', ...size });
  const tau = await read(page, { stage: 'tauV', ...size });
  const clear = await read(page, { stage: 'emissionNoDust', ...size });
  const line = await read(page, { stage: 'lineHa', ...size });
  // The display LUT comes back: the raster is unchanged after the taps.
  expect(Array.from(await read(page, { stage: 'raster', ...size }))).toEqual(Array.from(raster));
  expect(sum(tau)).toBeGreaterThan(0);
  // The column tap only continues rays the tauV tap terminated: it agrees
  // below the cutoff and is never smaller.
  const column = await read(page, { stage: 'tauVColumn', ...size });
  let below = 0, smaller = 0;
  for (let i = 0; i < tau.length; i++) {
    if (tau[i]! < 5 && Math.abs(column[i]! - tau[i]!) > 1e-4 * tau[i]! + 1e-6) below++;
    if (column[i]! < tau[i]! * (1 - 1e-4) - 1e-6) smaller++;
  }
  expect(below).toBe(0);
  expect(smaller).toBe(0);
  // Dust off removes all extinction and never darkens a pixel.
  await page.evaluate(() => window.__galaxyViewer!.setObs({ enableDust: false }));
  expect(sum(await read(page, { stage: 'tauV', ...size }))).toBe(0);
  await page.evaluate(() => window.__galaxyViewer!.setObs({ enableDust: true }));
  const n = 256 * 256;
  for (let c = 0; c < 3; c++) expect(sum(clear, c * n, c * n + n)).toBeGreaterThan(sum(raster, c * n, c * n + n));
  // Extinction is monotone only for the direct beam. In-scattering
  // redistributes light into neighbouring pixels, even in the raw raster.
  // Keep the full raster repeatability and integrated flux checks above.
  await page.evaluate(() => window.__galaxyViewer!.setObs({ volumetricScattering: 0, godRayStrength: 0 }));
  const direct = await read(page, { stage: 'raster', ...size });
  let darker = 0;
  for (let i = 0; i < direct.length; i++) if (clear[i]! < direct[i]! * (1 - 1e-3) - 1e-9) darker++;
  console.log('direct beam darkened samples', darker, direct.length);
  expect(darker / direct.length).toBeLessThan(1e-3);
  // The line tap holds Case-B Hα, Hβ, Hγ (R, G, B) before attenuation, as
  // flux per unit ln(lambda): F(Hα)/F(Hβ) = 2.86 at 10^4 K, so the channel
  // ratio is 2.86 * (lambda Hα / lambda Hβ).
  expect(sum(line, 0, n)).toBeGreaterThan(0);
  const decrement = sum(line, 0, n) / sum(line, n, 2 * n) * (0.486138 / 0.6562883);
  console.log('Case-B decrement from the tap:', decrement);
  expect(Math.abs(decrement / 2.863 - 1)).toBeLessThan(1e-3);
  const fraction = sum(line, 0, n) / sum(clear, 0, n);
  console.log('lineHa (Hα per unit ln lambda) / emissionNoDust (r channel):', fraction);
  expect(fraction).toBeGreaterThan(1e-4);
  expect(fraction).toBeLessThan(1);
  await page.evaluate(() => window.__galaxyViewer!.setParams({ enableHiiNebulae: false }));
  const dark = await read(page, { stage: 'lineHa', ...size });
  console.log('lineHa without H II nebulae / with:', sum(dark, 0, n) / sum(line, 0, n));
  expect(sum(dark, 0, n)).toBeLessThan(0.5 * sum(line, 0, n));
});

// T0-baseline: dump the current renderer's maps on the standard poses for
// tools/ism-distill/renders.py. A record, not a pass/fail. Run with
// ISM_BASELINE_OUT=/path npx playwright test tests/ism.spec.ts -g baseline
test('records the ISM baseline maps', async ({ page }) => {
  const out = process.env.ISM_BASELINE_OUT;
  test.skip(!out, 'set ISM_BASELINE_OUT to record the baseline');
  test.setTimeout(900000);
  mkdirSync(out!, { recursive: true });
  const meta: Record<string, unknown>[] = [];
  const save = (name: string, data: Float32Array, info: Record<string, unknown>) => {
    writeFileSync(join(out!, `${name}.f32`), Buffer.from(data.buffer, data.byteOffset, data.byteLength));
    meta.push({ name, ...info });
    writeFileSync(join(out!, 'meta.json'), JSON.stringify({ meta }, null, 1));
  };
  await page.setViewportSize({ width: 640, height: 480 });

  // External spiral: face-on and edge-on at fixed pc per pixel.
  await boot(page, SPIRAL_SCENE);
  const kpcPerUnit = SPIRAL_KPC_PER_UNIT;
  const obs = await page.evaluate(() => {
    const { obs } = window.__galaxyViewer!.getState();
    return { distanceMpc: obs.distanceMpc, redshiftZ: obs.redshiftZ };
  });
  const daKpc = obs.distanceMpc * 1000 / (1 + obs.redshiftZ) ** 2;
  for (const p of FACE_ON) {
    await page.evaluate(([incl, pan]) => {
      const v = window.__galaxyViewer!;
      v.setCameraMode('orbit');
      v.setCamera({ inclDeg: incl, azDeg: 0, paDeg: 0, panGal: [...pan] });
    }, [p.incl, [p.panKpc[0] / kpcPerUnit, p.panKpc[1] / kpcPerUnit, 0]] as const);
    const pixelScaleArcsec = p.pcPerPx / (1000 * daKpc) * 206264.806;
    for (const stage of ['tauV', 'lineHa', 'emissionNoDust']) {
      const data = await read(page, { stage: COLUMN(stage), width: p.width, height: p.height, pixelScaleArcsec });
      save(`${p.name}_${stage}`, data, {
        scene: 'spiral', pose: p.name, stage, width: p.width, height: p.height, channels: stage === 'tauV' ? 1 : 3,
        pcPerPx: p.pcPerPx, kpcPerUnit, inclDeg: p.incl, panKpc: p.panKpc,
      });
    }
  }

  // Inside the spiral's disc: the dust.spec.ts fly poses.
  await page.evaluate(() => window.__galaxyViewer!.setCameraMode('fly'));
  for (const l of INSIDE_LONGITUDES) {
    await page.evaluate(([pos, q]) => window.__galaxyViewer!.setCamera({ flyPos: pos, flyQuat: q, flyBankRad: 0, fovYDeg: 68 }),
      [INSIDE_POS, skyQuat(l, 0)] as const);
    const data = await read(page, { stage: COLUMN('tauV'), width: 480, height: 320 });
    save(`inside_l${l}_tauV`, data, { scene: 'spiral', pose: `inside_l${l}`, stage: 'tauV', width: 480, height: 320, channels: 1, fovYDeg: 68, l });
  }

  // Earth view on the Milky Way stand-in: the sky windows of earth-windows.json.
  await boot(page, EARTH_SCENE);
  await page.evaluate(() => window.__galaxyViewer!.setCameraMode('fly'));
  for (const w of earthWindows()) {
    await page.evaluate(([pos, q, fov, near]) => window.__galaxyViewer!.setCamera({
      flyPos: pos, flyQuat: q, flyBankRad: 0, fovYDeg: fov, nearClip: near,
    }), [SUN_POS, skyQuat(w.l, w.bCentre), w.fovY, SUN_NEAR_CLIP] as const);
    for (const stage of ['tauV', 'lineHa']) {
      const data = await read(page, { stage: COLUMN(stage), width: w.width, height: w.height });
      save(`earth_${w.name}_${stage}`, data, {
        scene: 'milky-way-like', pose: w.name, stage, width: w.width, height: w.height, channels: stage === 'tauV' ? 1 : 3,
        l: w.l, bCentre: w.bCentre, fovYDeg: w.fovY,
      });
    }
  }
  expect(meta.length).toBeGreaterThan(0);
});

// Face-on 10 pc patch of the spiral, 256 px (2.56 kpc) at 4 kpc.
async function faceOn(page: Page, pcPerPx: number, size = 256) {
  const obs = await page.evaluate(() => window.__galaxyViewer!.getState().obs);
  const daKpc = obs.distanceMpc * 1000 / (1 + obs.redshiftZ) ** 2;
  await page.evaluate(([pan]) => {
    const v = window.__galaxyViewer!;
    v.setCameraMode('orbit');
    v.setCamera({ inclDeg: 0, azDeg: 0, paDeg: 0, panGal: [pan, 0, 0] });
  }, [4 / SPIRAL_KPC_PER_UNIT] as const);
  return read(page, { stage: 'tauVColumn', width: size, height: size, pixelScaleArcsec: pcPerPx / (1000 * daKpc) * 206264.806 });
}

// T1-mean (DESIGN.md P1): every regime tile stores unit-mean density at
// every mip, so the mean column over a region does not depend on the
// footprint or on the field-aligned regime.
test('preserves the mean column across footprints and regimes', async ({ page }) => {
  test.setTimeout(180000);
  await page.setViewportSize({ width: 512, height: 512 });
  await boot(page, SPIRAL_SCENE);
  const means: Record<string, number> = {};
  for (const ma of [.5, 3]) {
    await page.evaluate(m => window.__galaxyViewer!.setParams({ alfvenMach: m }), ma);
    // The same 2.56 kpc square at 10, 20 and 40 pc per pixel.
    for (const [pc, size] of [[10, 256], [20, 128], [40, 64]] as const) means[`${ma}_${pc}`] = sum(await faceOn(page, pc, size)) / size ** 2;
  }
  console.log('mean tau_V', means);
  const ref = means['0.5_10']!;
  for (const v of Object.values(means)) expect(Math.abs(v / ref - 1)).toBeLessThan(.03);
});

// T-cont (DESIGN.md section 6): a 1% change of a new physical parameter
// changes the tau map by O(1%) and moves no pixel by more than 5 sigma of
// the seed-to-seed scatter. ism-p1.test.ts checks the splat identities.
test('changes the column continuously with the ISM parameters', async ({ page }) => {
  test.setTimeout(240000);
  await page.setViewportSize({ width: 512, height: 512 });
  await boot(page, SPIRAL_SCENE);
  const base = await faceOn(page, 10);
  await page.evaluate(() => window.__galaxyViewer!.setParams({ seed: 629 }));
  const other = await faceOn(page, 10);
  await page.evaluate(() => window.__galaxyViewer!.setParams({ seed: 628 }));
  let seedVar = 0;
  for (let i = 0; i < base.length; i++) seedVar += (other[i]! - base[i]!) ** 2;
  const seedSigma = Math.sqrt(seedVar / base.length);
  const norm = Math.sqrt(base.reduce((s, v) => s + v * v, 0));
  const defaults = await page.evaluate(() => {
    const p = window.__galaxyViewer!.getState().params;
    return { alfvenMach: p.alfvenMach ?? 1.5, drivingB: p.drivingB ?? .4 };
  });
  const out: Record<string, { l2: number; jump: number }> = {};
  for (const [key, value] of Object.entries(defaults)) {
    await page.evaluate(([k, v]) => window.__galaxyViewer!.setParams({ [k]: v }), [key, value * 1.01] as const);
    const tau = await faceOn(page, 10);
    let d2 = 0, jump = 0;
    for (let i = 0; i < base.length; i++) {
      d2 += (tau[i]! - base[i]!) ** 2;
      jump = Math.max(jump, Math.abs(tau[i]! - base[i]!) / seedSigma);
    }
    out[key] = { l2: Math.sqrt(d2) / norm, jump };
    await page.evaluate(([k, v]) => window.__galaxyViewer!.setParams({ [k]: v }), [key, value] as const);
  }
  console.log('T-cont', JSON.stringify(out), 'seed sigma', seedSigma);
  for (const r of Object.values(out)) {
    expect(r.l2).toBeLessThan(.03);
    expect(r.jump).toBeLessThan(5);
  }
});
