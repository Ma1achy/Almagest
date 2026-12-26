import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { MILKY_WAY, sunPose } from '../src/makers/galaxy/milky-way';

// The Milky Way reference harness. Render the default scenario from the Sun
// at fixed Galactic pointings and measure the statistics that
// tools/milky-way/refs.py measures on open all-sky references:
//   ESO/S. Brunier panorama eso0932a (CC BY 4.0),
//   ESA/Gaia EDR3 colour and density maps (CC BY-SA 3.0 IGO),
//   Planck 2015 Commander thermal dust (ESA, public),
//   Finkbeiner 2003 H-alpha composite (public, NASA LAMBDA),
//   Gaia DR3 star counts from the ESA archive (public).
// The references stay in scratch; only their statistics appear below.
//
// Collect all deviations so a failed central colour cannot hide the poles.

const W = 240, H = 160, FOV = MILKY_WAY.panoramaFovYDeg;
const POINTINGS = [[0, 0], [30, 0], [90, 0], [180, 0], [270, 0], [330, 0],
  [0, 5], [0, -5], [0, 20], [0, -20], [0, 90], [0, -90]] as const;
type Key = `${number},${number}`;

// tools/milky-way/refs.py on the references above, 480 x 320 at 40 deg.
// SB and H-alpha are relative to (0,0); colour is mean blue over red in
// display-decoded linear RGB; A_V uses E(B-V) = 1.49e4 tau_353 (Planck 2013
// XI) and R_V = 3.1. Star counts are Gaia DR3 per deg^2 in a 0.2 deg cone.
const REFERENCE: Record<Key, {eso: number; gaiaDensity: number; esoBOverR: number; gaiaBOverR: number;
  fwhmDeg: number; logAvStd: number; darkFraction: number; medianAv: number; halpha: number;
  gaiaCounts: [number, number, number]}> = {
  '0,0': {eso: 1.0, gaiaDensity: 1.0, esoBOverR: 0.758, gaiaBOverR: 0.441, fwhmDeg: 1.82, logAvStd: 0.354, darkFraction: 1.0, medianAv: 5.39, halpha: 1.0, gaiaCounts: [1321, 4687, 15756]},
  '30,0': {eso: 0.124, gaiaDensity: 0.59, esoBOverR: 0.824, gaiaBOverR: 0.43, fwhmDeg: 1.82, logAvStd: 0.345, darkFraction: 1.0, medianAv: 5.67, halpha: 0.292, gaiaCounts: [462, 2626, 13130]},
  '90,0': {eso: 0.138, gaiaDensity: 0.428, esoBOverR: 1.02, gaiaBOverR: 0.756, fwhmDeg: 6.11, logAvStd: 0.237, darkFraction: 1.0, medianAv: 5.8, halpha: 1.44, gaiaCounts: [1401, 5387, 19950]},
  '180,0': {eso: 0.148, gaiaDensity: 0.231, esoBOverR: 1.09, gaiaBOverR: 1.1, fwhmDeg: 10.1, logAvStd: 0.169, darkFraction: 1.0, medianAv: 3.39, halpha: 0.303, gaiaCounts: [684, 1814, 6454]},
  '270,0': {eso: 0.174, gaiaDensity: 0.356, esoBOverR: 1.08, gaiaBOverR: 0.834, fwhmDeg: 5.73, logAvStd: 0.29, darkFraction: 0.985, medianAv: 4.17, halpha: 2.08, gaiaCounts: [390, 844, 3135]},
  '330,0': {eso: 0.485, gaiaDensity: 0.772, esoBOverR: 0.884, gaiaBOverR: 0.547, fwhmDeg: 1.69, logAvStd: 0.35, darkFraction: 1.0, medianAv: 4.9, halpha: 0.859, gaiaCounts: [844, 3971, 16894]},
  '0,5': {eso: 0.364, gaiaDensity: 0.927, esoBOverR: 0.621, gaiaBOverR: 0.352, fwhmDeg: 1.94, logAvStd: 0.344, darkFraction: 0.976, medianAv: 3.59, halpha: 0.633, gaiaCounts: [915, 9319, 65938]},
  '0,-5': {eso: 1.07, gaiaDensity: 1.07, esoBOverR: 0.827, gaiaBOverR: 0.614, fwhmDeg: 1.94, logAvStd: 0.465, darkFraction: 0.804, medianAv: 1.71, halpha: 0.79, gaiaCounts: [3756, 27844, 135266]},
  '0,20': {eso: 0.0382, gaiaDensity: 0.198, esoBOverR: 1.08, gaiaBOverR: 1.09, fwhmDeg: 0.81, logAvStd: 0.284, darkFraction: 0.481, medianAv: 0.959, halpha: 0.706, gaiaCounts: [366, 1170, 4584]},
  '0,-20': {eso: 0.032, gaiaDensity: 0.255, esoBOverR: 1.06, gaiaBOverR: 1.21, fwhmDeg: 1.04, logAvStd: 0.187, darkFraction: 0.0112, medianAv: 0.285, halpha: 0.0748, gaiaCounts: [422, 1798, 6677]},
  '0,90': {eso: 0.0128, gaiaDensity: 0.000854, esoBOverR: 1.05, gaiaBOverR: 1.37, fwhmDeg: 39.9, logAvStd: 0.282, darkFraction: 0.0, medianAv: 0.0317, halpha: 0.0147, gaiaCounts: [127, 159, 438]},
  '0,-90': {eso: 0.0118, gaiaDensity: 0.000888, esoBOverR: 1.0, gaiaBOverR: 1.37, fwhmDeg: 39.9, logAvStd: 0.187, darkFraction: 0.0, medianAv: 0.0327, halpha: 0.0153, gaiaCounts: [159, 215, 350]},
};

const LEGACY: Record<Key, {sb: number; bOverR: number; fwhmDeg: number; logAvStd: number;
  darkFraction: number; medianAv: number; halpha: number; counts: [number, number, number]}> = {
// Re-locked after ISM P1 (554be674, clumpy lognormal dust and one corrugation field). Against the
// references the move is mixed: l=0 A_V and the l=30 lane width moved toward Planck; l=90/180/330 A_V
// moved away; the b=+-5 north-south asymmetry stays reversed. The G 16-18 counts rose (l=0 38 -> 397)
// with no change to the galaxy's stars: this local-maximum detector counts glow peaks between dust
// clumps. TODO: a PSF-shape detector before counts are read as resolved stars.
  '0,0': {sb: 1.0, bOverR: 0.2063, fwhmDeg: 3.909, logAvStd: 0.2476, darkFraction: 1.0, medianAv: 4.525, halpha: 1.0, counts: [2, 20.7, 394.7]},
  '30,0': {sb: 1.043, bOverR: 0.3535, fwhmDeg: 4.429, logAvStd: 0.3901, darkFraction: 0.8769, medianAv: 4.452, halpha: 0.391, counts: [0, 0, 16.7]},
  '90,0': {sb: 0.1687, bOverR: 0.5291, fwhmDeg: 7.806, logAvStd: 0.2824, darkFraction: 1.0, medianAv: 6.925, halpha: 0.03284, counts: [0.7, 0, 0]},
  '180,0': {sb: 0.09051, bOverR: 0.5428, fwhmDeg: 23.12, logAvStd: 0.09654, darkFraction: 0.996, medianAv: 1.807, halpha: 0.0167, counts: [0, 0, 0]},
  '270,0': {sb: 0.2297, bOverR: 0.514, fwhmDeg: 5.73, logAvStd: 0.2324, darkFraction: 1.0, medianAv: 4.131, halpha: 0.04645, counts: [0.7, 0.7, 0]},
  '330,0': {sb: 0.4208, bOverR: 0.3183, fwhmDeg: 6.769, logAvStd: 0.2698, darkFraction: 0.9946, medianAv: 7.533, halpha: 0.1867, counts: [0, 0.7, 26.7]},
  '0,5': {sb: 1.061, bOverR: 0.2503, fwhmDeg: 3.617, logAvStd: 0.3733, darkFraction: 0.7517, medianAv: 1.87, halpha: 0.7618, counts: [0.7, 1.3, 868]},
  '0,-5': {sb: 0.7579, bOverR: 0.2444, fwhmDeg: 3.623, logAvStd: 0.3492, darkFraction: 0.8718, medianAv: 3.026, halpha: 0.5812, counts: [0.7, 1.3, 925.3]},
  '0,20': {sb: 0.2161, bOverR: 0.5231, fwhmDeg: 1.395, logAvStd: 0.166, darkFraction: 0.001687, medianAv: 0.2335, halpha: 0.04111, counts: [0, 0, 0]},
  '0,-20': {sb: 0.2305, bOverR: 0.5088, fwhmDeg: 2.101, logAvStd: 0.1722, darkFraction: 0.008435, medianAv: 0.2602, halpha: 0.04613, counts: [0, 0, 0]},
  '0,90': {sb: 0.02345, bOverR: 0.4955, fwhmDeg: 34.06, logAvStd: 0.1305, darkFraction: 0.001012, medianAv: 0.2361, halpha: 0.005293, counts: [0, 0, 0]},
  '0,-90': {sb: 0.0374, bOverR: 0.6049, fwhmDeg: 39.77, logAvStd: 0.1265, darkFraction: 0.0, medianAv: 0.09178, halpha: 0.005021, counts: [0, 0, 0]},
};

// See tools/milky-way/locks.md for each changed value and its source.
// Unchanged entries are legacy regression checks. Updated values come
// from sky.py on the test grid or the Gaia catalogue counts above.
const LOCKED: Record<Key, {sb: number; bOverR: number; fwhmDeg: number; logAvStd: number;
  darkFraction: number; medianAv: number; halpha: number; counts: [number, number, number]}> = {
  '0,0': {sb: 1.0, bOverR: 0.2361, fwhmDeg: 1.043, logAvStd: 0.4057, darkFraction: 1.0, medianAv: 5.056, halpha: 1.0, counts: [0.7, 1.3, 15756]},
  '30,0': {sb: 0.4319, bOverR: 0.2689, fwhmDeg: 4.429, logAvStd: 0.3948, darkFraction: 0.9976, medianAv: 4.452, halpha: 0.2923, counts: [0, 0, 16.7]},
  '90,0': {sb: 0.4093, bOverR: 0.4502, fwhmDeg: 7.806, logAvStd: 0.2815, darkFraction: 1.0, medianAv: 6.032, halpha: 1.433, counts: [0.7, 0, 0]},
  '180,0': {sb: 0.2446, bOverR: 0.4604, fwhmDeg: 9.881, logAvStd: 0.09654, darkFraction: 0.996, medianAv: 2.963, halpha: 0.3029, counts: [0, 0, 0]},
  '270,0': {sb: 0.332, bOverR: 0.514, fwhmDeg: 5.469, logAvStd: 0.2324, darkFraction: 1.0, medianAv: 4.631, halpha: 2.08, counts: [0.7, 0.7, 0]},
  '330,0': {sb: 0.6484, bOverR: 0.3191, fwhmDeg: 0.782, logAvStd: 0.2698, darkFraction: 0.9946, medianAv: 5.043, halpha: 0.8574, counts: [0, 0.7, 16894]},
  '0,5': {sb: 1.061, bOverR: 0.2295, fwhmDeg: 1.035, logAvStd: 0.4053, darkFraction: 0.9376, medianAv: 2.981, halpha: 0.7618, counts: [0.7, 1.3, 65938]},
  '0,-5': {sb: 1.247, bOverR: 0.2444, fwhmDeg: 1.294, logAvStd: 0.3492, darkFraction: 0.7112, medianAv: 3.026, halpha: 0.7894, counts: [0.7, 1.3, 135266]},
  '0,20': {sb: 0.1351, bOverR: 0.4246, fwhmDeg: 0.4624, logAvStd: 0.166, darkFraction: 0.7463, medianAv: 1.406, halpha: 0.7035, counts: [0, 0, 0]},
  '0,-20': {sb: 0.2292, bOverR: 0.4739, fwhmDeg: 0.4624, logAvStd: 0.1722, darkFraction: 0.008435, medianAv: 0.2623, halpha: 0.07477, counts: [0, 0, 0]},
  '0,90': {sb: 0.04939, bOverR: 0.6602, fwhmDeg: 34.06, logAvStd: 0.1305, darkFraction: 0.001012, medianAv: 0.04027, halpha: 0.01466, counts: [0, 0, 0]},
  '0,-90': {sb: 0.09034, bOverR: 0.6049, fwhmDeg: 39.77, logAvStd: 0.1265, darkFraction: 0.0, medianAv: 0.03936, halpha: 0.01543, counts: [0, 0, 0]},
};
// TODO(milky-way): tighten. Ratios are relative; A_V log scatter and dark
// fraction are absolute; counts allow 10 per deg^2 plus half the lock.
const TOLERANCE = {sb: .3, bOverR: .1, fwhmDeg: .25, logAvStd: .06, darkFraction: .08, medianAv: .25, halpha: .5};

const box = (img: ArrayLike<number>, plane: number, half: number) => {
  const t = Math.tan(FOV * Math.PI / 360) / (H / 2);
  const n = Math.round(Math.tan(half * Math.PI / 180) / t);
  let sum = 0, count = 0;
  for (let y = H / 2 - n; y < H / 2 + n; y++)
    for (let x = W / 2 - n; x < W / 2 + n; x++) { sum += img[plane * W * H + y * W + x]!; count++; }
  return sum / count;
};

// Median A_V per row over the central 20 deg of longitude.
function dustStats(tau: ArrayLike<number>) {
  const t = Math.tan(FOV * Math.PI / 360) / (H / 2);
  const n = Math.round(Math.tan(10 * Math.PI / 180) / t);
  const lat: number[] = [], profile: number[] = [], core: number[] = [];
  for (let y = 0; y < H; y++) {
    const row: number[] = [];
    for (let x = W / 2 - n; x < W / 2 + n; x++) row.push(1.086 * tau[y * W + x]!);
    row.sort((a, b) => a - b);
    lat.push(Math.atan((H / 2 - y - .5) * t) * 180 / Math.PI);
    profile.push(row[row.length >> 1]!);
    if (Math.abs(lat[y]!) < 5) core.push(...row);
  }
  const peak = Math.max(...profile);
  const above = lat.filter((_, i) => profile[i]! >= .5 * peak);
  const logs = core.map(v => Math.log10(Math.max(v, 1e-3)));
  const mean = logs.reduce((a, b) => a + b, 0) / logs.length;
  core.sort((a, b) => a - b);
  return {
    fwhmDeg: above.length ? Math.max(...above) - Math.min(...above) : 0,
    logAvStd: Math.sqrt(logs.reduce((a, b) => a + (b - mean) ** 2, 0) / logs.length),
    darkFraction: core.filter(v => v > 1).length / core.length,
    medianAv: core[core.length >> 1]!,
  };
}

// Gaia DR3 reference cone. At the old 1 degree, 384 x 256 sampling,
// strict 3 x 3 local maxima admitted at most 15750 sources/deg².
// Include the background ring outside the cone to avoid an edge loss.
// Each regression is tied to its original measurement grid, column
// sampling and line estimator. Never compare counts across apertures.
const grids = [
  {name: 'all-sky references', locks: LOCKED, width: 768, height: 768, fov: .41, cone: .2, scale: 5},
  {name: 'one-degree field', locks: LEGACY, width: 384, height: 256, fov: 1, cone: 0, scale: 1},
];
// Point sources per deg^2 in G < 14, 14-16 and 16-18:
// local maxima of the linear G image, flux summed over 3 x 3 pixels less
// the 5 x 5 ring median.
function starCounts(g: ArrayLike<number>, w: number, h: number, fovDeg: number, cone: number) {
  const counts: [number, number, number] = [0, 0, 0];
  const radius = cone * Math.PI / 180;
  const pixels = Math.tan(radius) * h / (2 * Math.tan(fovDeg * Math.PI / 360));
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    if (cone && (x + .5 - w / 2) ** 2 + (y + .5 - h / 2) ** 2 > pixels ** 2) continue;
    const v = g[y * w + x]!;
    let peak = true, sum = 0;
    const ring: number[] = [];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const u = g[(y + j) * w + x + i]!;
      if (Math.abs(i) <= 1 && Math.abs(j) <= 1) { if ((i || j) && u >= v) peak = false; sum += u; }
      else ring.push(u);
    }
    if (!peak) continue;
    ring.sort((a, b) => a - b);
    const flux = sum - 9 * ring[ring.length >> 1]!;
    if (!(flux > 0)) continue;
    const mag = 22.5 - 2.5 * Math.log10(flux);
    if (mag < 14) counts[0]++;
    else if (mag < 16) counts[1]++;
    else if (mag < 18) counts[2]++;
  }
  const area = cone ? 2 * Math.PI * (1 - Math.cos(radius)) * (180 / Math.PI) ** 2 : fovDeg * fovDeg * w / h;
  return counts.map(c => c / area) as [number, number, number];
}

async function measure(page: Page, grid: typeof grids[number]) {
  const {width, height, fov, cone, scale} = grid;
  const out: Record<string, Record<string, unknown>> = {};
  for (const [l, b] of POINTINGS) {
    const wide = sunPose(l, b, FOV), narrow = sunPose(l, b, fov);
    const r = await page.evaluate(async ({wide, narrow, W, H, width, height, scale}) => {
      const v = window.__galaxyViewer!;
      v.setCamera(wide);
      for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
      const gaia = await v.renderSceneLinear({width: W, height: H, bandIds: ['gaia.rp', 'gaia.g', 'gaia.bp']});
      const ha = await v.renderSceneLinear(scale > 1
        ? {width: W, height: H, stage: 'lineHaObserved'}
        : {width: W, height: H, bandIds: ['hst.acs.f658n', 'hst.acs.f625w', 'hst.acs.f555w']});
      // sky.py samples the nearest GNILC pixel at each ray centre. The
      // clipmap marches one ray per 2x2 block, a 31 arcmin footprint here.
      // Use a finer odd grid and retain its central sightline in each cell
      // (6.26 arcmin at field centre, before bilinear reconstruction).
      const mid = scale >> 1;
      const column = await v.renderSceneLinear({width: W * scale, height: H * scale, stage: scale > 1 ? 'tauVColumn' : 'tauV'});
      const tau = Array.from({length: W * H}, (_, i) =>
        column[(Math.floor(i / W) * scale + mid) * W * scale + (i % W) * scale + mid]!);
      v.setCamera(narrow);
      for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
      const stars = await v.renderSceneLinear({width, height, bandIds: ['gaia.g', 'gaia.g', 'gaia.g']});
      return {gaia, ha, tau, stars: stars.slice(0, width * height)};
    }, {wide, narrow, W, H, width, height, scale});
    if (cone && process.env.MW_SHEET_DIR) {
      // Display frames and linear planes for the comparison sheets (scratch only).
      const dir = process.env.MW_SHEET_DIR;
      await page.evaluate(async wide => {
        window.__galaxyViewer!.setCamera(wide);
        for (let i = 0; i < 30; i++) await new Promise(requestAnimationFrame);
      }, wide);
      await page.locator('#galaxy-canvas').screenshot({path: `${dir}/display_${l}_${b}.png`});
      writeFileSync(`${dir}/gaia_${l}_${b}.f32`, Buffer.from(new Float32Array(r.gaia).buffer));
      writeFileSync(`${dir}/tau_${l}_${b}.f32`, Buffer.from(new Float32Array(r.tau.slice(0, W * H)).buffer));
    }
    const rp = box(r.gaia, 0, 5), g = box(r.gaia, 1, 5), bp = box(r.gaia, 2, 5);
    // Finkbeiner measures the attenuated line. Isolate it in the source
    // LUT before transport so a red stellar continuum cannot mimic H-alpha.
    const halpha = scale > 1 ? box(r.ha, 0, 5) : Math.max(0, box(r.ha, 0, 5) - box(r.ha, 1, 5));
    out[`${l},${b}`] = {g, bOverR: bp / rp, halphaExcess: halpha, ...dustStats(r.tau),
      counts: starCounts(r.stars, width, height, fov, cone)};
  }
  const g0 = out['0,0']!.g as number, h0 = out['0,0']!.halphaExcess as number;
  for (const s of Object.values(out)) {
    s.sb = (s.g as number) / g0;
    s.halphaExcess = (s.halphaExcess as number) / h0;
  }
  return out;
}

for (const grid of grids) test('Milky Way from the Sun against ' + grid.name, async ({page}) => {
  test.setTimeout(600000);
  await page.setViewportSize({width: 960, height: 640});
  await page.goto('/');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 120000});
  // The dust field tile bakes in a worker; read dust only once it has landed.
  await page.waitForFunction(() => (window as { __dustFieldReady?: boolean }).__dustFieldReady === true, null, { timeout: 90000 });
  await page.evaluate(() => {
    const v = window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setObs({freezeDetectorNoise: true});
  });
  const stats = await measure(page, grid);
  const rows = Object.entries(stats).map(([key, s]) => {
    const ref = REFERENCE[key as Key]!;
    return {pointing: key, sb: s.sb, refEso: ref.eso, refGaia: ref.gaiaDensity, bOverR: s.bOverR,
      refEsoBOverR: ref.esoBOverR, refGaiaBOverR: ref.gaiaBOverR, fwhmDeg: s.fwhmDeg, refFwhm: ref.fwhmDeg,
      logAvStd: s.logAvStd, refLogAvStd: ref.logAvStd, darkFraction: s.darkFraction, refDark: ref.darkFraction,
      medianAv: s.medianAv, refAv: ref.medianAv, halpha: s.halphaExcess, refHalpha: ref.halpha,
      counts: s.counts, refCounts: ref.gaiaCounts};
  });
  console.table(rows);
  if (process.env.MW_HARNESS_OUT) writeFileSync(process.env.MW_HARNESS_OUT + (grid.cone ? '' : '.legacy'), JSON.stringify(rows, null, 1));
  for (const row of rows) {
    const lock = grid.locks[row.pointing as Key]!;
    const relative = (key: 'sb' | 'bOverR' | 'fwhmDeg' | 'medianAv' | 'halpha') =>
      expect.soft(Math.abs(row[key] as number - lock[key]), `${row.pointing} ${key}`).toBeLessThanOrEqual(TOLERANCE[key] * lock[key] + 1e-6);
    const absolute = (key: 'logAvStd' | 'darkFraction') =>
      expect.soft(Math.abs(row[key] as number - lock[key]), `${row.pointing} ${key}`).toBeLessThanOrEqual(TOLERANCE[key]);
    relative('sb'); relative('bOverR'); relative('fwhmDeg'); relative('medianAv'); relative('halpha');
    absolute('logAvStd'); absolute('darkFraction');
    (row.counts as number[]).forEach((count, i) =>
      expect.soft(Math.abs(count - lock.counts[i]!), `${row.pointing} counts ${i}`).toBeLessThanOrEqual(10 + lock.counts[i]! / 2));
  }
});
