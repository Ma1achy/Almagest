import { createHash } from 'node:crypto';
import { it, expect } from 'vitest';
import { cameraEye, defaultCamera, type CameraState } from '../../src/core/camera';
import { starLight } from '../../src/engine/light/lens/points';
import { mappedStars, starlightBudget } from '../../src/engine/volume/starlight';
import { clusterPrims } from '../../src/engine/volume/cluster';
import { makeDefaultObs } from '../../src/session/defaults';
import { PRESETS, generateGalaxyScene } from '../../src/makers/galaxy/procedural';
import { SCENARIO_BY_ID } from '../../src/makers/galaxy/presets';
import { sunPose } from '../../src/makers/galaxy/milky-way';
import { compileBandLut } from '../../src/makers/galaxy/spectra';
import { CameraStarfieldRefiner } from '../../src/makers/galaxy/subsystems/camera-starfield';
import { NearStars, nearInput, wholeSky } from '../../src/makers/galaxy/subsystems/near-groups';
import { ClusterFrame } from '../../src/makers/galaxy/subsystems/cluster-frame';
import { galaxyScale } from '../../src/makers/galaxy/scene/units';
import { PopulationWeights } from '../../src/makers/galaxy/scene/stellar-partition';
import { projectedFraction, StellarField } from '../../src/makers/galaxy/scene/stellar-footprint';
import { resolvedStarFracOf } from '../../src/makers/galaxy/scene/populations';
import { VT_IDENTITY } from '../../src/makers/galaxy/scene/placement';
import { youngSources } from '../../src/makers/galaxy/scene/young-map';
import { buildGasMaps } from '../../src/makers/galaxy/physics/dust/gas-maps';
import { groupsPlaced, isAccepted } from '../../src/makers/galaxy/generator';
import { splitSources, fieldSpectra, packPoints, isPoint } from '../../src/makers/galaxy/subsystems/points';
import { Word, metaArchetype, type ProceduralGalaxyParams, SourceArchetype, POINT_WORDS, POINT_PRECISE, FIELD_WORDS } from '../../src/makers/galaxy/types';

const scenes: Record<string, ProceduralGalaxyParams> = {
  spiral: PRESETS.spiral, barred: PRESETS.barred, elliptical: PRESETS.elliptical,
  flocculent: { ...PRESETS.flocculent, nFgStars: 7, generator: 'measured' },
  merger: PRESETS.antennae_merger,
  three: { ...PRESETS.spiral, placements: [-1, 0, 1].map(x => ({ centre: [x, 0, 0], angleDeg: 90*x, scale: .4 })) },
  inside: SCENARIO_BY_ID.get('milky_way')!.params,
  cluster: SCENARIO_BY_ID.get('lens_cluster')!.params,
  nucleus: { ...PRESETS.barred, agnStrength: 1 },
  calibration: { ...PRESETS.spiral, subjectMode: 'star' },
};

const { lut, kExt } = compileBandLut(makeDefaultObs());
function digest(...parts: unknown[]) {
  const h = createHash('sha256');
  for (const a of parts) {
    if (ArrayBuffer.isView(a)) h.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength));
    else h.update(JSON.stringify(a) ?? 'undefined');
  }
  return h.digest('hex').slice(0, 32);
}

function measure(id: string, params: ProceduralGalaxyParams) {
  const camera: CameraState = { ...defaultCamera(1280, 860), orbitDistance: 100, zoom: 8,
    ...id === 'inside' && sunPose(0, 0, 40) };
  const data = generateGalaxyScene(structuredClone(params));
  const { fields, points } = splitSources(data.sources, data.count);
  const { sources, count } = fields;
  const { structureCtx: ctx } = data;
  const first = data.count, singles = first - count;
  expect(points.length).toBe(16 * singles);
  const own = !!ctx.youngStars && (data.galaxies?.length ?? 1) === 1;
  const stars = new CameraStarfieldRefiner();
  const { baseStars, baseCount } = stars.setModel(id, ctx, data.resolvedStarLum1e6LsunR);
  const members = new ClusterFrame(sources, ctx, own);
  const capacity = baseCount ? 76000 : 0;
  const dynamic = new Float32Array(capacity * 16), fades = new Float32Array(first + baseCount + capacity + members.members.capacity).fill(1);
  const n = stars.updateDynamicOctree(camera, dynamic, fades, first + baseCount, capacity, false, undefined, projectedFraction(camera)).dynamicPrimCount;
  members.update(camera, params.seed, .01, 4.73, 4);
  const end = first + baseCount + n;
  const population = new PopulationWeights();
  population.setResident(baseStars, params.solarNeighbourhood ? galaxyScale(params) : undefined);
  const weights = population.compute(data.resolvedStarLum1e6LsunR, baseStars, dynamic, fades,
    first, end, members.members.count, cameraEye(camera));
  members.writeWeights(weights, end);
  const field = new StellarField();
  const nf = field.project(data, camera, resolvedStarFracOf(params, ctx));
  const input = own && nearInput(ctx, data.sources, first);
  const near = input && new NearStars(input).list(wholeSky(cameraEye(camera)));

  const standardOrder = [0, 1, 2, 3, 8, 9, 10, 7, 12, 13, 14, 15];
  const preciseOrder = [0, 1, 2, 3, 8, 9, 10, 4, 12, 13, 14, 15];
  const bands: number[] = [];
  function add(records: Float32Array, length: number, at?: number) {
    const words = new Uint32Array(records.buffer, records.byteOffset, records.length);
    const packed = new Uint32Array(length * POINT_WORDS);
    packPoints(packed, records, 0, length);
    for (let i = 0; i < length; i++) {
      const o = i * 16, p = i * POINT_WORDS;
      const precise = records[o + 11] === 2;
      const order = precise ? preciseOrder : standardOrder;
      for (let k = 0; k < order.length; k++) {
        const word = words[o + order[k]!]!;
        const expected = k === 3 && precise ? (word | POINT_PRECISE) >>> 0 : word;
        if (packed[p + k] !== expected) throw Error('Point ' + i + ' changed at word ' + k);
      }
      const weight = at === undefined ? 1 : weights[at + i]!;
      bands.push(records[o]!, records[o+1]!, records[o+2]!, words[o+3]!, words[o+15]!, weight,
        ...starLight(records, words, o, lut, kExt).map(x => x * weight));
    }
  }
  add(points, singles, count);
  add(baseStars, baseCount, first);
  add(dynamic, n, first + baseCount);
  add(members.members.buf, members.members.count, end);
  if (near) add(near.records, near.count);
  add(field.list, nf);
  const hosts = data.galaxies ?? [{ ctx, place: VT_IDENTITY }];
  const budget = starlightBudget(sources, count, hosts.length, hosts.map(g => mappedStars(g.ctx)),
    hosts.map(g => isAccepted(g.ctx.params) ? { ...g.place, placed: groupsPlaced(g.ctx.params) } : null));
  const maps = hosts.map(({ctx, place}, i) => {
    const gas = ctx.gas && buildGasMaps(ctx.gas, ctx, 64, 64);
    return digest(gas?.map, gas?.aux, gas?.params, gas?.clouds, ctx.gas?.solarLayer, ctx.lightAges,
      ctx.young ?? youngSources(sources, count, i, hosts.length, place), ctx.youngStars, place, mappedStars(ctx));
  });
  const words = new Uint32Array(sources.buffer, sources.byteOffset, sources.length);
  const packed = fieldSpectra(sources);
  const order = [0, 1, 2, 3, 12, 13, 14, 15, 7];
  const kinds = new Set<number>();
  for (let i = 0; i < count; ++i) {
    kinds.add(metaArchetype(words[i * 16 + Word.meta]!));
    for (let k = 0; k < order.length; k++) {
      if (packed[i * FIELD_WORDS + k] !== words[i * 16 + order[k]!]!) throw Error('Field ' + i + ' changed at word ' + k);
    }
  }
  for (const kind of [SourceArchetype.FRACTAL_DUST, SourceArchetype.AGN_OUTFLOW, SourceArchetype.POINT_STAR])
    expect(kinds.has(kind)).toBe(false);
  const compact = clusterPrims(sources, count).map(q => {
    const row = q.params![1]!;
    expect(metaArchetype(words[row * 16 + Word.meta]!)).toBe(SourceArchetype.HII_NEBULA);
    return { ...q, params: q.params!.filter((_, i) => i !== 1) };
  });
  const offsets = [singles, baseCount, n, members.members.count, near ? near.count : 0, nf];
  const original = new Uint32Array(data.sources.buffer, data.sources.byteOffset, first * 16);
  const shares = new Float32Array(first);
  let fieldIndex = 0, pointIndex = count;
  for (let i = 0; i < first; i++) {
    const index = isPoint(original[i * 16 + Word.meta]!) ? pointIndex++ : fieldIndex++;
    shares[i] = weights[index]!;
  }
  return [offsets, digest(Float64Array.from(bands)),
    digest(original, shares, maps, budget, [...budget.regions.values()], compact, field.residual)];
}

// source: CPU catalogue, band and field measurements before removing child slots, omitting dust and illustration-only outflows.
// source: merger, three and inside counts and bands measured from the unsplit sampleColumns catalogue with stellar focus and eye-dependent catalogue shares.
const reference: Record<string, unknown> = {
  spiral: [[0,49100,0,0,0,42806],'540addab9dfbd6d27b2da38ad03de783','26d30a2d98e40810897cbc4cb7d6518a'],
  barred: [[0,36210,0,0,0,50111],'6e2d1557636be6fda0f43a12dfecd186','a3a5592e17c7ddbf29129b0535725a0b'],
  elliptical: [[0,5720,0,2341,0,0],'5398ae74e15b7284df29ab03de868c92','87024e7b2241de64ac9d52af5ba99d92'],
  flocculent: [[7,40297,0,0,0,42638],'b4c4144b266f9baddfe6d2469847cee5','0902ac0901857e3195050cdc8f547a44'],
  merger: [[0,26000,99,20266,0,17287],'9f6ab56b8d03a94344b52e168fecea61','8412b9fb3be722ec0e2644a86e8e4ef6'],
  three: [[0,26001,2,9259,0,24000],'66a00f997b10d4e26798c155a807727a','1f4f3470318369ff5c9bbff7b64097e2'],
  inside: [[0,70149,6685,0,1598,0],'9a35e2bc24c564d892ecb1520cea0448','762f8196b6ab356b0a0f648c509b4ed5'],
  cluster: [[0,5720,0,2411,0,0],'858e6a1166a8970366c9fbf0ba79fd6d','27ade57b12322b83439993d2f8690736'],
  nucleus: [[1,36210,0,0,0,49753],'aaa54b50e40e207510a5507c6224e2b0','7127f58073d844c12c7bfa2268b82341'],
  calibration: [[9,0,0,0,0,0],'3569fd08e9668a7fb15da8a46571d2ff','3b7f1726219b3d397586f5a7f49ac24e'],
};

it.each(Object.entries(scenes))('preserves point light and march inputs for %s', (id, params) => {
  expect(measure(id, params), id).toEqual(reference[id]);
}, 120000);
