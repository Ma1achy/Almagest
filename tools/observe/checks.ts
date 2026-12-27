/** Ours against published calculators and measured limits: `npx vite-node tools/observe/checks.ts`. "given" is theirs, "assumed" is ours; no number was moved to make a row agree. */
import { AB0, BANDS, SUNLIGHT, dex, log10, ofSurface, scaled, spectrum, through, type Spectrum } from '../../src/observe/light';
import { area, bayer, box, silicon, CLEAR_WINDOW, GEAR, STOCK_WINDOW, type Gear, type Sensor } from '../../src/observe/gear';
import { depths, transmission } from '../../src/observe/sky/air';
import { electrons, faintest, patchSignal, pixelArcsec2, pixelSr, shares, starSignal } from '../../src/observe/measure';
import { spreadOf, widthOf } from '../../src/observe/spread';
import { answer } from '../../src/observe/gear';

export interface Row { check: string; unit: string; ours: number; theirs: number; given: string; assumed: string; source: string }
export const rows: Row[] = [];
const ab = (m: number) => scaled(AB0, dex(-.4 * m));
/** A flat (AB) sky of a magnitude a square arc second, a steradian. */
const flatSky = (m: number) => scaled(AB0, dex(-.4 * m) * 4.254517e10);
const ccd = (o: Partial<Sensor> & Pick<Sensor, 'pixelUm' | 'qe'>, readE: number): Sensor => ({ name: '', width: 4096, height: 4096, gains: [{ label: '', readE, fullE: 1e5, ePerStep: .01 }], bits: 16, offset: 0, darkE: 0, darkAtC: 0, darkDoublesC: 6, cooledC: 0, ...o });
/** The noise that a round Gaussian star covers, pixels (2.266 times the width squared). */
const gauss = (fwhmPx: number) => 2.266 * fwhmPx ** 2;

{ // Rubin: absolute light and limits
  const wide = { g: [402, 552], r: [552, 691], i: [691, 818] } as const, zero = { g: 28.5, r: 28.36, i: 28.17 }, sky = { g: 22.25, r: 21.2, i: 20.46 }, fwhm = { g: .87, r: .83, i: .8 }, m5 = { g: 24.82, r: 24.36, i: 23.93 };
  // Three mirrors .9, lenses .9, filter .95, thick CCD .92 ; no parts measured by us.
  for (const b of ['g', 'r', 'i'] as const) {
    const gear: Gear = { name: 'rubin', longestS: 30, mount: { kind: 'tracked' }, optics: { apertureM: 6.423, focalM: 10.31, transmission: .9 ** 3 * .9, blurUm: 0 }, filter: { name: b, through: box(wide[b][0], wide[b][1], .95) }, sensor: ccd({ pixelUm: 10, qe: [silicon(b === 'g' ? .88 : .92, true)] }, 9) };
    const air = transmission(depths({ heightM: 2650, haze: .04 }), 1), star = (m: number): Spectrum => ab(m).map((x, i) => x * air[i]!);
    rows.push({ check: `Rubin ${b}, magnitude of 1 electron a second`, unit: 'mag', ours: 2.5 * log10(electrons(gear, star(0))[0]!), theirs: zero[b], given: '6.423 m', assumed: 'mirrors .9 each, lenses .9, filter .95, sensor .92 (.88 in g)', source: 'SMTN-002' });
    rows.push({ check: `Rubin ${b}, faintest at 5, 30 s`, unit: 'mag', ours: faintest(5, m => starSignal(gear, star(m), gauss(fwhm[b] / .2), { sky: flatSky(sky[b]) }, { seconds: 30, count: 1 }).ratio), theirs: m5[b], given: 'sky, width, 9 e noise', assumed: 'as above', source: 'SMTN-002 v1.0' });
  }
}
{ // INT Wide Field Camera
  for (const b of ['B', 'V', 'R'] as const) {
    const gear: Gear = { name: 'int', longestS: 1, mount: { kind: 'tracked' }, optics: { apertureM: 2.54, focalM: 8.36, obstruction: .45, transmission: .87 * .85, blurUm: 0 }, filter: { name: b, through: scaled(BANDS[b].through, .85) }, sensor: ccd({ pixelUm: 13.5, qe: [silicon(.85)] }, 6) };
    rows.push({ check: `INT camera ${b}, magnitude of 1 electron a second`, unit: 'mag', ours: 2.5 * log10(electrons(gear, scaled(AB0, BANDS[b].jy / 3631))[0]!), theirs: 25.6, given: '2.54 m', assumed: 'middle hidden .45, mirror .87, corrector .85, filter .85, sensor .85', source: 'CASU WFC' });
  }
}
{ // Lick worked example: the noise sum alone, their own zero point
  const p = .37, sky = dex(-.4 * (20.88 - 25.03)) * p * p, star = dex(-.4 * (15 - 25.03)), n = gauss(2 / p), sn = (t: number) => star * t / Math.sqrt(star * t + n * (sky * t + 4.1 ** 2));
  let t = .1; while (sn(t) < 100) t += .001;
  rows.push({ check: 'Lick example, seconds for ratio 100 at V 15', unit: 's', ours: t, theirs: 1.1, given: 'zero point, sky, noise, pixel', assumed: 'seeing 2"', source: 'Lick Observatory notes' });
  rows.push({ check: 'Lick example, sky a pixel', unit: 'e/s', ours: sky, theirs: 6.26, given: 'the same', assumed: 'none', source: 'Lick Observatory notes' });
}
const colourMean = (g: Gear, sky: Spectrum) => electrons(g, sky).reduce((a, r, i) => a + r * shares(g)[i]!, 0) * pixelSr(g);
{ // SharpCap's sky calculator
  const optics = { apertureM: .1, focalM: .7, transmission: 1, blurUm: 0 }, sky = ofSurface(SUNLIGHT, 20.5);
  const colour: Gear = { name: '', longestS: 1, mount: { kind: 'tracked' }, optics, sensor: ccd({ pixelUm: 3.75, qe: bayer(.8, CLEAR_WINDOW) }, 1) }, mono: Gear = { ...colour, filter: { name: 'L', through: box(400, 700) }, sensor: ccd({ pixelUm: 3.75, qe: [silicon(.8)] }, 1) };
  rows.push({ check: 'SharpCap, sky a pixel, colour, f/7, Bortle 4.5', unit: 'e/s', ours: colourMean(colour, sky), theirs: .56, given: '3.75 um, 80 %', assumed: 'V 20.5, sunlike sky', source: 'SharpCap forum' });
  rows.push({ check: 'SharpCap, sky a pixel, mono, f/7, Bortle 5', unit: 'e/s', ours: colourMean(mono, ofSurface(SUNLIGHT, 20)), theirs: 1.9, given: 'as printed', assumed: 'V 20.0, 3.75 um, 80 %', source: 'SharpCap forum' });
}
{ // Clark, 7D Mark II with 300 mm f/2.8
  const g: Gear = { name: '', longestS: 1, mount: { kind: 'tracked' }, optics: { apertureM: .107, focalM: .3, transmission: .9, blurUm: 0 }, sensor: ccd({ pixelUm: 4.09, qe: bayer(.59, STOCK_WINDOW) }, 2) };
  rows.push({ check: 'Clark, sky a green pixel, 300 mm f/2.8', unit: 'e/s', ours: electrons(g, ofSurface(SUNLIGHT, 21.2))[1]! * pixelSr(g), theirs: 1.7, given: 'sky 21.2', assumed: '4.09 um, peak .59, lens .9', source: 'Clarkvision M8' });
}
{ // ZTF
  const air = transmission(depths({ heightM: 1712, haze: .06 }), 1.2);
  for (const [b, lo, hi, sky, m] of [['g', 410, 552, 21.8, 21.1], ['r', 560, 730, 20.9, 20.9]] as const) {
    const g: Gear = { name: 'ztf', longestS: 30, mount: { kind: 'tracked' }, optics: { apertureM: 1.22, focalM: 3.06, obstruction: .45, transmission: .7, blurUm: 0 }, filter: { name: b, through: box(lo, hi, .95) }, sensor: ccd({ pixelUm: 15, qe: [silicon(.9)] }, 10) };
    rows.push({ check: `ZTF ${b}, faintest at 5, 30 s, dark`, unit: 'mag', ours: faintest(5, v => starSignal(g, ab(v).map((x, i) => x * air[i]!), gauss(2.05 / 1.01), { sky: flatSky(sky) }, { seconds: 30, count: 1 }).ratio), theirs: m, given: '1.2 m, 1.01" pixel, 2.05" wide', assumed: `sky ${sky}, optics .7, read 10 e, air mass 1.2`, source: 'Bellm and others 2019' });
  }
}
{ // Evryscope
  const air = transmission(depths({ heightM: 2200, haze: .04 }), 1.3), g: Gear = { name: 'evry', longestS: 120, mount: { kind: 'tracked' }, optics: { apertureM: .061, focalM: .087, transmission: .75, blurUm: 5 }, filter: { name: 'g', through: box(400, 550, .95) }, sensor: ccd({ pixelUm: 5.5, qe: [silicon(.5)] }, 12) };
  const s = spreadOf({ gear: g, weight: answer(g)[0]!, seeing: 1, airMass: 1.3 });
  rows.push({ check: 'Evryscope g, faintest at 3, 120 s', unit: 'mag', ours: faintest(3, m => starSignal(g, ab(m).map((x, i) => x * air[i]!), s.noisePixels, { sky: flatSky(21.8) }, { seconds: 120, count: 1 }).ratio), theirs: 16, given: '61 mm, 13" pixel', assumed: `read 12 e, sensor .5, optics .75, star ${widthOf(s).toFixed(1)} pixels wide, sky 21.8`, source: 'Evryscope papers' });
}
{ // A forum picture: D3200, 50 mm at f/2.8, 30 s
  const air = transmission(depths({ heightM: 300, haze: .1 }), 1.3), g: Gear = { name: '', longestS: 30, mount: { kind: 'tracked' }, optics: { apertureM: .05 / 2.8, focalM: .05, transmission: .85, blurUm: 3 }, sensor: ccd({ pixelUm: 3.85, qe: bayer(.5, STOCK_WINDOW) }, 2.5) };
  for (const [name, seeing, trail] of [['driven', 3, 0], ['still camera', 3, 36]] as const) {
    const s = spreadOf({ gear: g, weight: answer(g)[1]!, seeing, airMass: 1.3, trail: [trail, 0], size: 128 });
    rows.push({ check: `50 mm f/2.8, 30 s, faintest "clearly visible" (ratio 7), ${name}`, unit: 'mag', ours: faintest(7, m => starSignal(g, ab(m).map((x, i) => x * air[i]!), s.noisePixels, { sky: ofSurface(SUNLIGHT, 20.5) }, { seconds: 30, count: 1 }).ratio), theirs: 11.4, given: 'lens, time', assumed: 'sky 20.5, ratio 7', source: 'Cloudy Nights 468531' });
  }
}
if (process.argv[1]?.includes('vite-node') || process.argv.some(a => a.endsWith('checks.ts'))) for (const r of rows) console.log([r.check, r.ours.toFixed(2), r.theirs, (r.ours - r.theirs).toFixed(2) + ' ' + r.unit, r.given, r.assumed, r.source].join(' | '));
void [spectrum, through, GEAR, patchSignal, pixelArcsec2, area];
