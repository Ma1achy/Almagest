// GPU rasteriser for the dust-density.wgsl host contract. Only radial
// solves and sparse descriptors cross the bus. No readback in production.
import { isAccepted } from '../../generator';
import { acceptedGasPasses } from '../../generator/accepted/gas-compute';
import { computePipeline, perDevice } from '../../gpu/pipelines';
import maps from '../../../shaders/photometric/gas-maps.wgsl?raw';
import structure from '../../../shaders/photometric/disc-structure.wgsl?raw';
import { params as p } from '../data/params';
import { ARM_SHARE, armPatterns, barCalm, barFront, barSense, coldNormalisation, ringParameters, type AnalyticDiscGas } from '../gas/gas-field';
import { discStructure, logSigma } from '../gas/disc-structure';
import { leroyPressure } from '../gas/pressure';
import { MYR_PER_KPC_PER_KMS } from '../units';
import { evalYoungMidplaneZ, LOCAL_DISC_KPC, smoothstep01, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { buildGasMaps, DIG_GRID, DIG_REACH_KPC, GAS_MAP_R, prepareGasMaps } from './gas-maps';

const turn = Math.PI * 2;
/** The rasteriser with the shared structure in place of its import. */
export const source = maps.replace('// #import ./disc-structure.wgsl', structure);

function descriptors(gas: AnalyticDiscGas, ctx: GalaxyStructureContext, n: number) {
  const { rows, ...header } = prepareGasMaps(gas, ctx, n, n, true);
  const { bar, profiles: g } = gas.tables, model = gas.model;
  const patterns = armPatterns(ctx), spread = logSigma(discStructure(ctx));
  const data: number[] = [], list: number[] = [];
  if (bar) for (const d of bar.density) list.push(d);
  const waves = list.length;
  list.push(...ctx.corrugation.waves);
  for (const pattern of patterns) for (const row of rows) {
    const { r, offset } = row, c = pattern.ctx;
    const { sceneR, arms, sin, response, drift, activity, ring, oval, barGate, local, centres, states,
      compression, capture, direction, structure, lane, wander, cell, holes, feathers } = ringParameters(c, model, g, r, n, bar);
    const profile = list.length;
    list.push(...response.profile, ...centres, ...states.map((s) => s.gain), ...states.map((s) => s.width));
    const fleece = list.length;
    if ((c.wFlocc || activity) && sceneR >= .14 && sceneR <= 3.85) {
      for (const w of local.flocWavelets)
        list.push(w.phi0, w.dPhiHalf, w.r0, c.winding * w.tanPitchLocal, w.sigR, w.amp);
    }
    const spurs = list.length;
    for (const f of feathers) list.push(f.phi, f.gain, 1 / f.width);
    const length = Math.max(c.params.barLen, p.barMinimum);
    const fade = bar && sceneR < length ? c.wBar * (1 - smoothstep01(.88, 1, sceneR / length)) : 0;
    const u = bar ? Math.max(0, Math.min(bar.radii.length - 1.001,
      sceneR * bar.length / length / (bar.radii[1]! - bar.radii[0]!) - .5)) : 0;
    const [laneA, laneB] = barFront(c, bar, sceneR, !!g.ring), laneShare = laneA.front + laneB.front;
    const hi = g.sigmaHI(r), h2 = g.sigmaH2(r), stars = model.stars.surfaceDensity(r) / 1e6;
    const pressure = leroyPressure(hi + h2, stars, g.rd);
    const self = leroyPressure(hi + h2, 0, g.rd);
    const sigma = p.cEff * p.lifetime / MYR_PER_KPC_PER_KMS * n / (turn * r * sin);
    const dr = Math.max(0, sceneR - (ctx.warpStart ?? 1.25)), warp = ctx.params.warpStrength ?? 0;
    const spurEnd = list.length;
    // Only the affected rings carry the local fit. Evaluate it on the
    // host to share the high-order polynomial with stellar positions
    // and avoid cancellation in f32. The list is indexed by azimuth.
    let heights = 0;
    if (pattern === patterns[0] && (ctx.params.localBubble ?? 0) > 0 && Math.abs(r - p.sunR) < LOCAL_DISC_KPC) {
      heights = list.length + 1;
      for (let j = 0; j < n; j++)
        list.push(evalYoungMidplaneZ(ctx, sceneR, turn * (j + .5) / n + offset));
    }
    // Row in gas-maps.wgsl, one vec4 per line. List offsets count floats.
    data.push(
      r, sceneR, offset, n,
      row.atomic, row.diffuse, row.lifted, row.clumped,
      row.digNorm, row.young, p.warmDust, pattern.weight,
      profile, centres.length, arms, direction,
      sin, compression, activity * barGate, smoothstep01(.25, 1, r / g.rd),
      capture, lane, sigma, Math.min(n / 2, Math.ceil(4 * sigma)),
      fleece, spurs, p.floccWeight * c.wFlocc, 3 * Math.max(0, Math.min(1, c.params.flocc)),
      spurEnd, barCalm(c, sceneR), row.ripple, drift,
      smoothstep01(p.nuclearInner, 2 * p.nuclearInner, sceneR) * (1 - smoothstep01(.8 * p.nuclearOuter, p.nuclearOuter, sceneR)),
      Math.max(p.nuclearArms, arms) / 2, c.barAngleRad + c.winding * Math.log(sceneR / p.nuclearInner) / p.nuclearTangent, p.nuclearWidth,
      ring, oval, 2 * Math.max(0, c.params.ring), c.barAngleRad,
      fade, u, bar?.thetaBins ?? 0, barSense(c),
      laneA.centre, n > 64 ? laneShare : 0, hi, h2,
      pressure, self, p.pressureIndex, p.cnmPressure,
      coldNormalisation(g, r, pressure, capture), p.cnmMax, p.cnmIndex, patterns.length,
      warp > 1e-4 ? warp * dr * dr / (1 + (ctx.warpLimit ?? .45) * dr * dr) : 0, ctx.warpAngleRad, waves, ctx.corrugation.waves.length,
      smoothstep01(.7, 3, r) * ctx.corrugation.amplitudePc / (1000 * ctx.units.kpcPerUnit), heights, DIG_REACH_KPC, header.lnSpan,
      wander, structure.twist, structure.sun, cell,
      ...structure.offset, barCalm(c, sceneR) * spread.HI, barCalm(c, sceneR) * spread.H2,
      holes.share, holes.reach, laneA.width, ARM_SHARE,
      laneB.centre, laneB.width, laneA.front / laneA.width, laneB.front / laneB.width,
    );
  }
  return { ...header, data: new Float32Array(data), list: new Float32Array(list), count: patterns.length };
}

export interface GasTextures {
  map: GPUTexture;
  aux: GPUTexture;
  params: GPUBuffer;
  clouds: GPUBuffer;
  destroy(): void;
}

function upload(device: GPUDevice, values: Float32Array, usage = GPUBufferUsage.STORAGE) {
  const buffer = device.createBuffer({ label: 'gas map input', size: values.byteLength, usage, mappedAtCreation: true });
  new Float32Array(buffer.getMappedRange()).set(values);
  buffer.unmap();
  return buffer;
}

function outputs(device: GPUDevice, n: number, params: Float32Array, clouds: Float32Array): GasTextures {
  const texture = () => device.createTexture({ label: 'gas map, working', size: [n, n], format: 'rgba32float',
    usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_SRC | GPUTextureUsage.COPY_DST });
  const map = texture(), aux = texture();
  const uniform = upload(device, params, GPUBufferUsage.UNIFORM), catalogue = upload(device, clouds);
  return { map, aux, params: uniform, clouds: catalogue,
    destroy() { map.destroy(); aux.destroy(); uniform.destroy(); catalogue.destroy(); } };
}

/** Per-device entry point. Call preview synchronously on edits. Await
 * ready once before building the settled map for the latest edit. The
 * caller owns each returned texture pair and destroys it on replacement.
 * The CPU twin covers only the interval before pipeline compilation. */
export function createGasMapProducer(device: GPUDevice) {
  let compiled: Awaited<ReturnType<typeof createGasMapBuilder>> | undefined;
  // Allow a synchronous first preview to enter the device queue first.
  const ready = Promise.resolve().then(() => createGasMapBuilder(device)).then(build => compiled = build);
  function preview(gas: AnalyticDiscGas, ctx = gas.frame) {
    const n = 64;
    if (compiled) return compiled(gas, ctx, n);
    const cpu = buildGasMaps(gas, ctx, n, n);
    const result = outputs(device, n, cpu.params, cpu.clouds);
    const pixels = new Float32Array(n * n * 4);
    for (const key of ['map', 'aux'] as const) {
      // CPU [radius][azimuth] -> texture x=radius, y=azimuth.
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        for (let c = 0; c < 4; c++) pixels[4 * (j*n+i) + c] = cpu[key][4 * (i*n+j) + c]!;
      }
      device.queue.writeTexture({ texture: result[key] }, pixels, { bytesPerRow: n*16 }, [n, n]);
    }
    return result;
  }
  return { preview, ready };
}

/** Create once per device during renderer initialisation. Build at 64
 * during an edit, then 512 once settled. Queue order makes the returned
 * textures immediately bindable by subsequent march commands. */
export const createGasMapBuilder = perDevice(async (device: GPUDevice) => {
  const module = device.createShaderModule({ code: source, label: 'Gas map rasteriser' });
  const pipeline = (entryPoint: string) => computePipeline(device, `gas ${entryPoint}`, {
    layout: 'auto', compute: { module, entryPoint }, label: entryPoint,
  });
  const [rings, digGather, digSpread, finish] = await Promise.all([pipeline('rings'), pipeline('digGather'), pipeline('digSpread'), pipeline('finish')]);
  const old = await acceptedGasPasses(device, (n, params, clouds) => outputs(device, n, params, clouds), values => upload(device, values));
  return (gas: AnalyticDiscGas, ctx = gas.frame, n = GAS_MAP_R): GasTextures => {
    if (!Number.isInteger(n) || n < 2 || n > 512 || (n & (n - 1))) throw new RangeError('Expected power of two, 2..512');
    if (isAccepted(ctx.params)) return old(gas, ctx, n);
    const { data, list, params, clouds, count, leaks } = descriptors(gas, ctx, n);
    const rows = upload(device, data), sparse = upload(device, list);
    const weights = device.createBuffer({ label: 'gas map weights', size: 16 * n * n * count, usage: GPUBufferUsage.STORAGE });
    const grid = Math.min(DIG_GRID, n), dig = device.createBuffer({ label: 'gas map diffuse', size: 8 * grid * grid, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    // The regions' leaks wait in the second half, which digSpread then fills with the result.
    device.queue.writeBuffer(dig, 4 * grid * grid, leaks.grid);
    const result = outputs(device, n, params, clouds);
    const encoder = device.createCommandEncoder();
    const dispatch = (pipe: GPUComputePipeline, entries: GPUBindGroupEntry[], x: number, y: number) => {
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipe);
      pass.setBindGroup(0, device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
      pass.dispatchWorkgroups(x, y);
      pass.end();
    };
    const common = [{ binding: 0, resource: { buffer: rows } }, { binding: 2, resource: { buffer: weights } }];
    dispatch(rings, [...common, { binding: 1, resource: { buffer: sparse } }], n, count);
    const layer = { binding: 5, resource: { buffer: dig } };
    dispatch(digGather, [...common, layer], Math.ceil(grid / 8), Math.ceil(grid / 8));
    dispatch(digSpread, [common[0]!, layer], Math.ceil(grid / 8), Math.ceil(grid / 8));
    dispatch(finish, [...common, layer, { binding: 1, resource: { buffer: sparse } },
      { binding: 3, resource: result.map.createView() }, { binding: 4, resource: result.aux.createView() }], Math.ceil(n / 8), Math.ceil(n / 8));
    device.queue.submit([encoder.finish()]);
    rows.destroy(); sparse.destroy(); weights.destroy(); dig.destroy();
    return result;
  };
});
