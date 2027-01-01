import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';

const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter(path => /\.(ts|rs|wgsl)$/.test(path) && !/\.(gen|twin)\.|^generated\//.test(path))
  .map(path => ({ path, text: readFileSync('src/' + path, 'utf8').replace(/\/\/.*|\/\*[\s\S]*?\*\//g, '') }));

function unique(home: string, pattern: RegExp, planted: string, languages = /\.(ts|rs|wgsl)$/) {
  it('uses ' + home + ' for ' + planted, () => {
    const repeats = (text: string) => pattern.test(text.replaceAll('_', ''));
    expect(repeats(planted)).toBe(true);
    const copies = sources.filter(s => languages.test(s.path) && s.path !== home && repeats(s.text));
    expect(copies.map(s => s.path), 'Import the law from ' + home).toEqual([]);
  });
}

unique('core/physics/constants.ts',
  /\b(?:6\.674\d*e-(?:8|11)|5\.670\d*e-(?:5|8)|8\.314\d*|1\.380\d*e-(?:16|23)|6\.626\d*e-(?:27|34)|1\.49[56]\d*e11|149597870700|1\.98[89]\d*e3[03]|3\.085\d*e(?:16|18|19|21|24)|1\.6(?:605|726)\d*e-2[47]|299792458|2\.99[78]\d*e(?:8|10|14)|3\.828e(?:26|33)|6\.957e8)\b/i,
  'const sigma = 5.670_374e-8;', /\.(ts|rs)$/);

unique('core/physics/matter/dense-co2.ts', /0\.45724\b/, 'A0 = 0.45724 * (R * TC) ** 2 / PC');

unique('core/physics/matter/circulation.ts', /30\s*\*[^;\n]{1,70}-0\.4\b/, '30 * pow(spin, -0.4)');
import { earthSpinRadS, hadleyEdgeRad } from '../../../../src/core/physics/matter/circulation';
it('places the terrestrial edge at 30 degrees and narrows the cell at high spin', () => {
  expect(hadleyEdgeRad(earthSpinRadS)).toBeCloseTo(Math.PI / 6, 12);
  expect(hadleyEdgeRad(-20 * earthSpinRadS) * 180 / Math.PI).toBeCloseTo(9.0512645, 6);
  expect(hadleyEdgeRad(0) * 180 / Math.PI).toBeCloseTo(85, 10);
});

unique('universe/ages/stellar-track.ts', /\b(?:0\.035|35)\s*\*[^;\n]*-(?:1\.6|1\.75)\)/, '35 * pow(mass, -1.6)');
import { stellarDates } from '../../../../src/universe/ages/stellar-track';
import { starTrackAtAge } from '../../../../src/universe/births/disc';
it('ends disc contraction at the stellar clock date for the same metallicity', () => {
  for (const mass of [0.15, 1, 10, 30]) {
    const date = stellarDates(mass, -1).mainSequenceGyr * 1000;
    expect(starTrackAtAge(mass, date, -1)).toEqual(starTrackAtAge(mass, 1000, -1));
  }
});

unique('core/physics/orbits/tides.ts', /10\.5\s*\*\s*(?:0?\.015\b|gravityM3KgS2|G\s*\*)/, '10.5 * .015 * G * M * M');

unique('core/physics/light/cie.ts', /599\.8\s*,\s*(?:37\.9|0?\.0264)|3\.2406\b/, 'g(599.8, .0264, .0323)');
import { observer, xyzToRgb } from '../../../../src/core/physics/light/cie';
it('approximates the CIE 1931 photopic maximum and maps D65 to neutral white', () => {
  expect(observer(555)[1]).toBeCloseTo(1, 2);
  for (const c of xyzToRgb([0.95047, 1, 1.08883])) expect(c).toBeCloseTo(1, 3);
});

it('samples the shared observer on the Rust water and disc grids', () => {
  const lookup = readFileSync('src/core/physics/light/cie.gen.rs', 'utf8');
  const row = (values: number[]) => '[' + values.map(v => v.toExponential()).join(', ') + ']';
  for (let nm = 380; nm <= 740; nm += 10) {
    const xyz = observer(nm);
    expect(lookup, 'Run tools/build/cie.mjs').toContain(row(xyz));
    if (nm >= 400 && nm <= 700) expect(lookup).toContain(row(xyzToRgb(xyz)));
  }
});

unique('core/physics/light/planck.ts', /\b(?:14387(?:\.\d+|7\d+)|1\.438[78]\d*e(?:7|-2)|0\.014387\d+|1\.19104\d*e(?:8|-16)|1\.4745e-47|4\.7992\d*e-11)\b/, '14387.77 / (um * T)', /\.(ts|rs)$/);
import { brightnessTemperatureK, planckHz, planckUm, radiance } from '../../../../src/core/physics/light/planck';
it('keeps radiance consistent across wavelength, frequency and redshift', () => {
  expect(planckUm(10, 300)).toBeCloseTo(9.92403333, 7);
  expect(brightnessTemperatureK(10, planckUm(10, 300))).toBeCloseTo(300, 10);
  expect(planckHz(299792458e5, 300) * 299792458e4).toBeCloseTo(planckUm(10, 300), 10);
  expect(radiance(600, 10, 1)).toBe(radiance(300, 10));
});

unique('core/physics/matter/vapour.ts', /54\.842763|17\.(?:62|27)\s*\*[^;\n]{1,60}(?:243\.12|237\.3|tDen)/, '17.62 * c / (243.12 + c)');
import { waterPressurePa, waterTemperatureK, pressureSlopePaK } from '../../../../src/core/physics/matter/vapour';
it('agrees with IAPWS saturation pressures, distinguishes frost and closes the dew point loop', () => {
  expect(waterPressurePa(300)).toBeCloseTo(3536.7, 0);
  expect(waterPressurePa(330)).toBeCloseTo(17213, -1);
  expect(waterPressurePa(250, true)).toBeCloseTo(76.02, 1);
  expect(waterPressurePa(250)).toBeCloseTo(95.3, 1);
  expect(pressureSlopePaK(300)).toBeCloseTo(208, 0);
  for (const t of [220, 250, 273.16, 300, 330, 400]) expect(waterTemperatureK(waterPressurePa(t))).toBeCloseTo(t, 7);
});

unique('core/physics/matter/solvents.ts', /1\s*\/\s*373\.1[25]|boil:\s*373\b/, '1 / 373.15 - k * log(p)');
import { solvents, boilingK, liquidSpanK } from '../../../../src/core/physics/matter/solvents';
it('distinguishes one atmosphere from one bar and rejects liquid below triple pressure', () => {
  expect(boilingK(solvents.water, 101325)).toBeCloseTo(373.124, 3);
  expect(boilingK(solvents.water, 1e5)).toBeCloseTo(372.756, 3);
  expect(boilingK(solvents.methane, 101325)).toBeCloseTo(111.7, 6);
  expect(liquidSpanK(solvents.water, 0.005)).toBeNull();
});

unique('core/physics/matter/gas-scale.ts', /343\s*\*\s*Math.sqrt|Math.sqrt\((gamma|heatRatio)\s*\*\s*(rDry|R|pressurePerDensity)/, '343 * Math.sqrt(T / 293)');
import { gasSoundMS, pressurePerDensityM2S2 } from '../../../../src/core/physics/matter/gas-scale';
it('reproduces ISO 2533 sea level sound speed and resolves different gases', () => {
  expect(gasSoundMS(1.4, 101325 / 1.225)).toBeCloseTo(340.294, 3);
  expect(gasSoundMS(1.29, pressurePerDensityM2S2(210, .044))).toBeCloseTo(226.25, 1);
  expect(gasSoundMS(1.4, pressurePerDensityM2S2(94, .028))).toBeCloseTo(197.68, 1);
  expect(gasSoundMS(1.4, pressurePerDensityM2S2(300, .002))).toBeCloseTo(1321.4, 1);
});

unique('core/physics/matter/gas-scale.ts', /(?:scaleHeightM|scaleHeight|gasScaleM)\s*=[^;\n]*(?:gasConstantJMolK|\bR\s*\*)|BOLTZMANNJK \* Math.max\(60, body.warmth/, 'scaleHeightM = R * temperatureK / (M * g)');
import { gasScaleM } from '../../../../src/core/physics/matter/gas-scale';
it('matches ISO 2533 sea level pressure divided by specific weight', () => {
  expect(gasScaleM({ temperatureK: 288.15, molarKg: .02896442 }, 9.80665)).toBeCloseTo(8434.5, 0);
});

unique('core/physics/dynamics/buoyancy.ts', /\b3\s*\*\s*(?:skin(?:KgM2)?|floatSkinKgM2)\b/, '3 * skin / lighter');
import { buoyantRadiusM, payloadKg } from '../../../../src/core/physics/dynamics/buoyancy';
it('balances Archimedean lift against shell mass and cargo', () => {
  expect(buoyantRadiusM(.1, 0)).toBe(Infinity);
  expect(buoyantRadiusM(.1, .3)).toBeCloseTo(1, 12);
  expect(payloadKg(buoyantRadiusM(.1, .3, 1), .1, .3)).toBeCloseTo(1.6 * Math.PI, 12);
});

unique('makers/land/climate/zones.ts', /\b(?:58\.93|0\.05893)\s*\*/, '58.93 * used(kelvin)');
import { drynessIndex } from '../../../../src/makers/land/climate/zones';
it('gives Holdridge PET/P = 1 at 20 °C with 1178.6 mm of rain', () => {
  expect(drynessIndex(0, 1.1786, 293.15)).toBeCloseTo(1, 12);
});

unique('core/physics/dynamics/nfw.ts', /log1p\(x\)\s*-\s*x\s*\/\s*\(1\s*\+\s*x\)/, 'Math.log1p(x)-x/(1+x)');
import { nfwIntegral } from '../../../../src/core/physics/dynamics/nfw';
it('integrates the NFW profile even inside the cusp', () => {
  expect(nfwIntegral(1)).toBeCloseTo(Math.LN2 - .5, 14);
  expect(nfwIntegral(1e-20) / 1e-40).toBeCloseTo(.5, 14);
  expect(nfwIntegral(.00999)).toBeCloseTo(.00004924277259809, 15);
});

unique('core/physics/light/stellar.ts', /whole\((?:\w+\.)?\w+ \/ SUNK, 4\)|SUNK \* (?:det\.)?pow\(light \//, 'det.whole(ms.temperature / SUN_K, 4)');
import { luminosityW, luminositySunsFromRT, radiusSunsFromLT, temperatureKFromLR } from '../../../../src/core/physics/light/stellar';
it('matches IAU B3 to its quoted precision and inverts stellar ratios', () => {
  expect(luminosityW(6.957e8, 5772) / 1e26).toBeCloseTo(3.828, 3);
  for (const radius of [.01, 1, 30]) {
    const luminosity = luminositySunsFromRT(radius, 4000);
    expect(temperatureKFromLR(luminosity, radius)).toBeCloseTo(4000, 9);
    expect(radiusSunsFromLT(luminosity, 4000)).toBeCloseTo(radius, 12);
  }
});

unique('core/physics/orbits/roche.ts', /2\.45?6?\s*\*\s*\w+\.radius\s*\*\s*(?:det\.)?(?:pow|cbrt)|\b2\.456\s*\*|\bcbrt\(\w+(?:\.mass)?\s*\/\s*\(3\s*\*/, '2.456 * planet.radius * det.pow(rho, 1 / 3)');
unique('core/physics/orbits/tides.ts', /1\.5\s*\*\s*\(\w+(?:\.mass)?\s*\/[^;]*?\*\*\s*3/, '1.5 * (m / M) * (R / d) ** 3 * R');
import { hillFraction, rocheLimitM } from '../../../../src/core/physics/orbits/roche';
import { equilibriumRangeM } from '../../../../src/core/physics/orbits/tides';
it('keeps the Hill sphere, fluid and rigid limits and lunar tidal range distinct', () => {
  expect(149.598e6 * hillFraction(5.972e24 / 1.9884e30, .0167) / 1e6).toBeCloseTo(1.472, 3);
  expect(rocheLimitM(1, 1, 'fluid')).toBe(2.456);
  expect(rocheLimitM(1, 1, 'rigid')).toBeCloseTo(1.25992105, 8);
  expect(equilibriumRangeM(7.342e22, 5.972e24, 6.371e6, 384.4e6)).toBeCloseTo(.535, 3);
});

import { evaluateDoublePlanet } from '../../../../src/universe/births/doubles';
it('checks both fluid limits and minimum body separation for a double planet', () => {
  const pair = evaluateDoublePlanet({
    primaryMassKg: 5.972e24, primaryRadiusM: 6.371e6, secondaryMassKg: 5.972e24, secondaryRadiusM: 6.371e6,
    separationM: 1e8, hostStarMassKg: 1.9884e30, hostLuminosityWatts: 3.828e26, heliocentricOrbitM: 1.496e11,
  });
  expect(pair.rocheLimitM).toBeCloseTo(2.2 * 2 * 6.371e6, 6);
});

unique('core/math/integration/erf.wgsl', /\.3275911|tanh\(1\.2025|(?:fn|function) erfc?\(/, 'Math.tanh(1.2025*X)');
import { erf, erfc, normalCdf } from '../../../../src/core/math/integration/erf';
it('matches Abramowitz and Stegun table 7.1 and retains the positive Gaussian tail', () => {
  expect(erf(0)).toBe(0);
  expect(erf(-1)).toBeCloseTo(-.8427007929497149, 14);
  expect(erf(.5)).toBeCloseTo(.5204998778130465, 14);
  expect(erfc(5) * 1e12).toBeCloseTo(1.537459794428035, 13);
  expect(erfc(10) * 1e45).toBeCloseTo(2.088487583762545, 13);
  expect(normalCdf(-9) * 1e19).toBeCloseTo(1.12858840595384, 12);
});

unique('core/physics/light/fresnel.wgsl', /n \* n - 1(?:\.0)? \+ c \* c|relativeIndex \* relativeIndex - 1/, 'let g = sqrt(n * n - 1.0 + c * c);');
unique('core/physics/light/front.wgsl', /\(\((n|nRadio|nEff|sub\.index|root) - 1\) \/ \(\1 \+ 1\)\) \*\* 2/, '((n - 1) / (n + 1)) ** 2');
import { fresnel } from '../../../../src/core/physics/light/fresnel.twin';
import { normalShare, absorbingShare } from '../../../../src/core/physics/light/front.twin';
it('returns total internal reflection, matched media and the 4% glass front', () => {
  expect(fresnel(.5, .75)).toBe(1);
  expect(fresnel(0, 1)).toBe(0);
  expect(fresnel(1, 1.5)).toBeCloseTo(.04, 14);
  expect(fresnel(1, .75)).toBeCloseTo(normalShare(.75), 14);
  expect(absorbingShare(1.5, 0)).toBeCloseTo(.04, 14);
});

unique('core/physics/matter/hapke.wgsl', /1\.259 \* a \+ 0\.396|1(?:\.0)? - 2(?:\.0)? \* b \* cg \+ b2/, '1.259 * a + 0.396 * a * a');
import { hapke, hapkeW, isotropicShare } from '../../../../src/core/physics/matter/hapke.twin';
it('inverts the reference grain geometry and recovers isotropic single scattering', () => {
  for (const albedo of [.01, .12, .4]) {
    expect(hapke(hapkeW(albedo), .866, 1, .5236, 1.6, .06, .24, .45) / .866).toBeCloseTo(albedo, 6);
  }
  expect(isotropicShare(0)).toBe(0);
  expect(isotropicShare(.5)).toBeCloseTo(.1, 1);
});

unique('core/physics/matter/substances/grain.ts', /1 - (?:innerReflect \* transmit|si \* theta)/, '1 - si * theta');

unique('core/physics/light/panels.ts', /shade\s*\/[^;\n]*0\.85|0\.85 : 1\) \* 0\.88|RADIATOREMISSIVITY \* STEFANBOLTZMANN \* \(/, 'power * (1 + shade / (1 - shade) / 0.85)');
import { collectorAreaM2, faceFluxWm2 } from '../../../../src/core/physics/light/panels';
import { solvePowerSupply } from '../../../../src/makers/built/space-works/design/laws';
it('charges storage losses only on energy delivered during eclipse', () => {
  for (const shade of [0, .001, .3, .5]) {
    const budget = solvePowerSupply(1000, 1361, shade, .3);
    const area = collectorAreaM2(1000, 1361, shade, .3);
    expect(budget.collectorAreaM2).toBe(area);
    expect((area * 1361 * .3 * .88 - 1000) * (1 - shade) * .85).toBeCloseTo(1000 * shade, 10);
  }
  expect(solvePowerSupply(1000, 1361, 1, .3).useNuclearReactor).toBe(true);
  expect(faceFluxWm2(300, 0)).toBeCloseTo(413.3703, 3);
});

unique('core/physics/dynamics/shell.ts', /(?:material\.|(?:StressPa|stressPa)\s*=\s*)densityKgM3 \* (?:targetGravityMs2|gravityMS2) \* radiusM|lengthM \* lengthM\) \/ \(12 \* radiusM/, 'material.densityKgM3 * targetGravityMs2 * radiusM');
import { hoopForceNPerM, inertiaRatio, openLengthM, ringStressPa } from '../../../../src/core/physics/dynamics/shell';
it('matches thin shell hoop tension and principal moments for open and capped drums', () => {
  expect(hoopForceNPerM(100000, 2, 2)).toBe(100000);
  expect(ringStressPa(7850, 9.80665, 5e6) / 1e11).toBeCloseTo(3.85, 2);
  expect(inertiaRatio(100, openLengthM(100, 1.08), 0)).toBeCloseTo(1.08, 14);
  expect(inertiaRatio(1, 1, 1)).toBeCloseTo(18 / 13, 14);
});

unique('core/physics/matter/vapour.ts', /1\.0 \/ 111\.7|1 \/ world\.vapour\.triplePointK|1\.0 \/ w\.vap\.t0/, '1.0 / 111.7 - (p / 101325.0).ln()');
import { METHANE_VAPOUR, AMMONIA_VAPOUR, saturationTemperatureK, saturationVapourPressurePa } from '../../../../src/core/physics/matter/vapour';
it('puts the weather and solvent curves through both NIST reference pressures', () => {
  for (const gas of [METHANE_VAPOUR, AMMONIA_VAPOUR]) {
    expect(saturationVapourPressurePa(gas, gas.normalBoilingK)).toBeCloseTo(101325, 7);
    expect(saturationTemperatureK(gas, gas.triplePressurePa)).toBeCloseTo(gas.triplePointK, 9);
    expect(boilingK(solvents[gas.name as 'methane' | 'ammonia'], 200000)).toBeCloseTo(saturationTemperatureK(gas, 200000), 9);
  }
});

unique('core/physics/matter/vapour.ts', /r\.e0 \* exp\(r\.lat|1\.0 \/ self\.vap\.t0/, 'r.e0 * exp(r.lat / r.rv * x)');

unique('core/physics/matter/vapour.ts', /vapourPa \* LATENTVAPOURJKG \//, 'vapourPa * LATENT_VAPOUR_JKG / (R * kelvin * kelvin)');
import { moistCapacityRatio, vapourSlopeK } from '../../../../src/core/physics/matter/vapour';
it('uses the measured saturation slope for moist transport and ships the same vapour records to Rust', () => {
  const mix = (t: number) => .622 * waterPressurePa(t) / (101325 - waterPressurePa(t));
  const slope = (mix(300.01) - mix(299.99)) / .02;
  expect(moistCapacityRatio(300, 101325, 1005, .8)).toBeCloseTo(1 + 2.501e6 * .8 / 1005 * slope, 6);
  const rust = readFileSync('src/core/physics/matter/vapour.gen.rs', 'utf8');
  expect(rust).toContain('pub fn ammonia_water(');
  for (const gas of [METHANE_VAPOUR, AMMONIA_VAPOUR]) expect(rust).toContain('slope: ' + vapourSlopeK(gas).toExponential());
});

unique('core/physics/light/stellar.ts', /4 \* Math\.PI \* (?:r\.starRadiusM|meanRadiusM|horizonM|radiusM|cell\.radiusM)[^;\n]{0,40}\* (?:STEFAN|stefanWm2K4)|starLuminosityW \/ \(4 \* Math\.PI/, '4 * Math.PI * meanRadiusM * meanRadiusM * STEFAN');
import { irradianceWm2, radiusMFromPower, temperatureKFromPower } from '../../../../src/core/physics/light/stellar';
it('recovers IAU solar irradiance at one AU and inverts SI luminosities', () => {
  expect(irradianceWm2(3.828e26, 149597870700)).toBeCloseTo(1361, 0);
  const power = luminosityW(6.957e8, 5772);
  expect(temperatureKFromPower(power, 6.957e8)).toBeCloseTo(5772, 9);
  expect(radiusMFromPower(power, 5772)).toBeCloseTo(6.957e8, 5);
});

unique('core/physics/light/fresnel.wgsl', /let s2 = \(1\.0 - c \* c\) \/ \(n \* n\); if \(s2 >= 1\.0\)/, 'let s2 = (1.0 - c * c) / (n * n); if (s2 >= 1.0)');

unique('core/physics/light/planck.ts', /\b14388(?:\.0)? \/|0\.014387\w* \/|1\.191e8 \/ u/, '14388 / (u * T)');
import { skyWeight } from '../../../../src/makers/land/terrain/starlight';
import { solarTemperatureK } from '../../../../src/core/physics/constants';
import { radiationUmK } from '../../../../src/core/physics/light/planck';
it('keeps the original Wien sky weights and generates the shader coefficient from SI', () => {
  for (const um of [.4, .55, .7]) {
    const contrast = 1 / 3300 - 1 / 5772;
    expect(skyWeight(um, 3300)).toBe(Math.exp(14388 / .55 * contrast) * Math.exp(-14388 / um * contrast));
  }
  const shader = readFileSync('src/core/physics/light/planck.gen.wgsl', 'utf8');
  expect(shader).toContain('RADIATION_UM_K = ' + radiationUmK + ';');
  expect(shader, 'Run tools/build/constants.mjs').toContain('SOLAR_TEMPERATURE_K = ' + solarTemperatureK + '.0;');
});

import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { composeCode } from '../../../../src/engine/render/picture/shader-code';
import { birthPart } from '../../../../src/kinds/cosmos/birth-disc/volume/part';
it('gives the disc each shared law once and evaluates the shader radiation ratio', () => {
  const code = composeCode([birthPart], 'body');
  for (const name of ['phase_hg', 'erfc', 'radiation_ratio']) expect(code.split('fn ' + name + '(')).toHaveLength(2);
  const out = new Float32Array(4);
  const [planck, ratio] = ['planck.gen.wgsl', 'emission/ratio.wgsl'].map(name => readFileSync('src/core/physics/light/' + name, 'utf8'));
  const shader = planck! + ratio! + `
@group(0) @binding(0) var<storage, read_write> result: array<vec4f>;
@compute @workgroup_size(1) fn main() {
  let x = RADIATION_UM_K / vec3f(0.61, 0.55, 0.465);
  result[0] = vec4f(radiation_ratio(x / SOLAR_TEMPERATURE_K, x / 3500.0), 0.0);
}`;
  new WgslExec(new WgslParser().parse(shader)).dispatchWorkgroups('main', [1, 1, 1], { 0: { 0: out } });
  for (const [i, um] of [.61, .55, .465].entries()) expect(out[i]).toBeCloseTo(planckUm(um, 3500) / planckUm(um, 5772), 6);
});

unique('makers/shared/kardashev.ts', /(?:log10|naturalLog|log)\([^;\n]* - 6\) \/ 10/, '(Math.log10(powerW) - 6) / 10');
import { kardashev, powerAtKardashevW } from '../../../../src/makers/shared/kardashev';
import { wattsToKardashev } from '../../../../src/makers/built/space-works/units';
it('anchors Sagan type I at 10¹⁶ W and preserves the scale below one megawatt', () => {
  expect(kardashev(1e16)).toBeCloseTo(1, 14);
  expect(wattsToKardashev(1)).toBe(-.6);
  expect(powerAtKardashevW(2) / 1e26).toBeCloseTo(1, 14);
});

unique('core/physics/light/planck.ts', /PLANCKJS \/ BOLTZMANNJK \* nu|nu\.powi\(3\) \/ x\.expm1\(\)/, 'nu.powi(3) / x.exp_m1()');
import { planckPerM, perMetreAtUm, planckCgs, planckKelvinS } from '../../../../src/core/physics/light/planck';
it('keeps the Rust material input in micrometres and output per metre', () => {
  expect(perMetreAtUm(10, 300)).toBeCloseTo(9.92403333e6, 1);
  expect(perMetreAtUm(10, 300)).toBe(planckPerM(10e-6, 300));
  expect(planckCgs(3e13, 300)).toBe(1e3 * planckHz(3e13, 300));
  const generated = readFileSync('src/core/physics/light/planck.gen.rs', 'utf8');
  expect(generated, 'Run tools/build/constants.mjs').toContain('const planckKelvinS: f64 = ' + planckKelvinS.toExponential());
  for (const law of ['planckUm', 'planckHz', 'planckWeight', 'perMetreAtUm', 'planckCgs']) {
    expect(generated).toContain('pub fn ' + law + '(');
  }
});

unique('core/physics/light/colour/luminance.ts', /556(?:\.0)?\) \/ 42\b/, 'photopic = exp(-0.5 * pow((nm - 556) / 42, 2))');
import { blackbodyLuminanceCdM2 } from '../../../../src/makers/land/waters/light/optics';
import { luminance, photopicBands } from '../../../../src/core/physics/light/colour/luminance';
it('uses the same photopic response for water and lamps at the platinum freezing point', () => {
  expect(blackbodyLuminanceCdM2(2042)).toBe(luminance(2042));
  expect(luminance(2042) / 6e5).toBeCloseTo(1, 3);
  const rust = readFileSync('src/core/physics/light/cie.gen.rs', 'utf8');
  for (const band of photopicBands) {
    expect(rust, 'Run tools/build/cie.mjs').toContain('[' + band.um.toExponential() + ', ' + band.weight.toExponential() + ']');
  }
});

unique('core/physics/matter/solvents.ts', /boilingAt1AtmK: 2950|kind === 'lava'\) return record\.boilingAt1AtmK/, 'boilingAt1AtmK: 2950.0');
import { all } from '../../../../src/guide/atlas/record';
import { faults } from '../../../../src/guide/atlas/check';
import { meltVapourPa } from '../../../../src/core/physics/matter/solvents';
import { boilingWarmthK, LIQUID_RECORDS } from '../../../../src/makers/land/waters/liquids';
it('distinguishes evaporating native melt from water exposed to vacuum', () => {
  const world = all().find(w => w.id === 'tress')!;
  const hasFault = (T: number, what: string) =>
    faults({ ...world, T, liquid: { cover: .4, what } }).some(f => f.rule === 'liquid');
  expect(hasFault(world.T, 'rock')).toBe(false);
  expect(hasFault(50, 'rock')).toBe(true);
  expect(hasFault(50, 'water')).toBe(true);
  expect(hasFault(6500, 'rock')).toBe(true);
  const pressurePa = meltVapourPa(solvents.rock, world.T + 273.15);
  expect(boilingWarmthK(LIQUID_RECORDS.lava, pressurePa)).toBeCloseTo(world.T + 273.15, 8);
  expect(liquidSpanK(solvents.rock, 0)).toBeNull();
});

unique('core/physics/light/stellar.ts', /Math\.pow\([^;\n]{0,70} \/ \([^;\n]{0,40}STEFAN|SOLARLUMINOSITYW \/ \(4 \* Math\.PI \* 1\.5e11/, 'Math.pow(takenW / (2 * STEFAN_BOLTZMANN * areaM2), 0.25)');
import { temperatureKFromFlux, exitanceWm2 } from '../../../../src/core/physics/light/stellar';
it('recovers a grey radiator temperature from the power per emitting face', () => {
  expect(temperatureKFromFlux(faceFluxWm2(300, 0), .9)).toBeCloseTo(300, 12);
  expect(exitanceWm2(300, .9)).toBeCloseTo(faceFluxWm2(300, 0), 12);
  expect(temperatureKFromFlux(0)).toBe(0);
});

unique('core/physics/light/stellar.ts', /\b(?:STEFAN|stefanWm2K4) \* [\w.]+ \*\* 4\b/, 'STEFAN * sun.temperature ** 4 * (sun.radius / awayM) ** 2');
import { starIrradianceWm2 } from '../../../../src/core/physics/light/stellar';
it('dilutes surface exitance to the solar constant at one AU', () => {
  const sun = (distanceM: number) => starIrradianceWm2(6.957e8, 5772, distanceM);
  expect(sun(149597870700)).toBeCloseTo(1361, 0);
  expect(sun(6.957e8)).toBeCloseTo(exitanceWm2(5772), 7);
  expect(sun(2e11)).toBe(sun(1e11) / 4);
});

unique('core/physics/matter/sublimation.ts', /6141\.667|Math\.sqrt\(\w+ \/ \(2 \* Math\.PI \* BOLTZMANN \* T/, '3.56e12 * Math.exp(-6141.667 / T)');
import { carbonMonoxideIce, sublimation, waterIce } from '../../../../src/core/physics/matter/sublimation';
it('closes the sublimation energy budget for water and carbon monoxide', () => {
  expect(waterIce.pressurePa(200)).toBeCloseTo(.16269, 5);
  for (const ice of [waterIce, carbonMonoxideIce]) {
    for (const flux of [13.0656, 1306.56, 5226.24]) {
      const flow = sublimation(ice, flux, .95);
      expect(flow.kgM2S * ice.latentJKg + exitanceWm2(flow.temperatureK, .95)).toBeCloseTo(flux, 9);
    }
  }
});
