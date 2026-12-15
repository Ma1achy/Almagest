import { writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { MILKY_WAY, sunPose } from '../src/photometric/milky-way';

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
// Every render value is locked at the current figure with a deliberately
// loose tolerance. TODO(milky-way): tighten each tolerance as the engine
// approaches the reference column, and move the lock toward it.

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

// Current renders of the default scenario. TODO(milky-way): every
// tolerance below is a lock, not a target; tighten as rounds converge.
// Locked from the default scenario at the commit that introduced this harness.
const LOCKED: Record<Key, {sb: number; bOverR: number; fwhmDeg: number; logAvStd: number;
  darkFraction: number; medianAv: number; halpha: number; counts: [number, number, number]}> = {
// Re-locked after ISM P1 (554be674, clumpy lognormal dust and one corrugation field). Against the
// references the move is mixed: l=0 A_V and the l=30 lane width moved toward Planck; l=90/180/330 A_V
// moved away; the b=+-5 north-south asymmetry stays reversed. The G 16-18 counts rose (l=0 38 -> 397)
// with no change to the galaxy's stars: this local-maximum detector counts glow peaks between dust
// clumps. TODO: a PSF-shape detector before counts are read as resolved stars.
  '0,0': {sb: 1.0, bOverR: 0.2063, fwhmDeg: 3.909, logAvStd: 0.2476, darkFraction: 1.0, medianAv: 4.525, halpha: 1.0, counts: [0.7, 1.3, 396.7]},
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
// TODO(milky-way): tighten. Ratios are relative; A_V log scatter and dark
// fraction are absolute. The `counts` column is reported only: resolved
// stars are checked against Gaia below (GAIA_G16).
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

// Point sources per deg^2 in G < 14, 14-16 and 16-18 from a 1 deg field:
// local maxima of the linear G image, flux summed over 3 x 3 pixels less
// the 5 x 5 ring median.
function starCounts(g: ArrayLike<number>, w: number, h: number, fovDeg: number) {
  const counts: [number, number, number] = [0, 0, 0];
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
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
  const area = fovDeg * fovDeg * w / h;
  return counts.map(c => c / area) as [number, number, number];
}

// Resolved stars. The (0,0) count lock (G 16-18: 396.7) counted local maxima
// of glow between dust clumps, not stars, and was replaced (owner, 2026-12-15)
// by Gaia-anchored checks. Counts are read at 0.25 deg on 384 x 256 (3.5"/px)
// so G < 16 is not confusion limited even in Baade's window (0.06 per pixel).
// A source counts only if it is PSF-shaped in the linear G image: its peak
// pixel holds at least a fifth of the background-subtracted 3 x 3 flux, and
// the 3 x 3 core at least 60% of the 5 x 5. Glow peaks, as wide as the
// diffuse light, fail both.
const COUNT_FOV = .25, CW = 384, CH = 256;
// Gaia DR3 G < 16 per deg^2 (ESA archive, 0.2 deg cones; the 12 pointings are
// tools/milky-way/refs counts.json, summed over G bins; Baade's window
// (l, b) = (1.0, -3.9) fetched the same way, 2026-12-15).
const GAIA_G16: Record<string, number> = {'0,0': 6008, '0,20': 1536, '0,-20': 2220, '0,90': 286,
  '0,-90': 374, '90,0': 6788, '180,0': 2499, '1,-3.9': 59970};
// Gaia Baade's window over (0,0), G < 16: 59970 / 6008 = 9.98.
const BAADE = [1.0, -3.9] as const;
const GAIA_G5: Record<string, number> = {'0,5': 10234, '0,-5': 31600};
// Render over Gaia, G < 16, allowed within these factors. Off the plane the
// stars depend on the population model only; in the plane also on the dust
// (A_V ~ 5-30 at b = 0), which is calibrated separately.
const COUNT_FACTOR = {offPlane: 4, plane: 8};
// Measured at 8113dbdf+ (arch/mw-stars), model G < 16 per deg^2 [detected]:
// (0,0) 10081 [4117], (0,20) 2568 [2229], (0,-20) 2504 [2293], (0,90) 119
// [149], (0,-90) 158 [331], (90,0) 1616 [1280], (180,0) 859 [1163],
// Baade 7798 [3093]. Detected includes the catalogue's bright tail. The
// Baade/(0,0) ratio is 0.77 against Gaia's 9.98: the window is not clear of
// dust in the render (dust model, calibrated separately), so that check fails
// until it is. With the population's stars off the detector finds under 5%
// of Gaia's G < 16 at (0,0) and (0,+-5), where the old lock counted glow;
// the peaks it rejects as glow-shaped are 0-160 per deg^2 with stars on.

function psfSources(g: ArrayLike<number>, w: number, h: number, fovDeg: number, limit: number) {
  let stars = 0, glow = 0;
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    const v = g[y * w + x]!;
    let peak = true, core = 0, outer = 0;
    const ring: number[] = [];
    for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) {
      const u = g[(y + j) * w + x + i]!;
      if (Math.abs(i) <= 1 && Math.abs(j) <= 1) { if ((i || j) && u >= v) peak = false; core += u; } else { ring.push(u); outer += u; }
    }
    if (!peak) continue;
    ring.sort((a, b) => a - b);
    const bg = ring[ring.length >> 1]!;
    const flux = core - 9 * bg;
    if (!(flux > 0) || 22.5 - 2.5 * Math.log10(flux) >= limit) continue;
    if (v - bg >= flux / 5 && flux >= .6 * (flux + outer - 16 * bg)) stars++;
    else glow++;
  }
  const area = fovDeg * fovDeg * w / h;
  return {stars: stars / area, glow: glow / area};
}

// Model N(G < 16) per deg^2 from the renderer's resolved-star field: four
// cumulative counts per pixel 3.5 mag apart ending at the isolated limit,
// log-linear between them (renderer.readStarField).
function modelCounts(field: {width: number; height: number; data: number[]}, fovDeg: number, g: number) {
  let sum = 0;
  const n = field.width * field.height;
  for (let p = 0; p < n; p++) {
    const d = field.data.slice(p * 9, p * 9 + 6);
    const edges = [0, 1, 2, 3].map(j => d[4]! - 3.5 * (3 - j));
    const counts = d.slice(0, 4).map(c => Math.max(c, 1e-30));
    let value = counts[3]!;
    if (g < edges[0]!) value = counts[0]! * Math.exp(Math.max(Math.log(counts[1]! / counts[0]!) / 3.5, 1.4) * (g - edges[0]!));
    else for (let j = 0; j < 3; j++) if (g <= edges[j + 1]!) {
      value = counts[j]! * (counts[j + 1]! / counts[j]!) ** ((g - edges[j]!) / 3.5); break;
    }
    sum += value > 1e-20 ? value : 0;
  }
  return sum / n / (fovDeg / field.height) ** 2;
}

async function resolvedCounts(page: Page, lDeg: number, bDeg: number, population = true) {
  const {g, field} = await page.evaluate(async ({pose, CW, CH, population}) => {
    const v = window.__galaxyViewer!;
    v.setParams({enablePopulationStars: population});
    v.setCamera(pose);
    for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
    const img = await v.renderSceneLinear({width: CW, height: CH, bandIds: ['gaia.g', 'gaia.g', 'gaia.g']});
    const field = await window.__galaxyRenderer!.readStarField();
    v.setParams({enablePopulationStars: true});
    return {g: img.slice(0, CW * CH), field};
  }, {pose: sunPose(lDeg, bDeg, COUNT_FOV), CW, CH, population});
  return {...psfSources(g, CW, CH, COUNT_FOV, 16), model: field ? modelCounts(field, COUNT_FOV, 16) : 0};
}

async function measure(page: Page) {
  const out: Record<string, Record<string, unknown>> = {};
  for (const [l, b] of POINTINGS) {
    const wide = sunPose(l, b, FOV), narrow = sunPose(l, b, 1);
    const r = await page.evaluate(async ({wide, narrow, W, H}) => {
      const v = window.__galaxyViewer!;
      v.setCamera(wide);
      for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
      const gaia = await v.renderSceneLinear({width: W, height: H, bandIds: ['gaia.rp', 'gaia.g', 'gaia.bp']});
      const ha = await v.renderSceneLinear({width: W, height: H, bandIds: ['hst.acs.f658n', 'hst.acs.f625w', 'hst.acs.f555w']});
      const tau = await v.renderSceneLinear({width: W, height: H, stage: 'tauV'});
      v.setCamera(narrow);
      for (let i = 0; i < 20; i++) await new Promise(requestAnimationFrame);
      const stars = await v.renderSceneLinear({width: 384, height: 256, bandIds: ['gaia.g', 'gaia.g', 'gaia.g']});
      return {gaia, ha, tau, stars: stars.slice(0, 384 * 256)};
    }, {wide, narrow, W, H});
    if (process.env.MW_SHEET_DIR) {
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
    // H-alpha proxy: F658N less the F625W continuum, both in nMgy (AB), so a
    // flat f_nu continuum cancels. Relative to (0,0) like the reference.
    const halpha = Math.max(0, box(r.ha, 0, 5) - box(r.ha, 1, 5));
    out[`${l},${b}`] = {g, bOverR: bp / rp, halphaExcess: halpha, ...dustStats(r.tau),
      counts: starCounts(r.stars, 384, 256, 1)};
  }
  const g0 = out['0,0']!.g as number, h0 = out['0,0']!.halphaExcess as number;
  for (const s of Object.values(out)) {
    s.sb = (s.g as number) / g0;
    s.halphaExcess = (s.halphaExcess as number) / h0;
  }
  return out;
}

test('Milky Way from the Sun against all-sky references', async ({page}) => {
  test.setTimeout(600000);
  await page.setViewportSize({width: 960, height: 640});
  await page.goto('/');
  await page.waitForFunction(() => window.__galaxyViewer?.getState().lastTelemetry, null, {timeout: 120000});
  await page.evaluate(() => {
    const v = window.__galaxyViewer!;
    v.setGuiVisible(false);
    v.setObs({freezeDetectorNoise: true});
  });
  const stats = await measure(page);
  const rows = Object.entries(stats).map(([key, s]) => {
    const ref = REFERENCE[key as Key]!;
    return {pointing: key, sb: s.sb, refEso: ref.eso, refGaia: ref.gaiaDensity, bOverR: s.bOverR,
      refEsoBOverR: ref.esoBOverR, refGaiaBOverR: ref.gaiaBOverR, fwhmDeg: s.fwhmDeg, refFwhm: ref.fwhmDeg,
      logAvStd: s.logAvStd, refLogAvStd: ref.logAvStd, darkFraction: s.darkFraction, refDark: ref.darkFraction,
      medianAv: s.medianAv, refAv: ref.medianAv, halpha: s.halphaExcess, refHalpha: ref.halpha,
      counts: s.counts, refCounts: ref.gaiaCounts};
  });
  console.table(rows);
  if (process.env.MW_HARNESS_OUT) writeFileSync(process.env.MW_HARNESS_OUT, JSON.stringify(rows, null, 1));
  for (const row of rows) {
    const lock = LOCKED[row.pointing as Key]!;
    const relative = (key: 'sb' | 'bOverR' | 'fwhmDeg' | 'medianAv' | 'halpha') =>
      expect(Math.abs(row[key] as number - lock[key]), `${row.pointing} ${key}`).toBeLessThanOrEqual(TOLERANCE[key] * lock[key] + 1e-6);
    const absolute = (key: 'logAvStd' | 'darkFraction') =>
      expect(Math.abs(row[key] as number - lock[key]), `${row.pointing} ${key}`).toBeLessThanOrEqual(TOLERANCE[key]);
    relative('sb'); relative('bOverR'); relative('fwhmDeg'); relative('medianAv'); relative('halpha');
    absolute('logAvStd'); absolute('darkFraction');
  }
  // Model G < 16 against Gaia, and Baade's window over (0,0) within x2 of
  // Gaia's ratio. Detected PSF-shaped sources are confusion limited in the
  // bulge (the drawn limit is seven sigma over all fainter stars), so the
  // population's counts are read from its star field.
  const counts: Record<string, {stars: number; glow: number; model: number}> = {};
  for (const key of Object.keys(GAIA_G16)) {
    const [l, b] = key.split(',').map(Number) as [number, number];
    counts[key] = await resolvedCounts(page, l, b);
  }
  console.table(Object.entries(counts).map(([key, c]) => ({pointing: key, model: c.model, detected: c.stars, glow: c.glow, gaia: GAIA_G16[key]})));
  for (const [key, c] of Object.entries(counts)) {
    const factor = key.endsWith(',0') || key === BAADE.join(',') ? COUNT_FACTOR.plane : COUNT_FACTOR.offPlane;
    expect.soft(Math.abs(Math.log(Math.max(c.model, 1e-3) / GAIA_G16[key]!)), `${key} G<16 counts`).toBeLessThanOrEqual(Math.log(factor));
  }
  const ratio = counts[BAADE.join(',')]!.model / Math.max(counts['0,0']!.model, 1e-3);
  const gaiaRatio = GAIA_G16[BAADE.join(',')]! / GAIA_G16['0,0']!;
  expect.soft(Math.abs(Math.log(ratio / gaiaRatio)), 'Baade window / (0,0) G<16').toBeLessThanOrEqual(Math.log(2));
  // The detector rejects the diffuse glow: with the population's stars off,
  // the pointings where the old lock counted 397-925 glow peaks per deg^2
  // show almost no PSF-shaped G < 16 sources.
  for (const key of ['0,0', '0,5', '0,-5']) {
    const [l, b] = key.split(',').map(Number) as [number, number];
    const glowOnly = await resolvedCounts(page, l, b, false);
    expect.soft(glowOnly.stars, `${key} PSF detector on glow only`).toBeLessThanOrEqual(.05 * (GAIA_G16[key] ?? GAIA_G5[key]!));
  }
});
