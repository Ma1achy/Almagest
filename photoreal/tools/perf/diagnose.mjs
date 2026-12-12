#!/usr/bin/env node
// Root-cause diagnostics for track P (P1 investigation; no behaviour change).
//
//   node tools/perf/diagnose.mjs tiles   --out DIR   # U4: per-tile occupancy, thinning and HT boost
//   node tools/perf/diagnose.mjs grazing --out DIR   # U5: grazing-angle views with discriminating toggles
//
// Drives the app entry (index.html), because it exposes the renderer as window.__galaxyRenderer.
// The tile readback copies the renderer's own tile_counts / tile_caps buffers after a settled
// display frame (both are created with COPY_SRC); it reads TypeScript-private fields, which is
// acceptable for a diagnostic and nowhere else. Each view writes the display canvas PNG, a tile
// mask PNG at the same size and a JSON summary. Same GPU lock rules as run.mjs.

import fs from 'node:fs';
import path from 'node:path';
import { chromium } from '@playwright/test';
import { acquireLock, buildAndServe } from './lib.mjs';

// compute_tile_budgets (splat-types.wgsl) with MAX_PRIMS_PER_TILE / MAX_SINGLE_TILE_PRIMS.
const MAX_PRIMS_PER_TILE = 4096;
const MAX_SINGLE_TILE_PRIMS = 1024;
function budgetsFor(cap, m, s) {
  if (cap === 0) return [0, 0];
  const starReserve = Math.min(s, Math.min(MAX_SINGLE_TILE_PRIMS, cap >> 1));
  const multiKeep = Math.min(m, cap - starReserve);
  const singleKeep = Math.min(s, Math.min(cap - multiKeep, MAX_SINGLE_TILE_PRIMS));
  return [multiKeep, singleKeep];
}

const S6 = JSON.parse(
  fs.readFileSync(new URL('./cameras/s6-flythrough.json', import.meta.url), 'utf8'),
).frames;
const S = (cam) => ({ ...cam, persp: cam.persp ?? 0, panGal: cam.panGal ?? [0, 0, 0], autoPersp: true });
const SPIRAL = { preset: 'spiral', params: { seed: 628 } };

const VIEWS = {
  tiles: [
    { id: 's2_faceon', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 22, azDeg: 18, paDeg: 0, zoom: 1.05 }) },
    { id: 's2_centre_zoom3', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 22, azDeg: 18, paDeg: 0, zoom: 3 }) },
    { id: 's3_arm_segment', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 38, azDeg: 25, paDeg: 0, zoom: 4.6, panGal: [1.15, 0.45, 0] }) },
    { id: 's4_hii_complex', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 35, azDeg: 24, paDeg: 0, zoom: 18, persp: 0.045, panGal: [1.12, 0.44, 0.01] }) },
    { id: 's4_nuclear', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 44, azDeg: -30, paDeg: 0, zoom: 22, persp: 0.05, panGal: [0.18, -0.14, 0] }) },
    {
      id: 's5_towards_centre', scene: SPIRAL, mode: 'fly',
      camera: { mode: 'fly', flyPos: [1.88, -0.36, 0.018], flyQuat: [-0.5424252, -0.4484119, -0.4526484, 0.54755], fovYDeg: 68, nearClip: 0.012 },
    },
    { id: 's1_distant', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 48, azDeg: 24, paDeg: 12, zoom: 0.24 }) },
    { id: 's6_frame12', scene: SPIRAL, mode: 'fly', camera: S6[12] },
    { id: 's6_frame24', scene: SPIRAL, mode: 'fly', camera: S6[24] },
    { id: 'antennae_late', scene: { preset: 'antennae_merger', params: { seed: 4038, mStage: 3.55 } }, mode: 'orbit', camera: S({ inclDeg: 26, azDeg: 14, paDeg: 28, zoom: 0.88 }) },
  ],
  grazing: [
    { id: 'incl78', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 78, azDeg: -22, paDeg: 0, zoom: 1.08 }) },
    { id: 'incl84', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 1.08 }) },
    { id: 'incl84_zoom3', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 3 }) },
    { id: 'incl84_nodust', scene: { ...SPIRAL, params: { seed: 628, dust: 0 } }, mode: 'orbit', camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 1.08 }) },
    { id: 'incl84_zoom3_nodust', scene: { ...SPIRAL, params: { seed: 628, dust: 0 } }, mode: 'orbit', camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 3 }) },
    // Shift the galaxy by half a tile on screen: camera-anchored structure moves with the screen grid.
    { id: 'incl84_zoom3_pan', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 3, panGal: [0, 0, 0.004] }) },
    { id: 'incl88', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 88, azDeg: -22, paDeg: 0, zoom: 1.08 }) },
    // Which consumer of the extinction volume carries the bands: god rays, or splat in-scattering.
    { id: 'incl84_zoom3_nogodrays', scene: SPIRAL, mode: 'orbit', obs: { godRayStrength: 0 }, camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 3 }) },
    { id: 'incl84_zoom3_noscatter', scene: SPIRAL, mode: 'orbit', obs: { volumetricScattering: 0 }, camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 3 }) },
    { id: 'incl84_zoom3_novol', scene: SPIRAL, mode: 'orbit', obs: { godRayStrength: 0, volumetricScattering: 0 }, camera: S({ inclDeg: 84, azDeg: -22, paDeg: 0, zoom: 3 }) },
    { id: 'incl87_zoom4', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 87, azDeg: -22, paDeg: 0, zoom: 4 }) },
    { id: 'incl87_zoom4_nodust', scene: { ...SPIRAL, params: { seed: 628, dust: 0 } }, mode: 'orbit', camera: S({ inclDeg: 87, azDeg: -22, paDeg: 0, zoom: 4 }) },
    { id: 'incl87_zoom4_pinhole', scene: SPIRAL, mode: 'orbit', camera: S({ inclDeg: 87, azDeg: -22, paDeg: 0, zoom: 4, persp: 0.05 }) },
    { id: 'incl88_novol', scene: SPIRAL, mode: 'orbit', obs: { godRayStrength: 0, volumetricScattering: 0 }, camera: S({ inclDeg: 88, azDeg: -22, paDeg: 0, zoom: 1.08 }) },
  ],
};

async function renderView(page, v, settleFrames) {
  return page.evaluate(async ({ v, settleFrames }) => {
    const viewer = window.__galaxyViewer;
    viewer.setGuiVisible(false);
    viewer.setPreset(v.scene.preset);
    if (v.scene.params) viewer.setParams(v.scene.params);
    viewer.setSurveyPreset('hst_true_halpha');
    viewer.setObs({ autoExposure: false, exposureScale: 0.2, motionBlurStrength: 0, ...(v.obs ?? {}) });
    viewer.setCameraMode(v.mode);
    viewer.setCamera(v.camera);
    const tick = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    for (let k = 0; k < settleFrames; k++) await tick();
    // Wait until the session stops rendering (static view, spawns done), so the tile buffers hold
    // the last displayed frame and nothing overwrites them during the copy.
    let last = viewer.getState().lastTelemetry;
    for (let k = 0; k < 120; k++) {
      await tick();
      const now = viewer.getState().lastTelemetry;
      if (now === last) break;
      last = now;
    }
    const r = window.__galaxyRenderer;
    const dev = r.device;
    const canvas = document.querySelector('canvas');
    const w = canvas.width;
    const h = canvas.height;
    const tilesX = Math.ceil(w / 16);
    const tilesY = Math.ceil(h / 16);
    const n = tilesX * tilesY;
    const stCounts = dev.createBuffer({ size: n * 8, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const stCaps = dev.createBuffer({ size: n * 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = dev.createCommandEncoder();
    enc.copyBufferToBuffer(r.tileCountsBuf, 0, stCounts, 0, n * 8);
    enc.copyBufferToBuffer(r.tileCapsBuf, 0, stCaps, 0, n * 4);
    dev.queue.submit([enc.finish()]);
    await Promise.all([stCounts.mapAsync(GPUMapMode.READ), stCaps.mapAsync(GPUMapMode.READ)]);
    const counts = Array.from(new Uint32Array(stCounts.getMappedRange()));
    const caps = Array.from(new Uint32Array(stCaps.getMappedRange()));
    stCounts.unmap();
    stCaps.unmap();
    const tel = viewer.getState().lastTelemetry;
    return {
      w, h, tilesX, tilesY, counts, caps, maxTilePairs: r.maxTilePairs,
      activeSplats: tel?.activeSplatCount ?? null,
    };
  }, { v, settleFrames });
}

function analyseTiles(d) {
  const n = d.tilesX * d.tilesY;
  const perTile = [];
  let requestedTotal = 0;
  let overCap = 0;
  let thinnedMulti = 0;
  let thinnedSingle = 0;
  let globalScaled = 0;
  let saturated = 0;
  let maxReq = 0;
  let maxHt = 1;
  for (let t = 0; t < n; t++) {
    const m = d.counts[2 * t];
    const s = d.counts[2 * t + 1];
    const word = d.caps[t];
    const cap = word & 0x1fff;
    const retained = word >>> 13;
    const [rm, rs] = budgetsFor(MAX_PRIMS_PER_TILE, m, s);
    const requested = rm + rs;
    requestedTotal += requested;
    const [bm, bs] = budgetsFor(cap, m, s);
    const tm = m > bm;
    const ts = s > bs;
    const ht = ts && bs > 0 ? Math.min(s / bs, 64) : 1;
    if (m + s > MAX_PRIMS_PER_TILE) overCap++;
    if (tm) thinnedMulti++;
    if (ts) thinnedSingle++;
    if (cap < requested) globalScaled++;
    if (cap > 0 && retained >= cap && (tm || ts)) saturated++;
    maxReq = Math.max(maxReq, m + s);
    maxHt = Math.max(maxHt, ht);
    perTile.push({ m, s, cap, retained, tm, ts, ht, scaled: cap < requested });
  }
  return {
    summary: {
      tiles: n,
      maxTilePairs: d.maxTilePairs,
      requestedPairs: requestedTotal,
      globalScaleActive: requestedTotal > d.maxTilePairs,
      tilesOverPerTileCap: overCap,
      tilesThinnedMulti: thinnedMulti,
      tilesThinnedSingle: thinnedSingle,
      tilesGloballyScaled: globalScaled,
      tilesThinnedAndFull: saturated,
      maxRequestPerTile: maxReq,
      maxSingleHtMultiplier: Math.round(maxHt * 100) / 100,
      activeSplats: d.activeSplats,
    },
    perTile,
  };
}

// Tile mask: red = multi-tile splats thinned (dropped, uncompensated), green = single-tile splats
// thinned (kept ones boosted by the HT multiplier), blue = globally scaled cap.
async function maskPng(page, a, d) {
  return page.evaluate(({ tiles, tilesX, tilesY, w, h }) => {
    const c = new OffscreenCanvas(w, h);
    const g = c.getContext('2d');
    g.clearRect(0, 0, w, h);
    for (let t = 0; t < tiles.length; t++) {
      const p = tiles[t];
      if (!p.tm && !p.ts && !p.scaled) continue;
      const r = p.tm ? 255 : 0;
      const gr = p.ts ? Math.round(80 + 175 * Math.min(1, Math.log2(p.ht) / 6)) : 0;
      const b = p.scaled ? 255 : 0;
      g.fillStyle = `rgba(${r},${gr},${b},0.55)`;
      g.fillRect((t % tilesX) * 16, Math.floor(t / tilesX) * 16, 16, 16);
    }
    return c.convertToBlob({ type: 'image/png' }).then(async (blob) => {
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      return btoa(s);
    });
  }, { tiles: a.perTile.map(({ tm, ts, ht, scaled }) => ({ tm, ts, ht, scaled })), tilesX: d.tilesX, tilesY: d.tilesY, w: d.w, h: d.h });
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  if (!VIEWS[mode]) throw new Error('usage: diagnose.mjs tiles|grazing --out DIR [--only id,id]');
  const outIdx = rest.indexOf('--out');
  const out = path.resolve(outIdx >= 0 ? rest[outIdx + 1] : `perf-diagnose-${mode}`);
  const onlyIdx = rest.indexOf('--only');
  const only = onlyIdx >= 0 ? rest[onlyIdx + 1].split(',') : null;
  const lockPath = process.env.GALAXY_GPU_LOCK;
  if (!lockPath) throw new Error('Set GALAXY_GPU_LOCK');
  fs.mkdirSync(out, { recursive: true });

  const app = await buildAndServe();
  const lock = await acquireLock(path.resolve(lockPath));
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--enable-unsafe-webgpu', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'],
  });
  const report = {};
  try {
    for (const v of VIEWS[mode]) {
      if (only && !only.includes(v.id)) continue;
      lock.touch();
      const context = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
      try {
        const page = await context.newPage();
        await page.goto(app.url, { waitUntil: 'networkidle' });
        await page.waitForFunction(() => Boolean(window.__galaxyViewer && window.__galaxyRenderer), null, { timeout: 30000 });
        const d = await renderView(page, v, 60);
        const a = analyseTiles(d);
        await page.locator('canvas').first().screenshot({ path: path.join(out, `${v.id}.png`) });
        fs.writeFileSync(path.join(out, `${v.id}.tiles.png`), Buffer.from(await maskPng(page, a, d), 'base64'));
        fs.writeFileSync(
          path.join(out, `${v.id}.tiles.json`),
          JSON.stringify({ tilesX: d.tilesX, tilesY: d.tilesY, m: a.perTile.map((p) => p.m), s: a.perTile.map((p) => p.s), cap: a.perTile.map((p) => p.cap), retained: a.perTile.map((p) => p.retained) }),
        );
        report[v.id] = a.summary;
        console.error(`[diagnose] ${v.id}: ${JSON.stringify(a.summary)}`);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
    lock.release();
    await app.close();
  }
  fs.writeFileSync(path.join(out, 'summary.json'), `${JSON.stringify(report, null, 2)}\n`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
