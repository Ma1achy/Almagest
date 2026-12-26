// Galaxies in bulk for other languages: numbers in on stdin, numbers out on stdout (little-endian float64).
// In: [rows, columns = 7 + 2 k, k] then per row [name hi, name lo, halo mass, z of that mass, time Gyr, growth speed (0: its own),
//     infall time (NaN: none), k times Gyr, k log10 masses]. Out: FIELDS per row, then the past when --past is given.
import './hooks.mjs';
import { readFileSync, writeSync } from 'node:fs';
const src = new URL('../../../src/', import.meta.url).href;
const { galaxy, haloPath, growthSpeed, tablePath, newPast, STEPS, TIMES } = await import(src + 'universe/census/galaxy.ts');
const { BAND_NAMES } = await import(src + 'universe/census/starlight.ts');
const KINDS = ['spiral', 'barred spiral', 'lenticular', 'elliptical', 'irregular', 'clumpy', 'compact', 'merger', 'disc'];
const plain = ['z', 't', 'halo', 'growth', 'infall', 'stars', 'sfr', 'smoothSfr', 'quietSince', 'offset', 'hi', 'h2', 'dust', 'oxygen', 'metals', 'gradient', 'age', 'lightAge',
  'bulge', 'discScale', 'bulgeRadius', 'radius', 'gasScale', 'spin', 'speed', 'dispersion', 'settled', 'clumpy', 'thickness', 'spheroidAxis', 'arms', 'pitch', 'armStrength', 'flocculence',
  'bar', 'barLength', 'ring', 'outerRing', 'blackHole', 'eddington', 'activeErg', 'disturbed', 'major', 'av', 'birthAv'];
const past = process.argv.includes('--past');
if (process.argv.includes('--fields')) {
  console.log(JSON.stringify({ fields: [...plain, 'kind', 'lastT', 'lastRatio', 'nextT', 'nextRatio', ...BAND_NAMES.map(b => 'light_' + b), ...BAND_NAMES.map(b => 'seen_' + b)],
    kinds: KINDS, steps: STEPS, times: Array.from(TIMES), past: ['rate', 'disc', 'oxygen', 'centre', 'brought'] }));
  process.exit(0);
}
const raw = readFileSync(0), a = new Float64Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength));
const [rows, cols, k] = a, width = plain.length + 5 + 2 * BAND_NAMES.length, deep = past ? 5 * STEPS : 0;
const out = new Float64Array(rows * (width + deep));
for (let i = 0; i < rows; i++) {
  const o = 3 + i * cols, [hi, lo, m, z, t, speed, infall] = a.subarray(o, o + 7), name = { hi, lo };
  const path = k > 0 ? tablePath(a.subarray(o + 7, o + 7 + k), a.subarray(o + 7 + k, o + 7 + 2 * k)) : haloPath(m, z, speed || growthSpeed(name));
  const p = past ? newPast() : undefined, g = galaxy({ name, path, t, past: p, ...(Number.isNaN(infall) ? {} : { infall }) });
  const row = [...plain.map(f => g[f]), KINDS.indexOf(g.kind), g.last?.t ?? NaN, g.last?.ratio ?? 0, g.next?.t ?? NaN, g.next?.ratio ?? 0, ...BAND_NAMES.map(b => g.light[b]), ...BAND_NAMES.map(b => g.seen[b])];
  if (p) row.push(...p.rate, ...p.disc, ...p.oxygen, ...p.centre, ...p.brought);
  out.set(row, i * (width + deep));
}
const bytes = Buffer.from(out.buffer);
for (let at = 0; at < bytes.length;) { try { at += writeSync(1, bytes, at); } catch (e) { if (e.code !== 'EAGAIN') throw e; } }
