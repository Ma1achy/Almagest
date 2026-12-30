import { paths } from '/src/engine/simulate/light/lens/path/paths.ts';
import { planckRows } from '/src/engine/render/light/lens/sky/planck-rows.ts';
import { makeTables, thinDisc, gravityM } from '/src/kinds/cosmos/black-hole/index.ts';
import * as newRows from '/src/engine/render/volume/holes/rows.ts';
import newDisc from '/src/engine/render/volume/holes/disc.wgsl?raw';
import newKind from '/src/engine/render/volume/holes/kind.wgsl?raw';
import newHost from '/src/engine/render/volume/holes/bent-host.wgsl?raw';
import newFill from '/src/kinds/cosmos/black-hole/fill.wgsl?raw';
import newPaths from '/src/engine/render/volume/holes/paths.wgsl?raw';
import { HoleHost } from '/src/engine/render/volume/holes/host.gpu.ts';
import { LightScene } from '/src/engine/render/picture/contract.ts';
import { traceReference } from '/src/engine/render/picture/reference.ts';
import { channelsOf } from '/src/engine/render/picture/bands.ts';
import { parsecM } from '/src/core/physics/constants.ts';

const BANDS = { channels: [[[.62, 1]], [[.55, 1]], [[.45, 1]]], z: 0 };
const W = 160, H = 90, R0 = 60, HALF = .45, STEP = .35, DEPTH = .15;
const CELLS = [256, 512, 32], SLICES = 32;
const DISC = thinDisc(4.3e6, .05, 20, 1);
const NUMBERS = [DISC.massSun, DISC.eddington, DISC.spin, DISC.outerRg, DISC.depth, DISC.height, DISC.stress, DISC.cells, DISC.smallest, DISC.calm, DISC.torn, DISC.seed];

const halfOf = h => { const s = h & 0x8000 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return s * (e ? (m + 1024) * 2 ** (e - 25) : m * 2 ** -24); };

function buffer(device, data, usage = GPUBufferUsage.STORAGE) {
  const b = device.createBuffer({ size: Math.max(16, Math.ceil(data.byteLength / 16) * 16), usage: usage | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(b, 0, data);
  return b;
}

async function side(device, which) {
  const isNew = which === 'new';
  let rowsOf, code;
  if (isNew) {
    const tables = await makeTables(DISC);
    if (!tables.ok) throw Error(tables.error.message);
    const rows = new Float32Array(4 * newRows.ROW.all);
    rows.set(tables.value.rows()); rows.set(tables.value.law(), 4 * newRows.ROW.law); rows.set(tables.value.clocks(0n), 4 * newRows.ROW.clocks);
    rows[newRows.HEAD.indexOf('contrast')] = 1;
    rowsOf = rows;
    const prelude = 'const HD_WHOLE = false;\nconst HD_FED = false;';
    code = { march: [prelude, newKind, newRows.rowsWgsl, newDisc, newPaths, newHost].join('\n'), fill: [prelude, newKind, newRows.rowsWgsl, newDisc, newFill].join('\n'), cell: 4, format: 'rg16float', across: 1, out: 'rgba32uint' };
  } else {
    const [{ DiscTables }, oldRows, ...text] = await Promise.all([import('./.old/core.ts'), import('./.old/rows.ts'),
      ...['disc', 'kind', 'fill', 'bent-host', 'paths'].map(n => fetch(`./tools/measure/hole/.old/${n}.wgsl`).then(r => r.text()))]);
    const wasm = await (await fetch('./tools/measure/hole/.old/hole-disc.wasm')).arrayBuffer();
    const tables = await DiscTables.make(wasm, NUMBERS);
    const rows = new Float32Array(4 * oldRows.ROW.all);
    rows.set(tables.rows()); rows.set(tables.clocks(0n), 4 * oldRows.ROW.clocks);
    rows[oldRows.HEAD.indexOf('contrast')] = 1;
    rowsOf = rows;
    const [disc, kind, fill, host, lens] = text;
    code = { march: [kind, oldRows.rowsWgsl, disc, lens, host].join('\n'), fill: [kind, oldRows.rowsWgsl, disc, fill].join('\n'), cell: 2, format: 'r16float', across: 2, out: 'rgba16float' };
  }
  const rows = buffer(device, rowsOf);
  const pipe = async (text, entry) => {
    const module = device.createShaderModule({ code: text });
    const info = await module.getCompilationInfo();
    const bad = info.messages.filter(m => m.type === 'error');
    if (bad.length) throw Error(which + ' ' + bad.map(m => `${m.lineNum}: ${m.message}`).join('; '));
    return device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: entry } });
  };
  const bind = (p, entries) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: Object.entries(entries).map(([b, resource]) => ({ binding: Number(b), resource })) });

  const fill = await pipe(code.fill, 'store_fill'), [X, Y, Z] = CELLS, stores = [];
  for (const level of [0, 1]) {
    const x = X >> level, y = Y >> level, slice = y / SLICES, stride = Math.ceil(x * code.cell / 256) * 256;
    const texture = device.createTexture({ dimension: '3d', format: code.format, size: [x, y, Z], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
    const staging = device.createBuffer({ size: stride * slice * Z, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    for (let s = 0; s < SLICES; s++) {
      const words = buffer(device, new Uint32Array([x, y, Z, slice, 0, s * slice, stride / 4, 0]), GPUBufferUsage.UNIFORM);
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
      pass.setPipeline(fill);
      pass.setBindGroup(0, bind(fill, { 0: { buffer: rows }, 8: { buffer: words }, 9: { buffer: staging } }));
      pass.dispatchWorkgroups(Math.ceil(x / (4 * code.across)), Math.ceil(slice / 4), Z / 4);
      pass.end();
      encoder.copyBufferToTexture({ buffer: staging, bytesPerRow: stride, rowsPerImage: slice }, { texture, origin: [0, s * slice, 0] }, [x, slice, Z]);
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
    }
    stores.push(texture);
  }
  const march = await pipe(code.march, 'bent');
  const { table, all } = paths(R0, 256, 128);
  const pathBuffer = buffer(device, new Float32Array(table)), allBuffer = buffer(device, new Float32Array(all));
  const heats = buffer(device, planckRows(BANDS)), ages = buffer(device, new Float32Array(SLICES));
  const sampler = device.createSampler({ addressModeU: 'repeat', magFilter: 'linear', minFilter: 'linear' });
  return async degrees => {
    const e = degrees * Math.PI / 180, view = new Float32Array(28);
    view.set([0, -R0 * Math.cos(e), R0 * Math.sin(e), W, 1, 0, 0, H, 0, Math.sin(e), Math.cos(e), 2 * HALF / W, 0, Math.cos(e), -Math.sin(e), 1.5 * DISC.outerRg, STEP, DEPTH]);
    view.set([1, 1, 1, 1], 20);
    const words = new Uint32Array(view.buffer);
    words[18] = 0; words[19] = 0; words[24] = 0;
    view[25] = .25;
    const unit = 2 ** UNIT;
    view.set([unit, unit, unit], 20);
    const uniform = buffer(device, view, GPUBufferUsage.UNIFORM);
    const usage = GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_SRC;
    const seen = device.createTexture({ format: code.out, size: [W, H], usage });
    const at = isNew ? null : device.createTexture({ format: 'r32float', size: [W, H], usage });
    const texel = isNew ? 16 : 8, row = Math.ceil(W * texel / 256) * 256;
    const read = device.createBuffer({ size: row * H, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    for (let first = 0; first < H; first += 16) {
      words[19] = first;
      device.queue.writeBuffer(uniform, 0, view);
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass();
      pass.setPipeline(march);
      pass.setBindGroup(0, bind(march, { 0: { buffer: rows }, 1: stores[0].createView(), 2: stores[1].createView(), 3: sampler, 4: { buffer: pathBuffer }, 5: { buffer: allBuffer },
        6: { buffer: uniform }, 7: seen.createView(), 10: { buffer: heats }, 11: { buffer: ages }, ...at ? { 12: at.createView() } : {} }));
      pass.dispatchWorkgroups(Math.ceil(W / 8), Math.ceil(Math.min(16, H - first) / 4));
      pass.end();
      device.queue.submit([encoder.finish()]);
      await device.queue.onSubmittedWorkDone();
    }
    const encoder = device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture: seen }, { buffer: read, bytesPerRow: row }, [W, H]);
    device.queue.submit([encoder.finish()]);
    await read.mapAsync(GPUMapMode.READ);
    const bytes = read.getMappedRange().slice(0), light = new Float32Array(3 * W * H), through = new Float32Array(W * H);
    const u16 = new Uint16Array(bytes), u32 = new Uint32Array(bytes);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + x;
      const four = isNew
        ? [u32[y * row / 4 + 4 * x], u32[y * row / 4 + 4 * x + 1]].flatMap(w => [halfOf(w & 0xffff), halfOf(w >>> 16)])
        : [0, 1, 2, 3].map(c => halfOf(u16[y * row / 2 + 4 * x + c]));
      light.set([four[0] * unit, four[1] * unit, four[2] * unit], 3 * k);
      through[k] = four[3];
    }
    return { light, through };
  };
}

let UNIT = 0;

function picture(light, width, height, peak) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  const context = canvas.getContext('2d'), image = context.createImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    for (let c = 0; c < 3; c++) image.data[4 * i + c] = 255 * Math.min(1, Math.max(0, light[3 * i + c] / peak)) ** (1 / 2.2);
    image.data[4 * i + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

const peakOf = light => [...light].sort((a, b) => a - b)[Math.floor(.995 * light.length)] || 1;

function blocks(a, b, side) {
  let away = 0, all = 0;
  for (let y = 0; y < H; y += side) for (let x = 0; x < W; x += side) for (let c = 0; c < 3; c++) {
    let p = 0, q = 0;
    for (let j = y; j < Math.min(H, y + side); j++) for (let i = x; i < Math.min(W, x + side); i++) { p += a.light[3 * (j * W + i) + c]; q += b.light[3 * (j * W + i) + c]; }
    away += Math.abs(p - q); all += p;
  }
  return away / all;
}

const total = (a, c) => a.light.reduce((sum, x, i) => i % 3 === c ? sum + x : sum, 0);

function differ(a, b) {
  let sum = 0, away = 0, shadow = 0;
  const rel = [], peak = peakOf(a.light);
  for (let i = 0; i < a.through.length; i++) {
    for (let c = 0; c < 3; c++) {
      const x = a.light[3 * i + c], y = b.light[3 * i + c];
      sum += x; away += Math.abs(x - y);
      if (x > .02 * peak) rel.push(Math.abs(y - x) / x);
    }
    shadow += Math.abs(a.through[i] - b.through[i]);
  }
  rel.sort((p, q) => p - q);
  return { differenceOfMeansOfBlocksOf10px: blocks(a, b, 10), totalLightNewOverOld: [0, 1, 2].map(c => total(b, c) / total(a, c)), sumOfAbsoluteDifferenceOverSumOld: away / sum, medianRelativeWhereLit: rel[rel.length >> 1], meanDifferenceOfShareLetThrough: shadow / a.through.length, litValues: rel.length };
}

async function chain(device) {
  const rg = gravityM(DISC.massSun), e = 5 * Math.PI / 180, distance = R0 * rg, width = 192, height = 108, focalPx = width / 2 / HALF;
  const unitPc = 1 / parsecM, eyeAt = [0, -distance * Math.cos(e), distance * Math.sin(e)];
  const floats = new Float32Array(24);
  floats.set([1, 0, 0], 8); floats.set([0, Math.sin(e) * -1, -Math.cos(e)], 12); floats.set([0, -Math.cos(e), Math.sin(e)], 16);
  const view = { rows: { stride: 24, floats }, eye: () => eyeAt };
  const channels = channelsOf(BANDS).value;
  const { discRows } = await import('/src/kinds/cosmos/black-hole/disc/seen.ts');
  const tables = (await discRows(DISC, 0n)).value;
  const frame = { scene: { spaces: [{ frame: { id: 'proof', unitPc }, cell: [0, 0, 0], holes: [{ address: 'proof-hole', atM: [0, 0, 0], gravityRadiusM: rg, axis: [0, 0, 1], ...tables }] }] } };
  const made = () => {
    const scene = new LightScene({ width, height, focalPx }, BANDS, channels);
    for (let i = -3; i <= 3; i++) scene.add({ kind: 'point', address: 'star ' + i, centreM: [i * 3 * rg, -9 * rg, 4 * distance], radiusM: 0, irradianceWm2: [1e-9, 1e-9, 1e-9] });
    return scene;
  };
  const host = new HoleHost(device);
  let scene = made();
  host.giveLight(frame, scene, channels, view);
  const began = performance.now();
  while (host.waiting) await new Promise(r => setTimeout(r, 500));
  scene = made();
  const stars = scene.points.length;
  host.giveLight(frame, scene, channels, view);
  if (!scene.surfaceHits) throw Error('The host laid nothing');
  const radiance = traceReference(scene).radianceWm2Sr;
  host.destroy();
  return { picture: picture(radiance, width, height, peakOf(radiance)), seconds: (performance.now() - began) / 1000, pointsBefore: stars, pointsAfterBending: scene.points.length };
}

export async function run() {
  const adapter = await navigator.gpu.requestAdapter();
  const device = await adapter.requestDevice({ requiredLimits: { maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize, maxBufferSize: adapter.limits.maxBufferSize } });
  device.onuncapturederror = e => console.log('device: ' + e.error.message);
  const probe = await makeTables(DISC);
  const { radiance } = await import('/src/core/physics/light/planck.ts');
  const { hottest } = await import('/src/engine/render/volume/holes/rows.ts');
  UNIT = Math.ceil(Math.log2(radiance(hottest(probe.value.rows()), .45, 0))) - 15;
  const pictures = {}, angles = {};
  const oldSide = await side(device, 'old'), newSide = await side(device, 'new');
  for (const degrees of [0, 5, 30]) {
    const a = await oldSide(degrees), b = await newSide(degrees), peak = peakOf(a.light);
    pictures[`old-${degrees}`] = picture(a.light, W, H, peak);
    pictures[`new-${degrees}`] = picture(b.light, W, H, peak);
    angles[degrees] = differ(a, b);
    console.log('done ' + degrees);
  }
  const live = await chain(device);
  pictures['chain-5'] = live.picture;
  delete live.picture;
  return { record: DISC, size: [W, H], eyeRg: R0, cells: CELLS, step: STEP, depth: DEPTH, angles, chain: live, pictures };
}
