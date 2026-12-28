#!/usr/bin/env node
// Bake compact native-resolution filter curves for emission lines.
//
//   node tools/build/instruments/filter-curves.mjs
//
// A line is a delta in wavelength, so its weight in a filter is the
// throughput at the observed line wavelength, not a 256-bin average.
// Reads the SVO curves already in data/instruments/filters and writes
// src/core/physics/light/filters/filter-curves.json: per registered band, the
// curve where T > 1e-4 of peak, resampled to at most 128 points (linear
// interpolation preserves the shape of every narrowband curve to < 0.3 %),
// plus the band normalisations from the full-resolution curve.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const registry = JSON.parse(fs.readFileSync(path.join(PKG, 'data/instruments/registry.json'), 'utf8'));
const MAX_POINTS = 128;

const out = {};
for (const f of registry.filters) {
  const rows = fs.readFileSync(path.join(PKG, 'data/instruments', f.csv), 'utf8').trim().split('\n').slice(1)
    .map((line) => line.split(',').map(Number)).filter(([l, t]) => Number.isFinite(l) && Number.isFinite(t));
  const um = rows.map(([l]) => l * 1e-4);
  const t = rows.map(([, v]) => Math.max(v, 0));
  // Trapezoid normalisations: photon counters weight f_nu by T d ln(lambda),
  // energy detectors by T d nu (proportional to T d lambda / lambda^2).
  let lnNorm = 0, nuNorm = 0;
  for (let i = 1; i < um.length; i++) {
    const d = um[i] - um[i - 1];
    lnNorm += 0.5 * d * (t[i] / um[i] + t[i - 1] / um[i - 1]);
    nuNorm += 0.5 * d * (t[i] / um[i] ** 2 + t[i - 1] / um[i - 1] ** 2);
  }
  const peak = Math.max(...t);
  let lo = t.findIndex((v) => v > 1e-4 * peak);
  let hi = t.length - 1 - [...t].reverse().findIndex((v) => v > 1e-4 * peak);
  lo = Math.max(lo - 1, 0);
  hi = Math.min(hi + 1, t.length - 1);
  const n = Math.min(MAX_POINTS, hi - lo + 1);
  const curveUm = [], curveT = [];
  for (let k = 0; k < n; k++) {
    const x = um[lo] + (um[hi] - um[lo]) * k / Math.max(n - 1, 1);
    let j = lo + 1;
    while (j < hi && um[j] < x) j++;
    const u = (x - um[j - 1]) / Math.max(um[j] - um[j - 1], 1e-12);
    curveUm.push(+x.toPrecision(7));
    curveT.push(+((1 - u) * t[j - 1] + u * t[j]).toPrecision(5));
  }
  out[f.id] = {
    svo: f.svo_id,
    response: f.svo_detector_type === 'energy_counter' ? 'energy' : 'photon',
    lnNorm: +lnNorm.toPrecision(7),
    nuNorm: +nuNorm.toPrecision(7),
    um: curveUm,
    t: curveT,
  };
}
const dest = path.join(PKG, 'src/core/physics/light/filters/filter-curves.json');
fs.writeFileSync(dest, JSON.stringify({
  provenance: 'tools/build/instruments/filter-curves.mjs from data/instruments/filters (SVO Filter Profile Service curves, see data/instruments/registry.json svo_citation).',
  bands: out,
}));
console.log(`${Object.keys(out).length} curves -> ${path.relative(PKG, dest)} (${(fs.statSync(dest).size / 1024).toFixed(0)} KiB)`);
