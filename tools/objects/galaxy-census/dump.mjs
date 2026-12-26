// A fair sample of space at one redshift, as columns of float32: node dump.mjs <z> <hosts> <file> [seed]
import './hooks.mjs';
import { writeFileSync } from 'node:fs';
const src = new URL('../../../src/', import.meta.url).href;
const { sampleSpace } = await import(src + 'universe/census/population.ts'), { colour, magnitude } = await import(src + 'universe/census/galaxy.ts');
const KINDS = ['spiral', 'barred spiral', 'lenticular', 'elliptical', 'irregular', 'clumpy', 'compact', 'merger', 'disc'];
const F = ['stars', 'sfr', 'offset', 'hi', 'h2', 'dust', 'oxygen', 'metals', 'age', 'lightAge', 'bulge', 'discScale', 'bulgeRadius', 'radius', 'spin', 'speed', 'dispersion', 'settled', 'clumpy', 'thickness', 'spheroidAxis',
  'arms', 'bar', 'ring', 'outerRing', 'blackHole', 'eddington', 'disturbed', 'major', 'av', 'halo', 'host'];
const [z, hosts, file, seed] = process.argv.slice(2), start = performance.now();
const all = sampleSpace(Number(z), Number(hosts), Number(seed ?? 11), Number(z) > 5 ? 9 : 9.8), ms = performance.now() - start;
const row = ({ galaxy: g, weight }) => [weight, ...F.map(k => g[k]), +g.satellite, KINDS.indexOf(g.kind), colour(g, 'g', 'r'), colour(g, 'g', 'r', true), colour(g, 'u', 'r'), colour(g, 'nuv', 'r'), magnitude(g, 'r'), magnitude(g, 'fuv'), magnitude(g, 'fuv', true), g.last ? g.t - g.last.t : 99, g.last?.ratio ?? 0];
const out = new Float32Array(all.flatMap(row));
writeFileSync(file, out);
console.log(JSON.stringify({ z: Number(z), n: all.length, us: +(1e3 * ms / all.length).toFixed(0), columns: ['weight', ...F, 'satellite', 'kind', 'gr', 'grBare', 'ur', 'nuvr', 'mr', 'muv', 'muvBare', 'sinceMerger', 'mergerRatio'] }));
