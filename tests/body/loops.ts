/** How often the loops of the ground's shader run in each pose, and what bounds them: tools/body/check.mjs countLoops. */
import { TILE_LIST } from '../../src/engine/body/tile-code';
import { BodyPass } from '../../src/engine/body/pass';
import { systemFrames, twoSuns } from '../../src/engine/body/scene';
import { makePage, type Page } from '../../src/kinds/planet/land/page';
import { world } from '../../src/kinds/planet/land/relief';
import { defaultCamera } from '../../src/core/camera';
import { MILKY_WAY_KPC_PER_UNIT } from '../../src/makers/galaxy/milky-way';
import { flightFrames } from '../../src/universe/scene-frames';
import { place, poses, sphere, unit } from './poses';
import type { V3 } from '../../src/core/sunlight';

const NAMES = ['lookups', 'past the finest level', 'level not a number', 'place not a number', 'most steps of the lookup', 'lookups cut at 1000', 'most steps of the ray', 'ray at a place not a number',
  'rays about the ground', 'pixels with ground', 'steps of rays', 'most steps to a horizon', 'steps to horizons', 'finest level x100', 'coarsest level x100', 'horizon from a texel of 0', 'horizons cut at the cap', 'rays cut at the cap', 'of those shown as sky', 'as part ground', 'as ground', 'found below the ground before the cap', 'page texture samples', 'lookups reused'] as const;
const bits = (x: string) => `((bitcast<u32>(${x}) & 0x7fffffffu) > 0x7f800000u)`;

/** The shader with a tally of its loops. 'free': even steps, the caps out of the way; 'even': the cap, with even steps, as it was; 'now': as it is. */
export function counted(code: string, way: 'free' | 'even' | 'now'): string {
  const swap = (a: string, b: string) => { if (code.split(a).length !== 2) throw Error(`not once: ${a}`); code = code.replace(a, () => b); };
  swap('fn page_spot(f: FaceSpot, wanted: u32) -> PageSpot {', `@group(2) @binding(0) var<storage, read_write> tally: array<atomic<u32>, ${NAMES.length}>;
fn page_spot(f: FaceSpot, wanted: u32) -> PageSpot {
  atomicAdd(&tally[0], 1u);
  if (wanted > lands.bodies[ground].levels) { atomicAdd(&tally[1], 1u); }
  if (${bits('f.uv.x + f.uv.y')}) { atomicAdd(&tally[3], 1u); }
  var turns = 0u;`);
  if (way !== 'now') swap('const LAND_EVEN = 32u;', 'const LAND_EVEN = 100000u;');
  if (way === 'free') { swap('var level = min(wanted, lands.bodies[ground].levels);', 'var level = wanted;'); swap('const LAND_STEPS = 192u;', 'const LAND_STEPS = 4000u;'); swap('const EDGE_FAR = 96u;', 'const EDGE_FAR = 1000u;'); }
  swap('    let across = f32(1u << level);\n    var ij = vec2i(0);', '    turns++; atomicMax(&tally[4], turns);\n    if (turns > 1000u) { atomicAdd(&tally[5], 1u); level = 0u; }\n    let across = f32(1u << level);\n    var ij = vec2i(0);');
  swap('fn height_on(f: FaceSpot, level: f32, known: PageSpot, at: u32) -> f32 {', `fn height_on(f: FaceSpot, level: f32, known: PageSpot, at: u32) -> f32 {\n  if (${bits('level')}) { atomicAdd(&tally[2], 1u); }`);
  swap('  return textureSampleLevel(t, land_smooth,', '  atomicAdd(&tally[22], 1u); return textureSampleLevel(t, land_smooth,');
  swap('    (*o).soils[painted_soil(', '    atomicAdd(&tally[22], 1u); (*o).soils[painted_soil(');
  swap('if (wanted != at) { s = page_spot(f, wanted); }', 'if (wanted != at) { s = page_spot(f, wanted); } else { atomicAdd(&tally[23], 1u); }');
  swap('  for (; i < LAND_STEPS && v <= q.last; i++) {', `  for (; i < LAND_STEPS && v <= q.last; i++) {\n    atomicMax(&tally[6], i + 1u); atomicAdd(&tally[10], 1u);\n    if (${bits('v')}) { atomicAdd(&tally[7], 1u); }`);
  const loop = /  for \(var i = 0u; i < EDGE_FAR[^\n]*\{\n/.exec(code);
  if (!loop) throw Error('no loop to the horizon');
  swap(loop[0], `  if (texel <= 0.0) { atomicAdd(&tally[15], 1u); }\n  var far_steps = 0u;\n${loop[0]}    far_steps++; atomicMax(&tally[11], far_steps); atomicAdd(&tally[12], 1u);\n`);
  swap('      if (hit.cover <= 0.0) { continue; }', '      atomicAdd(&tally[8], 1u);\n      if (hit.cover <= 0.0) { continue; }\n      atomicAdd(&tally[9], 1u); atomicMax(&tally[13], u32(100.0 * hit.level)); atomicMax(&tally[14], 100000u - u32(100.0 * hit.level));');
  swap('  if (best > 0.0) {\n    var wide', '  if (far_steps >= EDGE_FAR && D * EDGE_GROWS < 0.3 * R) { atomicAdd(&tally[16], 1u); }\n  if (best > 0.0) {\n    var wide');
  // What a cut ray would show were nothing done about it (as before), and what it shows.
  swap('  // Steps ran out over the ground', `  if (i >= LAND_STEPS && v <= q.last && deep < 0.5 + thin) {
    atomicAdd(&tally[17], 1u);
    let shown = clamp(select(0.5 - close, 0.5 + deep, found) - thin, 0.0, 1.0);
    if (shown <= 0.0) { atomicAdd(&tally[18], 1u); } else if (shown < 0.99) { atomicAdd(&tally[19], 1u); } else { atomicAdd(&tally[20], 1u); }
    if (found) { atomicAdd(&tally[21], 1u); }
  }
  // Steps ran out over the ground`);
  return code;
}

export function tileRow(width: number, y: number) {
  const row = new Uint32Array(Math.ceil(width / 8));
  if (row.length > TILE_LIST) throw Error('Use a narrower view for the ground count');
  for (let i = 0; i < row.length; i++) row[i] = (y << 16) | (8 * i);
  return row;
}

/** Counts of one pose, said as soon as they are there. Every `skip`th strip of 8 rows of the whole picture. */
export async function countLoops(jobs: string[] = ['low', 'ground', 'pole', 'galaxy'], skip = 24, w = 3024, h = 1890) {
  const k = MILKY_WAY_KPC_PER_UNIT, pages = new Map<string, Page>(), rows = [], errors: string[] = [];
  for (const pose of jobs) for (const way of ['even', 'now', 'free'] as const) {
    const scene = twoSuns(), ball = sphere(scene, 'world'), w0 = world(ball.land!, ball.radiusM), pole = unit(ball.spin!.pole as V3);
    // From 30 km over the pole towards the horizon, where the ground's rays graze.
    const eye = pole.map((x, i) => ball.position[i]! + x * (ball.radiusM + 3e4)) as V3, views = { ...poses(scene, k), pole: place(scene, k, eye, [1, 0.1, -0.15], pole, 60) } as ReturnType<typeof poses>;
    const cam = Object.assign(defaultCamera(w, h), views[pose]);
    const device = await (await navigator.gpu.requestAdapter())!.requestDevice(), make = device.createShaderModule.bind(device);
    device.addEventListener('uncapturederror', e => errors.push((e as GPUUncapturedErrorEvent).error.message));
    device.createShaderModule = d => make({ ...d, code: d.label === 'body trace' ? counted(d.code, way) : d.code });
    const pass = new BodyPass(device), inside = pass as unknown as { pipe: GPUComputePipeline; bg: GPUBindGroup };
    pass.makePage = job => { const name = [job.face, job.level, job.i, job.j].join(); return pages.get(name) ?? pages.set(name, makePage(w0, job.face, job.level, job.i, job.j)).get(name)!; };
    pass.scene = scene;
    pass.size(w, h);
    // Twice: the ground's mean, and with it the ground, is there from the second frame on.
    for (let n = 0; n < 2; n++) pass.write(cam, flightFrames(k, systemFrames(scene)), 1, 1, { channels: [0.63, 0.53, 0.43].map(x => [[x, 1]]), z: 0 });
    await device.queue.onSubmittedWorkDone();
    if (errors.length) throw Error(errors[0]);
    const tally = device.createBuffer({ size: 96, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }), back = device.createBuffer({ size: 96, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const sum = device.createBindGroup({ layout: inside.pipe.getBindGroupLayout(2), entries: [{ binding: 0, resource: { buffer: tally } }] });
    for (let y = 0; y < h; y += 8 * skip) {
      const rowsAt = device.createBuffer({ size: TILE_LIST * 4, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }), enc = device.createCommandEncoder(), p = enc.beginComputePass();
      device.queue.writeBuffer(rowsAt, 0, tileRow(w, y));
      p.setPipeline(inside.pipe); p.setBindGroup(0, inside.bg); p.setBindGroup(2, sum);
      p.setBindGroup(1, device.createBindGroup({ layout: inside.pipe.getBindGroupLayout(1), entries: [{ binding: 0, resource: { buffer: rowsAt } }] }));
      p.dispatchWorkgroups(Math.ceil(w / 8), 1); p.end();
      device.queue.submit([enc.finish()]);
      await device.queue.onSubmittedWorkDone(); rowsAt.destroy();
    }
    const enc = device.createCommandEncoder(); enc.copyBufferToBuffer(tally, 0, back, 0, 96); device.queue.submit([enc.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const n = [...new Uint32Array(back.getMappedRange())]; n[14] = 100000 - n[14]!;
    const row = { way, pose, pages: pass.land.made.held, levels: pass.land.made.deepest, ...Object.fromEntries(NAMES.map((x, i) => [x, n[i]])) };
    rows.push(row); console.log('COUNT', Object.entries(row).filter(x => x[1]).map(x => x.join('=')).join(' | '));
    pass.destroy(); device.destroy();
  }
  return { rows: rows.length, errors };
}
