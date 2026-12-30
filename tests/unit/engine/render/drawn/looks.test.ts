import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { DRY } from '../../../../../src/engine/render/drawn/marks/dry';
import { share } from '../../../../../src/engine/render/drawn/marks/hatch';
import { MODES } from '../../../../../src/engine/render/drawn/marks/paper';
import { DOTS, MOST } from '../../../../../src/engine/render/drawn/marks/tone';
import { translate } from '../../../../../tools/build/twin.mjs';
import { lookOf, shares, TONES, WAYS } from '../../../../../src/engine/render/drawn/looks/records';
import { anchorsOf, ANCHOR_WORDS, LEVEL_LOW, seedOf } from '../../../../../src/engine/render/drawn/looks/uniforms';
import { drawnCamera, picture, type Vec } from './made-picture';

const source = (file: string) => readFileSync(new URL('../../../../../src/' + file, import.meta.url), 'utf8');
// The shader's own law, run on the processor.
function shaderLaw() {
  const code = translate(source('core/random/lattice.wgsl') + source('engine/render/drawn/looks/law.wgsl'), ['drawn_mark', 'drawn_grown', 'drawn_slab', 'drawn_screen']);
  const made: Record<string, (...args: never[]) => unknown> = {};
  new Function('exports', ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText)(made);
  return made as unknown as {
    drawnMark(r: number[], cells: number[][], fracs: number[][], level: number, offset: number[], seed: number): number[];
    drawnGrown(bornRank: number, spacingLog: number, level: number): number;
    drawnSlab(height: number, spacing: number): number;
    drawnScreen(at: number[], right: number[], down: number[], back: number[], focal: number, centre: number[]): number[];
  };
}
const law = shaderLaw();

interface Mark { at: Vec; x: number; y: number; thing: string; full: boolean }

// The marks the pass would draw, as the fragment shader finds them: each pixel asks its own cells.
function marksOf(camera: ReturnType<typeof drawnCamera>, mode: 'ink' | 'chalk') {
  const look = lookOf(mode), table = shares(look), anchors = anchorsOf(camera.eye), words = new Uint32Array(anchors.buffer), made = picture(camera);
  const seed = seedOf('the made field'), found = new Map<string, Mark>(), pixels: Record<string, number> = {};
  const { width, height, focalPx } = camera, toEye = (p: Vec) => p.map((v, i) => v - camera.eye[i]!);
  const thingAt = (r: number[]) => Math.hypot(r[1]! + camera.eye[1]) < 1e-3 ? 'ground' : r[1]! + camera.eye[1] > 2.4 ? 'crown' : 'trunk';
  for (let py = 0; py < height; py++) for (let px = 0; px < width; px++) {
    const z = made.depth[py * width + px]!;
    if (!z) continue;
    const r = camera.ray(px + .5, py + .5).map(v => v * z), spacing = look.ink.spacingPx * z / focalPx, log = Math.log2(spacing), level = Math.floor(log);
    const n = normalOf(camera, r);
    pixels[thingAt(r)] = (pixels[thingAt(r)] ?? 0) + 1;
    const cells: number[][] = [], fracs: number[][] = [];
    for (let k = 0; k < 5; k++) {
      const at = ANCHOR_WORDS * (level + k - LEVEL_LOW);
      cells.push([words[at]!, words[at + 1]!, words[at + 2]!]);
      fracs.push([anchors[at + 4]!, anchors[at + 5]!, anchors[at + 6]!]);
    }
    for (let way = 0; way < look.hatch.ways; way++) for (let cell = 0; cell < 27; cell++) {
      const offset = [cell % 3 - 1, Math.floor(cell / 3) % 3 - 1, Math.floor(cell / 9) - 1];
      const m = law.drawnMark(r, cells, fracs, level, offset, (seed + Math.imul(way, 0x632be59b)) >>> 0);
      const off = [m[0]! - r[0]!, m[1]! - r[1]!, m[2]! - r[2]!], h = off[0]! * n[0] + off[1]! * n[1] + off[2]! * n[2];
      let grown = law.drawnGrown(m[3]!, log, level) * law.drawnSlab(h, spacing);
      if (grown <= 0) continue;
      const on = [m[0]! - h * n[0], m[1]! - h * n[1], m[2]! - h * n[2]];
      const s = law.drawnScreen(on, camera.right, camera.down, camera.back, focalPx, [width / 2, height / 2]);
      if (Math.floor(s[0]!) !== px || Math.floor(s[1]!) !== py) continue;
      const shown = table[WAYS * Math.round(Math.min(1, made.light[py * width + px]!) * (TONES - 1)) + way]!;
      grown *= Math.min(1, Math.max(0, (shown - m[3]! % 1) * 8 + .5)) * Number(shown > 0);
      if (grown <= 0) continue;
      const at = on.map((v, i) => v + camera.eye[i]!) as Vec;
      found.set(way + ':' + at.map(v => v.toFixed(3)).join(), { at, x: s[0]!, y: s[1]!, thing: thingAt(r), full: grown > .999 });
    }
  }
  return { marks: [...found.values()], pixels, made, toEye };
}

function normalOf(camera: ReturnType<typeof drawnCamera>, r: number[]): Vec {
  const y = r[1]! + camera.eye[1], x = r[0]! + camera.eye[0], z = r[2]! + camera.eye[2];
  if (Math.abs(y) < 1e-3) return [0, 1, 0];
  const out: Vec = y > 2.4 ? [x, y - 4, z] : [x, 0, z], l = Math.hypot(...out);
  return [out[0] / l, out[1] / l, out[2] / l];
}

const FIRST = drawnCamera([0, 2.5, -9], 0, .05);
const AFTER = drawnCamera([.12, 2.55, -8.93], .03, .06);

describe('drawn looks over a made picture of ground, a tree and stars', () => {
  for (const mode of ['ink', 'chalk'] as const) it(`${mode}: marks stay within half a pixel of their place under a turn and a step`, async () => {
    await new Promise(done => setTimeout(done, 100));
    const before = marksOf(FIRST, mode), after = marksOf(AFTER, mode);
    const places = new Set(after.marks.map(m => m.at.map(v => v.toFixed(2)).join()));
    let kept = 0, asked = 0, worst = 0;
    for (const m of before.marks.filter(m => m.full)) {
      const r = after.toEye(m.at);
      const s = law.drawnScreen(r, AFTER.right, AFTER.down, AFTER.back, AFTER.focalPx, [AFTER.width / 2, AFTER.height / 2]);
      if (s[0]! < 8 || s[1]! < 8 || s[0]! >= AFTER.width - 8 || s[1]! >= AFTER.height - 8) continue;
      const depth = after.made.depth[Math.floor(s[1]!) * AFTER.width + Math.floor(s[0]!)]!;
      if (Math.abs(depth - s[2]!) > .01 * s[2]!) continue;
      asked++;
      let near = Infinity;
      for (const q of after.marks) near = Math.min(near, Math.hypot(q.x - s[0]!, q.y - s[1]!));
      if (near <= .5) { kept++; worst = Math.max(worst, near); }
      else expect(places.has(m.at.map(v => v.toFixed(2)).join()), 'a mark that is still there must not have moved').toBe(false);
    }
    console.log(`${mode}: ${kept} of ${asked} marks found again, the farthest ${worst.toFixed(3)} px off`);
    expect(asked).toBeGreaterThan(100);
    expect(kept / asked).toBeGreaterThan(.9);
    expect(worst).toBeLessThan(.5);
  }, 120_000);

  it('grows marks in number and not in size as the eye comes nearer', async () => {
    await new Promise(done => setTimeout(done, 100));
    const rows = [drawnCamera([0, 2.5, -14], 0, .05), drawnCamera([0, 2.5, -9], 0, .05), drawnCamera([0, 3, -6], 0, .1)].map(camera => {
      const { marks, pixels } = marksOf(camera, 'ink'), crown = marks.filter(m => m.thing === 'crown').length;
      return { crownPx: pixels.crown!, crown, per1000: 1000 * crown / pixels.crown! };
    });
    console.table(rows);
    expect(rows[1]!.crown).toBeGreaterThan(1.6 * rows[0]!.crown);
    expect(rows[2]!.crown).toBeGreaterThan(1.6 * rows[1]!.crown);
    for (const row of rows) expect(row.per1000 / rows[1]!.per1000).toBeGreaterThan(.7);
    for (const row of rows) expect(row.per1000 / rows[1]!.per1000).toBeLessThan(1.4);
  }, 120_000);
});

describe('the numbers of the old ink and chalk', () => {
  // source: old/ink-back, src/photometric/drawn: paper.ts, dry.ts, tone.ts, hatch.ts
  it('are the ones the looks are made of', () => {
    expect(MODES.ink).toMatchObject({ blend: 'multiply', grain: 1, vignette: 0, tooth: 0 });
    expect(MODES.chalk.ink).toEqual([.925, .894, .824]);
    expect(DRY.chalk).toEqual({ tooth: .92, most: .96, dust: .3, rub: 9, press: 1, soft: .16 });
    expect([MOST, DOTS.ink, DOTS.dry]).toEqual([.92, [.45, .27], [.3, .2]]);
    expect([share(1.1, 0, 2), share(1.1, 1, 2), share(.3, 1, 2)]).toEqual([.5, .6000000000000001, 0]);
    const ink = shares(lookOf('ink'));
    expect([ink[0], ink[1], ink[WAYS * (TONES - 1)], ink[WAYS * (TONES - 1) + 1]]).toEqual([0, 0, 1, 1]);
  });
});
