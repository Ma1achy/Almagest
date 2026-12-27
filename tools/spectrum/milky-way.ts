// Checks the full-spectrum physics on a Milky-Way-like galaxy: integrated
// band luminosities against published ones, one plot, and lines of sight from
// the Sun.
//   node tools/spectrum/run.mjs tools/spectrum/milky-way.ts <output directory>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { findScenario } from '../../src/makers/galaxy/presets';
import { MILKY_WAY } from '../../src/makers/galaxy/catalogue/milky-way';
import { buildGalaxyStructureContext } from '../../src/makers/galaxy/subsystems/galaxy-field';
import { composition } from '../../src/makers/galaxy/physics/abundances';
import { params as calibration } from '../../src/makers/galaxy/physics/data/params';
import { topHat } from '../../src/makers/galaxy/physics/spectrum/band';
import { bremsEmissivity, electronLIS, pionEmissivity, synchrotronEmissivity } from '../../src/makers/galaxy/physics/spectrum/cosmic-rays';
import { KPC, MSUN, MP, PC, brightnessK, evOfNu, integrateLog, nuOfEv, nuOfUm, umOfNu } from '../../src/core/light/spectrum-domain';
import { ElementEmissivity, elementWeights } from '../../src/makers/galaxy/physics/spectrum/element-emissivity';
import { HALO_GAS, haloSoftEmissivity, hotGasContinuum } from '../../src/makers/galaxy/physics/spectrum/sources';
import { freeFreeOpacity } from '../../src/makers/galaxy/physics/spectrum/freefree';
import { MW_COSMIC_RAYS, bandPower, galaxySpectrum, type Component } from '../../src/makers/galaxy/physics/spectrum/galaxy';
import { gaussianProfile, h21OpacityPerColumn } from '../../src/makers/galaxy/physics/spectrum/lines';
import { CMB, dustOptics, gasCrossSection, photonPairOpacity } from '../../src/makers/galaxy/physics/spectrum/opacity';

type Which = 'power' | 'intrinsic';
interface Check { name: string; comps: Component[]; lo: number; hi: number; which: Which; pub: number; range: [number, number]; source: string; input?: boolean }
const eV = nuOfEv, um = nuOfUm;
const STRONG = 'Strong+ 2010, arXiv:1008.4330 Table 2 (model range)';
const CHECKS: Check[] = [
  { name: 'synchrotron 1 MHz-100 GHz', comps: ['synchrotron'], lo: 1e6, hi: 1e11, which: 'intrinsic', pub: 2.76e38, range: [1.48e38, 3.72e38], source: STRONG },
  { name: 'dust 42.5-122.5 um', comps: ['dust'], lo: um(122.5), hi: um(42.5), which: 'power', pub: 1.9e43, range: [1.9e43, 1.9e43], source: STRONG },
  { name: 'dust, all infrared', comps: ['dust'], lo: um(1000), hi: um(3), which: 'power', pub: 5.2e43, range: [5.2e43, 5.2e43], source: STRONG },
  { name: 'starlight 0.1-8 um', comps: ['stars'], lo: um(8), hi: um(0.1), which: 'intrinsic', pub: 19.6e43, range: [19.6e43, 19.6e43], source: STRONG },
  { name: 'hot gas 0.5-2 keV', comps: ['hot'], lo: eV(500), hi: eV(2000), which: 'intrinsic', pub: 2.5e39, range: [0.8e39, 5e39], source: 'Snowden+ 1997; Wang 1998; Miller & Bregman (spread)' },
  { name: 'X-ray binaries 2-10 keV', comps: ['binaries'], lo: eV(2000), hi: eV(1e4), which: 'intrinsic', pub: 2.7e39, range: [2.2e39, 3.3e39], source: 'Grimm+ 2002, astro-ph/0109239', input: true },
  { name: 'inverse Compton 0.01-100 MeV', comps: ['compton'], lo: eV(1e4), hi: eV(1e8), which: 'intrinsic', pub: 2.81e38, range: [1.09e38, 5.63e38], source: STRONG },
  { name: 'pion decay 0.1-100 GeV', comps: ['pion'], lo: eV(1e8), hi: eV(1e11), which: 'intrinsic', pub: 6.46e38, range: [4.79e38, 6.75e38], source: STRONG },
  { name: 'inverse Compton 0.1-100 GeV', comps: ['compton'], lo: eV(1e8), hi: eV(1e11), which: 'intrinsic', pub: 1.76e38, range: [1.25e38, 2.59e38], source: STRONG },
  { name: 'bremsstrahlung 0.1-100 GeV', comps: ['brems'], lo: eV(1e8), hi: eV(1e11), which: 'intrinsic', pub: 0.88e38, range: [0.46e38, 1.08e38], source: STRONG },
  { name: 'all gamma 0.1-100 GeV', comps: ['pion', 'compton', 'brems'], lo: eV(1e8), hi: eV(1e11), which: 'intrinsic', pub: 9.12e38, range: [6.7e38, 10.3e38], source: STRONG },
];

const GROUPS: [string, string, Component[]][] = [
  ['Starlight', '#257de0', ['stars']], ['Dust', '#f47230', ['dust', 'spinning']],
  ['Ionised and hot gas', '#00b894', ['ionised', 'hot']], ['Synchrotron', '#f2a600', ['synchrotron']],
  ['Inverse Compton', '#ee7fac', ['compton']], ['Bremsstrahlung', '#008a17', ['brems']],
  ['Pion decay', '#6a4ce2', ['pion']], ['X-ray binaries', '#ec4647', ['binaries']],
];

const LABEL: Record<string, string> = {
  'synchrotron 1 MHz-100 GHz': 'published synchrotron', 'dust, all infrared': 'published infrared', 'starlight 0.1-8 um': 'published starlight',
  'hot gas 0.5-2 keV': 'published hot gas', 'inverse Compton 0.01-100 MeV': 'published inverse Compton',
  'pion decay 0.1-100 GeV': 'published pion decay', 'inverse Compton 0.1-100 GeV': 'published inverse Compton', 'bremsstrahlung 0.1-100 GeV': 'published bremsstrahlung',
};

/**
 * What photon counting allows: this galaxy at 1 Mpc, light spread evenly over
 * a disc of 15 kpc radius, in a band one e-fold wide, on 1 m^2 of perfect
 * collector. Real images are peaked, so bright parts do far better.
 */
function counts(s: ReturnType<typeof galaxySpectrum>) {
  const d = 1e3 * KPC, arcsec2 = Math.PI * (15 / 1e3 * 206264.806) ** 2;
  return ([['V', nuOfUm(0.55)], ['1 keV', eV(1e3)], ['5 keV', eV(5e3)], ['100 keV', eV(1e5)], ['1 MeV', eV(1e6)], ['1 GeV', eV(1e9)], ['1 TeV', eV(1e12)], ['100 um', nuOfUm(100)], ['21 cm', 1.42e9], ['100 MHz', 1e8]] as const).map(([band, nu]) => {
    const i = s.nu.findIndex((x) => x >= nu), p = GROUPS.reduce((q, g) => q + g[2].reduce((r, c) => r + s.power[c][i]!, 0), 0);
    const rate = p / (evOfNu(nu) * 1.602177e-12) / (4 * Math.PI * d * d) * 1e4;
    return { band, photonsPerM2S: rate, perArcsec2: rate / arcsec2, secondsFor100PerArcsec2: 100 * arcsec2 / rate, jansky: p / nu / (4 * Math.PI * d * d) * 1e23 };
  });
}

function plot(s: ReturnType<typeof galaxySpectrum>) {
  const W = 1500, HT = 860, L = 90, R = 40, T = 150, B = 110, x0 = 5, x1 = 32.5, y0 = 33, y1 = 45;
  const X = (nu: number) => L + (Math.log10(nu) - x0) / (x1 - x0) * (W - L - R);
  const Y = (p: number) => HT - B - (Math.log10(p) - y0) / (y1 - y0) * (HT - T - B);
  const o: string[] = [], text = (x: number, y: number, t: string, size = 14, fill = '#666666', anchor = 'start', extra = '') =>
    o.push(`<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${size}" fill="${fill}" text-anchor="${anchor}" ${extra}>${t}</text>`);
  o.push(`<rect width="${W}" height="${HT}" fill="#ffffff"/><clipPath id="c"><rect x="${L}" y="${T}" width="${W - L - R}" height="${HT - T - B}"/></clipPath>`);
  text(L, 36, 'Milky-Way-like galaxy, 100 kHz to 1 EeV: light that leaves the galaxy', 22, '#191919', 'start', 'font-weight="600"');
  text(L, 60, 'Lines: this physics on the scene\'s own gas and stars. Labelled bars, in the same colours: published totals, before absorption, at their mean level across the band.', 14);
  GROUPS.forEach(([name, col], i) => { const x = L + (i % 4) * 230, y = 88 + Math.floor(i / 4) * 24; o.push(`<path d="M${x} ${y - 5}h26" stroke="${col}" stroke-width="3"/>`); text(x + 34, y, name, 14, '#191919'); });
  for (let e = y0; e <= y1; e += 2) { const y = Y(10 ** e); o.push(`<path d="M${L} ${y}H${W - R}" stroke="#e7e7e7"/>`); text(L - 10, y + 5, `10<tspan dy="-6" font-size="10">${e}</tspan>`, 14, '#666666', 'end'); }
  text(24, (T + HT - B) / 2, 'Power per e-fold of frequency (erg/s)', 14, '#666666', 'middle', `transform="rotate(-90 24 ${(T + HT - B) / 2})"`);
  const ticks: [string, number][] = [['1 km', um(1e9)], ['21 cm', 1.42e9], ['1 mm', um(1000)], ['100 um', um(100)], ['1 um', um(1)], ['912 A', um(0.0912)], ['1 keV', eV(1e3)], ['1 MeV', eV(1e6)], ['1 GeV', eV(1e9)], ['1 TeV', eV(1e12)], ['1 PeV', eV(1e15)]];
  for (const [t, nu] of ticks) { o.push(`<path d="M${X(nu)} ${HT - B}v6" stroke="#c2c2c2"/>`); text(X(nu), HT - B + 24, t.replace('um', 'µm').replace('912 A', '912 Å'), 13, '#666666', 'middle'); }
  o.push(`<path d="M${L} ${HT - B}H${W - R}" stroke="#c2c2c2"/>`);
  text((L + W - R) / 2, HT - B + 50, 'Wavelength or photon energy', 14, '#666666', 'middle');
  o.push('<g clip-path="url(#c)" fill="none">');
  const total = s.nu.map((_, i) => GROUPS.reduce((q, g) => q + g[2].reduce((r, c) => r + s.power[c][i]!, 0), 0));
  const path = (ys: number[]) => { let d = '', pen = false; ys.forEach((p, i) => { if (!(p > 1e30)) { pen = false; return; } d += `${pen ? 'L' : 'M'}${X(s.nu[i]!).toFixed(1)} ${Y(p).toFixed(1)}`; pen = true; }); return d; };
  o.push(`<path d="${path(total)}" stroke="#d6d6d6" stroke-width="7" stroke-linejoin="round"/>`);
  for (const [, col, cs] of GROUPS) o.push(`<path d="${path(s.nu.map((_, i) => cs.reduce((q, c) => q + s.power[c][i]!, 0)))}" stroke="${col}" stroke-width="2" stroke-linejoin="round"/>`);
  o.push('</g>');
  for (const c of CHECKS) {
    const w = Math.log(c.hi / c.lo), y = Y(c.pub / w), xm = (X(c.lo) + X(c.hi)) / 2;
    if (c.name.startsWith('all')) continue;
    o.push(`<path d="M${X(c.lo)} ${y}H${X(c.hi)}M${xm} ${Y(c.range[0] / w)}V${Y(c.range[1] / w)}" stroke="${GROUPS.find((g) => g[2].includes(c.comps[0]!))![1]}" stroke-width="4" stroke-opacity="0.75" fill="none"/>`);
    const right = c.lo === eV(1e8);
    text(right ? X(c.hi) + 8 : xm, right ? y + 5 : y - 10, LABEL[c.name] ?? '', 12, '#191919', right ? 'start' : 'middle');
  }
  text(L, HT - 22, 'Grey band: sum. Hot gas is the local layer only, with no bulge, so it lies below its published bar. Cosmic rays are flat outside the Sun\'s radius; if they fall, radio and gamma halve. Numbers and sources: milky-way-spectrum.json.', 13);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${HT}" viewBox="0 0 ${W} ${HT}" font-family="Helvetica, Arial, sans-serif">${o.join('\n')}</svg>`;
}

/** Emission measure of the ionised layer to the pole, cm^-6 pc: WHAM's lognormal centre, 1.406 (Hill et al. 2008, arXiv:0805.0155, Table 1). */
const POLE_EM = 1.4;

/** From the Sun: columns through the scene's gas toward the centre and the pole, and what they do to light. */
function linesOfSight(params: Parameters<typeof galaxySpectrum>[0]) {
  const gas = buildGalaxyStructureContext(params).gas!, k = gas.kpcPerUnit, r0 = MILKY_WAY.r0Kpc;
  const toH = MSUN / PC ** 3 / (1.36 * 1.00728 * MP);
  // The mean over the Sun's azimuth: one sight line of a clumpy field is not a test.
  const column = (kind: 'gc' | 'pole', rMin = 0) => {
    let hi = 0, h2 = 0;
    const nPhi = 48, n = 400;
    for (let a = 0; a < nPhi; a++) {
      const p = 2 * Math.PI * (a + 0.5) / nPhi, len = kind === 'gc' ? r0 - rMin : 2;
      for (let i = 0; i < n; i++) {
        const s = (i + 0.5) / n * len, r = kind === 'gc' ? r0 - s : r0, z = kind === 'gc' ? 0 : s;
        const at = [r * Math.cos(p) / k, r * Math.sin(p) / k, z / k] as const, w = len / n * KPC * toH / nPhi;
        hi += w * gas.rho('HI', ...at); h2 += w * gas.rho('H2', ...at);
      }
    }
    return { hi, h2 };
  };
  const xray = (c: { hi: number; h2: number }) => {
    // Energy at which gas and dust together reach tau = 1, above the edges.
    const tau = (e: number) => c.hi * gasCrossSection(eV(e), { h2: 0, hii: 0, oh: 8.69 }).total + c.h2 * gasCrossSection(eV(e), { h2: 1, hii: 0, oh: 8.69 }).total +
      (c.hi + c.h2) * 4.9e-22 * dustOptics(eV(e)).k * (1 - dustOptics(eV(e)).albedo);
    let lo = 100, hi = 1e5;
    while (hi / lo > 1.001) { const m = Math.sqrt(lo * hi); if (tau(m) > 1) lo = m; else hi = m; }
    return lo;
  };
  const gc = column('gc'), outside = column('gc', 0.3), pole = column('pole');
  const polar = (nu: number, em: number) => {
    // Synchrotron mixed evenly with the ionised layer out to 1.4 kpc, then clear.
    const tau = em * PC * freeFreeOpacity(nu, 8000);
    let i = 0;
    for (let j = 0; j < 40; j++) {
      const z = (j + 0.5) * 0.1, b = Math.hypot(MW_COSMIC_RAYS.bRandom * Math.exp(-z / MW_COSMIC_RAYS.bZ), MW_COSMIC_RAYS.bRegular * Math.exp(-z));
      i += synchrotronEmissivity(nu, b, 0.02) * (1 - z / MW_COSMIC_RAYS.halo) * 0.1 * KPC / (4 * Math.PI) * Math.exp(-tau * Math.min(1, z / 1.4));
    }
    return i;
  };
  let peak = 1e5, best = 0;
  for (let nu = 1e5; nu < 1e8; nu *= 1.05) { const v = polar(nu, POLE_EM); if (v > best) { best = v; peak = nu; } }
  return {
    centre: { ...gc, xrayTau1Ev: xray(gc) },
    centreWithoutInner300pc: { ...outside, xrayTau1Ev: xray(outside) },
    pole: { ...pole, xrayTau1Ev: xray(pole) },
    publishedNote: 'centre N_H (from X-ray sources) 6e22-1e23; pole N_HI about 1-3e20',
    h21PolePeakTau: pole.hi * h21OpacityPerColumn(250, gaussianProfile(0, 10)), h21CentrePeakTau: gc.hi * h21OpacityPerColumn(100, gaussianProfile(0, 30)),
    synchrotronPole408MHzK: brightnessK(4.08e8, polar(4.08e8, POLE_EM)), polarTurnoverHz: peak, tauFreeFree1MHz: POLE_EM * PC * freeFreeOpacity(1e6, 8000),
    centreTransmission2PeV: Math.exp(-r0 * KPC * photonPairOpacity(eV(2.2e15), CMB)),
  };
}

/**
 * Why bremsstrahlung is bright: the ratio to pion decay needs no gas mass or
 * cosmic-ray map. Strong et al. 2010 have 0.136. The second spectrum is the
 * one Casandjian 2015 (arXiv:1506.00047, sec. 9.3 and Table 4) fitted to
 * Fermi's local gamma rays; both use the same cross-section here.
 */
function electronCheck() {
  const gamma = (t: number) => 380 * (t + (t + 4) ** -0.5) ** -3.22;
  const power = (q: (e: number) => number) => integrateLog((e) => e * q(e), 0.1, 100, 60);
  const pion = power(pionEmissivity);
  return { voyagerPamela: power((e) => bremsEmissivity(e)) / pion, fermiLocalGas: power((e) => bremsEmissivity(e, gamma)) / pion,
    fluxRatioAt: [0.1, 0.3, 1, 3, 10].map((t) => [t, electronLIS(t) / gamma(t)]) };
}

export function main([out]: string[]) {
  if (!out) throw new Error('give an output directory');
  mkdirSync(out, { recursive: true });
  const params = findScenario('milky_way')!.params;
  const n = 420, nus = Array.from({ length: n }, (_, i) => 1e5 * (eV(1e18) / 1e5) ** (i / (n - 1)));
  const file = readFileSync('src/makers/galaxy/physics/data/light/element-emissivity.u16');
  const table = new ElementEmissivity(new Uint16Array(file.buffer.slice(file.byteOffset, file.byteOffset + file.length)),
    elementWeights(composition(calibration.solarOH, 'ionised', 1e-3, 0)));
  const step = Math.log(nus[1]! / nus[0]!);
  // Averaged over one step of the plot, so that no line falls between two points.
  const hot = (nu: number) => evOfNu(nu) > 1.24e-3 && evOfNu(nu) < 1.8e5 ? table.mean(topHat(umOfNu(nu), step), HALO_GAS.T) : hotGasContinuum(nu, HALO_GAS.T);
  const flat = galaxySpectrum(params, nus, MW_COSMIC_RAYS, hot), falling = galaxySpectrum(params, nus, { ...MW_COSMIC_RAYS, rScaleOuter: 3 }, hot);
  console.log('0.5-2 keV emissivity over measured', table.power(500, 2000, HALO_GAS.T) / haloSoftEmissivity());
  console.log('bremsstrahlung over pion decay, 0.1-100 GeV, per atom', electronCheck());
  const rows = CHECKS.map((c) => {
    const at = (s: typeof flat) => bandPower(s, c.comps, c.lo, c.hi, c.which);
    return { band: c.name, model: at(flat), modelFallingOuterDisc: at(falling), published: c.pub, range: c.range, ratio: at(flat) / c.pub, ratioFalling: at(falling) / c.pub, source: c.source, isInput: !!c.input };
  });
  for (const r of rows) console.log(r.band.padEnd(32), r.model.toExponential(2), r.modelFallingOuterDisc.toExponential(2), 'published', r.published.toExponential(2), 'ratio', r.ratio.toFixed(2), r.ratioFalling.toFixed(2), r.isInput ? '(input)' : '');
  const los = linesOfSight(params);
  console.log(flat.budget, los);
  const photons = counts(flat);
  console.table(photons);
  writeFileSync(`${out}/milky-way-spectrum.svg`, plot(flat));
  writeFileSync(`${out}/milky-way-spectrum.json`, JSON.stringify({ rows, budget: flat.budget, linesOfSight: los, photonsAt1Mpc: photons, um: flat.nu.map(umOfNu), eV: flat.nu.map(evOfNu), power: flat.power, intrinsic: flat.intrinsic }, (_, v) => typeof v === 'number' ? Number(v.toPrecision(5)) : v));
}
