import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { usage } from '../../../src/ui/verbs.mjs';
import { writePng } from '../png.mjs';
import { bundle } from '../twin/bundle.mjs';
import { AT, composeWords, entryAlone, MOTION_AT, RAY_WORDS, readsCounted, SPACE_WORDS, tilesOver } from './layers.mjs';

// source: agy/COMMON.md, two or three threads for each job on the shared Mac
const THREADS = 3;
const NATIVE = 'tests/unit/helpers/native';

function opened(folder) {
  const file = name => join(folder, name);
  if (!existsSync(file('capture.json'))) usage(`There is no capture in ${folder}. Take one with capture NAME`);
  const manifest = JSON.parse(readFileSync(file('capture.json'), 'utf8')), held = new Map();
  return { manifest, code: name => readFileSync(file(name + '.wgsl'), 'utf8'), words(name) {
    if (!held.has(name)) {
      const raw = existsSync(file(name + '.bin.gz')) ? gunzipSync(readFileSync(file(name + '.bin.gz'))) : readFileSync(file(name + '.bin'));
      held.set(name, new Uint32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)));
    }
    return held.get(name);
  } };
}

export function drawnRays({ manifest, code, words }, tiles, { leave, round, reads }, draw) {
  const uniform = composeWords(words('composeUniform'), tiles, { leave, round }), tilePx = uniform[AT.tilePx], runs = uniform[AT.spaceRuns], size = [tiles.wide * tiles.high * tilePx, tilePx];
  const known = new Map([['rays', new Float32Array(uniform[AT.width] * uniform[AT.height] * RAY_WORDS)], ['spaces', new Float32Array(size[0] * size[1] * Math.max(1, runs) * SPACE_WORDS)]]);
  const passes = [...Array.from({ length: runs }, (_, run) => ['body', 'spaces', run]), ['light', 'rays', runs]];
  for (const [name, into, run] of passes) {
    const pass = manifest.passes.find(one => one.name === name) ?? usage(`The capture has no pass ${name}`), text = entryAlone(code(name), pass.entry), own = uniform.slice();
    own[AT.spaceRun] = run;
    const buffers = pass.bindings.map(key => key === 'composeUniform' ? own : known.get(key) ?? words(key));
    known.set(into, draw(reads ? readsCounted(text) : text, buffers, size, THREADS, pass.bindings.indexOf(into)));
  }
  return known.get('rays');
}

function pixelOf(rays, at) {
  const words = new Uint32Array(rays.buffer, rays.byteOffset, rays.length);
  return { lightWm2Sr: [...rays.subarray(at, at + 3)].map(Number), depthM: rays[at + 3], through: [...rays.subarray(at + 4, at + 7)], steps: words[at + 7] & 0xffff };
}

function rgba(capture, rays, draw) {
  const { manifest: { widthPx, heightPx }, words, code } = capture, own = words('exposeUniform').slice(0, 32);
  own[16] = 0;
  own[17] = heightPx;
  const screen = draw(entryAlone(code('expose'), 'developScreen'), [own, rays, words('meter'), new Uint32Array(1 + widthPx * heightPx)], [widthPx, heightPx], THREADS, 3);
  return new Uint8Array(screen.buffer, screen.byteOffset + 4, 4 * widthPx * heightPx);
}

export async function replay({ args: [folder, ...at], flags }) {
  const { able, drawNative } = await bundle(`export * from './${NATIVE}/index.ts';`, { 'import.meta.dirname': JSON.stringify(resolve(NATIVE)), 'import.meta.filename': JSON.stringify(resolve(NATIVE, 'index.ts')) });
  if (!able) usage('The replay needs naga and clang++ on this machine');
  const capture = opened(folder), { manifest } = capture, { widthPx, heightPx } = manifest, tilePx = capture.words('composeUniform')[AT.tilePx] || 16;
  const [x, y] = at.map(Number), one = at.length > 0;
  if (one && !(at.length === 2 && x >= 0 && y >= 0 && x < widthPx && y < heightPx)) usage(`Give a pixel from 0 0 to ${widthPx - 1} ${heightPx - 1}`);
  const area = one ? [x, y, 1, 1] : flags.area ? flags.area.split(',').map(Number) : [0, 0, widthPx, heightPx];
  if (area.length !== 4 || area.some(v => !Number.isFinite(v))) usage('Give --area x,y,width,height in pixels');
  const began = performance.now(), rays = drawnRays(capture, tilesOver(area, tilePx, [widthPx, heightPx]), { leave: flags.leave, round: Number(flags.round ?? 0), reads: !!flags.reads }, drawNative);
  const words = new Uint32Array(rays.buffer, rays.byteOffset, rays.length), took = { ms: Math.round(performance.now() - began), leftOut: flags.leave ?? null };
  if (one) {
    const from = RAY_WORDS * (y * widthPx + x), light = capture.words('light');
    return { x, y, replayed: { ...pixelOf(rays, from), ...flags.reads && { storeReads: words[from + MOTION_AT] } }, captured: { ray: pixelOf(new Float32Array(capture.words('rays').buffer), from), resolved: pixelOf(new Float32Array(light.buffer), from) }, ...took };
  }
  const file = flags.out ?? join(folder, `replay${flags.leave ? '-without-' + flags.leave.replaceAll(',', '-') : ''}.png`);
  writePng(file, widthPx, heightPx, rgba(capture, rays, drawNative), { channels: 4 });
  let reads = 0, broken = 0;
  for (let i = 0; i < rays.length; i += RAY_WORDS) { if (flags.reads) reads += words[i + MOTION_AT]; if (!Number.isFinite(rays[i] + rays[i + 1] + rays[i + 2])) broken++; }
  return { widthPx, heightPx, noNumber: broken, ...flags.reads && { storeReads: reads, storeReadsPerPixel: reads / (area[2] * area[3]) }, ...took, pictures: [{ file, legend: 'one ray a pixel by the shaders of the page, plain exposure' }] };
}
